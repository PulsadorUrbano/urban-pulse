import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { cp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { ConfigService } from '@nestjs/config';
import { CandidatosDuplicadosService } from '../dist/incidents/services/candidatos-duplicados.service.js';
import { backend, conBaseDesechable } from './base-desechable.mjs';

const VOLUMEN = 50_000;
const REPETICIONES = 20;
const casos = JSON.parse(
  await readFile(
    join(backend, 'test/incidents/candidatos/conjunto-anotado.json'),
    'utf8',
  ),
);

await conBaseDesechable('candidatos', async ({ prisma, migraciones, migrar }) => {
  await cp(join(backend, 'prisma/migrations'), migraciones, {
    recursive: true,
  });
  await migrar();

  const [ciudadano, tecnico, departamento, equipo] = Array.from(
    { length: 4 },
    () => randomUUID(),
  );
  await prisma.$executeRaw`INSERT INTO users (id, username, email, password, role) VALUES
    (${ciudadano}::uuid, 'ciudadano_prueba', 'ciudadano@example.invalid', 'no_utilizada', 'civic'),
    (${tecnico}::uuid, 'tecnico_prueba', 'tecnico@example.invalid', 'no_utilizada', 'technician')`;
  await prisma.$executeRaw`INSERT INTO citizens (user_id) VALUES (${ciudadano}::uuid)`;
  await prisma.department.create({ data: { id: departamento, name: 'Pruebas' } });
  await prisma.team.create({
    data: { id: equipo, name: 'Pruebas', departmentId: departamento },
  });
  await prisma.teamMember.create({
    data: { userId: tecnico, teamId: equipo, isTechnician: true },
  });
  const categorias = new Map(
    (await prisma.category.findMany()).map(({ code, id }) => [code, id]),
  );

  const inicio = Date.parse('2026-12-01T08:00:00.000Z');
  /** Cada zona queda a más de 1 km de la anterior, para que los casos no se mezclen. */
  async function crear(zona, datos = {}) {
    const { metros = 0, horas = 0, categoria = null, titulo = 'Farola apagada', descripcion = null, ...resto } = datos;
    const { id } = await prisma.incident.create({
      data: {
        title: titulo,
        description: descripcion,
        civicId: ciudadano,
        categoryId: categoria && categorias.get(categoria),
        createdAt: new Date(inicio + horas * 3_600_000),
        location: {
          create: { latitude: 30 + zona * 0.02 + metros / 111_320, longitude: -4.42 },
        },
        ...resto,
      },
    });
    return id;
  }
  const servicio = (variables = {}) =>
    new CandidatosDuplicadosService(prisma, new ConfigService(variables));
  const clave = ({ child, principal }) => `${child.id}>${principal.id}`;
  async function todas(detector, consulta = {}) {
    const items = [];
    let cursor;
    do {
      const pagina = await detector.consultar({
        limit: 7,
        ...consulta,
        ...(cursor && { cursor: JSON.parse(Buffer.from(cursor, 'base64url')) }),
      });
      items.push(...pagina.items);
      cursor = pagina.nextCursor;
    } while (cursor);
    return items;
  }

  // 1. Precisión y cobertura con el conjunto anotado.
  const anotadas = new Map();
  let zona = 0;
  for (const caso of casos) {
    zona++;
    const principal = await crear(zona, caso.primera);
    const hija = await crear(zona, {
      ...caso.segunda,
      metros: caso.metros,
      horas: caso.horas,
    });
    anotadas.set(`${hija}>${principal}`, caso);
  }
  const positivas = casos.filter(({ duplicada }) => duplicada).length;
  const ordenadas = await todas(servicio({ DUPLICATES_MIN_SCORE: '0.0001' }));
  assert.equal(ordenadas.length, casos.length);
  const puntuadas = ordenadas.map((item) => ({
    score: item.score,
    texto: item.reasons.textSimilarity,
    ...anotadas.get(clave(item)),
  }));
  console.table(
    puntuadas.map(({ score, texto, duplicada, primera, segunda }) => ({
      score, texto, duplicada, primera: primera.titulo, segunda: segunda.titulo,
    })),
  );
  const aciertos = (lista) => lista.filter(({ duplicada }) => duplicada).length;
  for (const k of [5, 10, positivas])
    console.log(`precisión@${k}: ${(aciertos(puntuadas.slice(0, k)) / k).toFixed(2)}`);
  for (const minimo of [0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7]) {
    const sugeridas = puntuadas.filter(({ score }) => score >= minimo);
    console.log(
      `mínimo ${minimo}: precisión ${(aciertos(sugeridas) / sugeridas.length).toFixed(2)}, cobertura ${(aciertos(sugeridas) / positivas).toFixed(2)}`,
    );
  }

  // 2. Reglas de unión: qué se sugiere y en qué sentido.
  const asignada = { status: 'assigned', departmentId: departamento, teamId: equipo };
  const [activo, otroActivo] = [randomUUID(), randomUUID()];
  await prisma.urbanAsset.createMany({
    data: [{ id: activo }, { id: otroActivo }],
  });
  async function esperar(descripcion, antigua, reciente, esperado) {
    zona++;
    const primera = await crear(zona, antigua);
    const segunda = await crear(zona, { metros: 5, horas: 2, ...reciente });
    const sugeridas = (
      await todas(servicio(), { incidentId: primera })
    ).map(clave);
    const sentidos = {
      ninguna: [],
      antigua: [`${segunda}>${primera}`],
      reciente: [`${primera}>${segunda}`],
    };
    assert.deepEqual(sugeridas, sentidos[esperado], descripcion);
    return [primera, segunda];
  }
  const grupo = await esperar('iguales: principal la antigua', {}, {}, 'antigua');
  await esperar('principal la más avanzada', {}, asignada, 'reciente');
  await esperar('principal la de más prioridad', {}, { status: 'validated', priority: 'high' }, 'reciente');
  await esperar('no si se pierde prioridad', { status: 'validated', priority: 'high' }, asignada, 'ninguna');
  await esperar('no con rechazadas', { status: 'rejected' }, {}, 'ninguna');
  await esperar('no con cerradas', { ...asignada, status: 'closed' }, {}, 'ninguna');
  await esperar('no con reabiertas', { ...asignada, status: 'reopened' }, {}, 'ninguna');
  await esperar('no entre asignadas', asignada, asignada, 'ninguna');
  await esperar('no con activos distintos', { urbanAssetId: activo }, { urbanAssetId: otroActivo }, 'ninguna');
  await esperar('no fuera de distancia', {}, { metros: 150 }, 'ninguna');
  await esperar('no fuera de plazo', {}, { horas: 24 * 8 }, 'ninguna');
  const mismoActivo = randomUUID();
  await prisma.urbanAsset.create({ data: { id: mismoActivo } });
  await esperar(
    'mismo activo aunque pase el plazo',
    { urbanAssetId: mismoActivo },
    { urbanAssetId: mismoActivo, horas: 24 * 30 },
    'antigua',
  );
  await prisma.incident.update({
    where: { id: grupo[1] },
    data: { principalId: grupo[0] },
  });
  assert.deepEqual(await todas(servicio(), { incidentId: grupo[1] }), []);
  // Una principal con hijas puede recibir otra, aunque esta sea más antigua.
  const tardia = await crear(zona - 11, { horas: -5 });
  assert.deepEqual(
    (await todas(servicio(), { incidentId: tardia })).map(clave),
    [`${tardia}>${grupo[0]}`],
  );
  console.log('Correcto: las sugerencias cumplen las reglas de unión.');

  const completas = await todas(servicio());
  assert.deepEqual(completas, await todas(servicio()));
  assert.equal(new Set(completas.map(clave)).size, completas.length);
  assert.deepEqual(completas, (await servicio().consultar({ limit: 100 })).items);
  console.log('Correcto: orden determinista y paginación sin huecos ni repetidos.');

  // 3. Rendimiento: la mitad de las incidencias se concentra en 200 puntos.
  await prisma.$executeRaw`SELECT setseed(0.42)`;
  await prisma.$transaction(
    [
      prisma.$executeRaw`CREATE TEMP TABLE volumen ON COMMIT DROP AS
        SELECT gen_random_uuid() AS id, random() AS estado, random() AS r, random() AS a, random() AS b,
          floor(random() * 200)::int AS punto, floor(random() * 10)::int AS tema, random() AS fecha
        FROM generate_series(1, ${VOLUMEN}::int)`,
      prisma.$executeRaw`INSERT INTO "Incident" (id, title, "civicId", "categoryId", status, priority, "departmentId", "teamId", "createdAt")
        SELECT v.id, (ARRAY['Farola apagada', 'Bache en la calzada', 'Contenedor desbordado', 'Fuga de agua', 'Banco roto',
            'Árbol caído', 'Semáforo averiado', 'Basura en la calle', 'Papelera rota', 'Acera hundida'])[tema + 1],
          ${ciudadano}::uuid, (SELECT id FROM "Category" WHERE "isActive" ORDER BY code OFFSET tema LIMIT 1),
          (CASE WHEN estado < 0.2 THEN 'reported' WHEN estado < 0.3 THEN 'validated' WHEN estado < 0.4 THEN 'assigned'
            WHEN estado < 0.45 THEN 'rejected' ELSE 'closed' END)::"IncidentStatus", 'low',
          CASE WHEN estado BETWEEN 0.3 AND 0.4 OR estado >= 0.45 THEN ${departamento}::uuid END,
          CASE WHEN estado BETWEEN 0.3 AND 0.4 OR estado >= 0.45 THEN ${equipo}::uuid END,
          timestamp '2026-01-01' + fecha * interval '365 days'
        FROM volumen v`,
      prisma.$executeRaw`INSERT INTO "IncidentLocation" ("incidentId", latitude, longitude)
        SELECT id, CASE WHEN r < 0.5 THEN 36.66 + (punto % 20) * 0.005 + a * 0.002 ELSE 36.65 + a * 0.12 END,
          CASE WHEN r < 0.5 THEN -4.55 + (punto / 20) * 0.02 + b * 0.002 ELSE -4.57 + b * 0.22 END
        FROM volumen`,
    ],
    { timeout: 60_000 },
  );
  await prisma.$executeRaw`ANALYZE`;
  const detector = servicio();
  async function medir(nombre, consulta) {
    const tiempos = [];
    let pagina;
    for (let i = 0; i < REPETICIONES; i++) {
      const t = performance.now();
      pagina = await detector.consultar(consulta);
      tiempos.push(performance.now() - t);
    }
    tiempos.sort((a, b) => a - b);
    const percentil = (p) => tiempos[Math.ceil(p * REPETICIONES) - 1].toFixed(0);
    console.log(`${nombre}: p50 ${percentil(0.5)} ms, p95 ${percentil(0.95)} ms`);
    return pagina;
  }
  const panel = await medir('Panel, primera página', { limit: 20 });
  await medir('Filtro por incidencia', {
    limit: 20,
    incidentId: panel.items[0].child.id,
  });
  const plan = await prisma.$queryRaw`EXPLAIN (ANALYZE, BUFFERS) ${detector.construirConsulta({ limit: 20 })}`;
  console.log(plan.map((fila) => fila['QUERY PLAN']).join('\n'));
});
