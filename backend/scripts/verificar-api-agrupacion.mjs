import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { cp } from 'node:fs/promises';
import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { backend, conBaseDesechable } from './base-desechable.mjs';

const RONDAS = 15;

await conBaseDesechable(
  'apiagrupacion',
  async ({ prisma, url, migraciones, migrar }) => {
    await cp(join(backend, 'prisma/migrations'), migraciones, {
      recursive: true,
    });
    await migrar();

    // Solo los módulos de incidencias: sin telemetría, S3, RabbitMQ ni servicio de contexto.
    Object.assign(process.env, {
      DATABASE_URL: url,
      NODE_ENV: 'test',
      DEV_MODE: 'false',
      JWT_SECRET: randomBytes(32).toString('hex'),
      JWT_EXPIRES_IN: '1h',
      CONTEXT_SERVICE_ENABLED: 'false',
      INCIDENT_GROUPING_ENABLED: 'true',
    });
    const { PrismaModule } = await import('../dist/prisma/prisma.module.js');
    const { IncidentsModule } =
      await import('../dist/incidents/incidents.module.js');
    const { DestinatariosService } =
      await import('../dist/notificaciones/services/destinatarios.service.js');
    class Aplicacion {}
    Module({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
        IncidentsModule,
      ],
    })(Aplicacion);
    const app = await NestFactory.create(Aplicacion, { logger: false });

    try {
      await app.listen(0, '127.0.0.1');
      const origen = await app.getUrl();
      const jwt = app.get(JwtService);

      const departamento = randomUUID();
      const equipo = randomUUID();
      const otroDepartamento = randomUUID();
      await prisma.department.createMany({
        data: [
          { id: departamento, name: 'Alumbrado' },
          { id: otroDepartamento, name: 'Limpieza' },
        ],
      });
      await prisma.team.create({
        data: { id: equipo, name: 'Equipo', departmentId: departamento },
      });
      async function crearUsuario(nombre, role, relaciones = {}) {
        const usuario = await prisma.user.create({
          data: {
            username: nombre,
            email: `${nombre}@example.invalid`,
            password: 'no_utilizada',
            role,
            ...relaciones,
          },
        });
        const claims = {
          sub: usuario.id,
          userId: usuario.id,
          username: nombre,
          role,
        };
        return { id: usuario.id, token: jwt.sign(claims) };
      }
      const admin = await crearUsuario('admin', 'admin');
      const administrativo = await crearUsuario(
        'administrativo',
        'administrative',
      );
      const jefatura = await crearUsuario('jefatura', 'department', {
        departmentMembership: { create: { departmentId: departamento } },
      });
      const ajena = await crearUsuario('ajena', 'department', {
        departmentMembership: { create: { departmentId: otroDepartamento } },
      });
      const tecnico = await crearUsuario('tecnico', 'technician', {
        teamMemberships: { create: { teamId: equipo, isTechnician: true } },
      });
      const ana = await crearUsuario('ana', 'civic', {
        citizen: { create: {} },
      });
      const luis = await crearUsuario('luis', 'civic', {
        citizen: { create: {} },
      });

      async function pedir(metodo, ruta, usuario, cuerpo) {
        const respuesta = await fetch(`${origen}/incidents${ruta}`, {
          method: metodo,
          headers: {
            ...(usuario && { authorization: `Bearer ${usuario.token}` }),
            ...(cuerpo && { 'content-type': 'application/json' }),
          },
          body: cuerpo && JSON.stringify(cuerpo),
        });
        return { estado: respuesta.status, datos: await respuesta.json() };
      }
      async function exigir(esperado, ...peticion) {
        const { estado, datos } = await pedir(...peticion);
        assert.equal(
          estado,
          esperado,
          `${peticion[0]} ${peticion[1]}: ${JSON.stringify(datos)}`,
        );
        return datos;
      }

      let zona = 0;
      /** Cada zona queda a más de 1 km de la anterior. */
      async function crear(autor, datos = {}) {
        const { id } = await prisma.incident.create({
          data: {
            title: 'Farola apagada',
            civicId: autor.id,
            location: {
              create: { latitude: 30 + zona * 0.02, longitude: -4.42 },
            },
            ...datos,
          },
        });
        return id;
      }
      const leer = (id) => prisma.incident.findUniqueOrThrow({ where: { id } });
      // La misma versión que recibe la web al abrir el detalle.
      const version = async (id) =>
        (await exigir(200, 'GET', `/${id}`, admin)).version;
      async function unir(principal, hija, usuario = admin) {
        return pedir('POST', `/${principal}/merge`, usuario, {
          childId: hija,
          expectedVersion: await version(principal),
          expectedChildVersion: await version(hija),
          reason: 'Mismo problema',
        });
      }
      async function separar(principal, hija, usuario = admin) {
        return pedir('POST', `/${principal}/children/${hija}/split`, usuario, {
          expectedChildVersion: await version(hija),
          reason: 'Eran distintas',
        });
      }
      const cambiarEstado = (id, status, usuario = admin) =>
        pedir('PATCH', `/${id}/status`, usuario, {
          status,
          cause: 'Cambio de prueba',
        });
      const asignada = {
        status: 'assigned',
        departmentId: departamento,
        teamId: equipo,
        technicianId: tecnico.id,
      };
      const contar = async () => ({
        eventos: await prisma.eventoOutboxAuditoria.count(),
        historial: await prisma.cambioAgrupacion.count(),
        estados: await prisma.cambioEstado.count(),
      });

      // 1. De la sugerencia al grupo.
      const principal = await crear(ana);
      const hija = await crear(luis);
      const segunda = await crear(luis);
      const sugeridas = await exigir(
        200,
        'GET',
        `/duplicate-candidates?incidentId=${principal}`,
        administrativo,
      );
      assert.equal(sugeridas.items.length, 2);
      for (const id of [hija, segunda]) {
        const { estado, datos } = await unir(principal, id, administrativo);
        assert.equal(estado, 200, JSON.stringify(datos));
        assert.equal(datos.child.principalId, principal);
      }
      const antes = await contar();
      assert.equal((await unir(principal, hija)).estado, 200);
      assert.deepEqual(
        await contar(),
        antes,
        'Repetir una unión no debe cambiar nada',
      );
      assert.deepEqual(
        (
          await exigir(
            200,
            'GET',
            `/duplicate-candidates?incidentId=${principal}`,
            admin,
          )
        ).items,
        [],
      );

      const ids = (lista) => lista.map(({ id }) => id).sort();
      assert.deepEqual(ids(await exigir(200, 'GET', '', admin)), [principal]);
      for (const usuario of [admin, ana, luis])
        for (const zoom of [10, 17]) {
          const { items } = await exigir(
            200,
            'GET',
            `/map?bbox=-4.5,29.9,-4.3,30.1&zoom=${zoom}`,
            usuario,
          );
          assert.equal(items.length, 1);
          assert.equal(items[0].count ?? 1, 1);
          assert.ok(!('civicId' in items[0]) && !('principalId' in items[0]));
        }
      assert.deepEqual(
        ids(await exigir(200, 'GET', `?civicId=${luis.id}`, luis)),
        [hija, segunda].sort(),
      );
      const pagina = await exigir(
        200,
        'GET',
        `/${principal}/children?limit=1`,
        admin,
      );
      const siguiente = await exigir(
        200,
        'GET',
        `/${principal}/children?limit=1&cursor=${pagina.nextCursor}`,
        admin,
      );
      assert.deepEqual(
        ids([...pagina.items, ...siguiente.items]),
        [hija, segunda].sort(),
      );
      assert.equal(siguiente.nextCursor, null);
      await prisma.urbanContext.create({
        data: { locationId: hija, weather: 'Lluvia', demography: 1200 },
      });
      const conContexto = await exigir(
        200,
        'GET',
        `/${principal}/children`,
        admin,
      );
      assert.deepEqual(
        conContexto.items.find(({ id }) => id === hija).urbanContext,
        {
          weather: 'Lluvia',
          traffic: null,
          mobility: null,
          environment: null,
          demography: 1200,
        },
      );
      assert.equal(
        conContexto.items.find(({ id }) => id === segunda).urbanContext,
        null,
      );
      const detalle = await exigir(200, 'GET', `/${principal}`, admin);
      assert.equal(detalle.childrenCount, 2);
      const propia = await exigir(200, 'GET', `/${hija}`, luis);
      assert.ok(!('principalId' in propia) && !('childrenCount' in propia));
      await exigir(404, 'GET', `/${principal}`, luis);
      console.log('Correcto: sugerencia, unión, listados, mapa y privacidad.');

      // 2. Permisos.
      await exigir(401, 'GET', '/duplicate-candidates');
      await exigir(401, 'POST', `/${principal}/merge`, undefined, {});
      for (const usuario of [jefatura, tecnico, ana]) {
        await exigir(403, 'GET', '/duplicate-candidates', usuario);
        assert.equal((await unir(principal, hija, usuario)).estado, 403);
        assert.equal((await separar(principal, hija, usuario)).estado, 403);
      }
      await exigir(403, 'GET', `/${principal}/children`, ana);
      await exigir(404, 'GET', `/${principal}/children`, jefatura);
      console.log('Correcto: permisos por rol.');

      // 3. Cascada completa y avisos.
      assert.equal((await cambiarEstado(hija, 'validated')).estado, 409);
      await exigir(409, 'PATCH', `/${hija}/assignment`, admin, {
        departmentId: departamento,
        teamId: equipo,
      });
      assert.equal((await cambiarEstado(principal, 'validated')).estado, 200);
      await exigir(409, 'PATCH', `/${hija}/priority`, admin, {
        priority: 'high',
        cause: 'Urgente',
      });
      await exigir(200, 'PATCH', `/${principal}/priority`, admin, {
        priority: 'high',
        cause: 'Urgente',
      });
      await exigir(200, 'PATCH', `/${principal}/assignment`, admin, {
        departmentId: departamento,
        teamId: equipo,
        technicianId: tecnico.id,
      });
      await exigir(200, 'GET', `/${principal}/children`, jefatura);
      for (const usuario of [jefatura, tecnico])
        assert.deepEqual(ids(await exigir(200, 'GET', '/worklist', usuario)), [
          principal,
        ]);
      await exigir(200, 'GET', `/${hija}`, tecnico);
      await exigir(404, 'GET', `/${principal}/children`, ajena);
      const destinatarios = new DestinatariosService(prisma);
      const avisar = async (notice) => {
        const personas = [];
        for (const id of [principal, hija, segunda]) {
          const { recipients } = await destinatarios.consultar(id, {
            notice,
            technicianId: tecnico.id,
          });
          personas.push(...recipients.map(({ userId }) => userId));
        }
        return personas;
      };
      assert.deepEqual(await avisar('assigned'), [tecnico.id]);
      for (const estado of ['in_progress', 'resolved'])
        assert.equal(
          (await cambiarEstado(principal, estado, tecnico)).estado,
          200,
        );
      assert.deepEqual(await avisar('resolved'), [ana.id, luis.id, luis.id]);
      for (const id of [principal, hija, segunda]) {
        const incidencia = await leer(id);
        assert.deepEqual(
          [incidencia.status, incidencia.priority],
          ['resolved', 'high'],
        );
        const eventos = await prisma.eventoOutboxAuditoria.findMany({
          where: { incidenciaId: id },
          orderBy: { versionIncidencia: 'asc' },
        });
        assert.deepEqual(
          eventos.map(({ evento }) => evento.action.replace('incident.', '')),
          [
            'status_changed',
            'priority_changed',
            'assignment_changed',
            'status_changed',
            'status_changed',
          ],
        );
        assert.ok(eventos.every(({ evento }) => evento.schemaVersion === 1));
      }
      console.log(
        'Correcto: cascada, eventos v1 por incidencia y avisos sin repetir al técnico.',
      );

      // 4. Separación.
      await exigir(409, 'POST', `/${principal}/children/${hija}/split`, admin, {
        expectedChildVersion: 0,
        reason: 'Desfasada',
      });
      assert.equal((await separar(principal, hija)).estado, 200);
      assert.equal((await separar(principal, hija)).estado, 409);
      assert.deepEqual(
        ids(await exigir(200, 'GET', '', admin)),
        [principal, hija].sort(),
      );
      assert.equal((await cambiarEstado(principal, 'closed')).estado, 200);
      assert.equal((await leer(hija)).status, 'resolved');
      assert.equal((await leer(segunda)).status, 'closed');
      const historial = await prisma.cambioAgrupacion.findMany({
        where: { incidenciaId: hija },
        orderBy: { fechaCreacion: 'asc' },
      });
      assert.deepEqual(
        historial.map(({ tipo }) => tipo),
        ['union', 'separacion'],
      );
      console.log(
        'Correcto: la hija separada conserva su estado y deja de seguir a la principal.',
      );

      // 5. Puesta al día con una principal en curso.
      zona++;
      const enCurso = await crear(ana, {
        ...asignada,
        status: 'in_progress',
        priority: 'high',
      });
      const tardia = await crear(luis);
      assert.equal((await unir(enCurso, tardia)).estado, 200);
      const alDia = await leer(tardia);
      const { status, departmentId, teamId, technicianId } = alDia;
      assert.deepEqual(
        { status, departmentId, teamId, technicianId },
        { ...asignada, status: 'in_progress' },
      );
      assert.equal(alDia.priority, 'high');
      const pasos = await prisma.cambioEstado.findMany({
        where: { incidenciaId: tardia },
        orderBy: { fechaCreacion: 'asc' },
      });
      assert.deepEqual(
        pasos.map(({ nuevoEstado }) => nuevoEstado),
        ['validated', 'assigned', 'in_progress'],
      );
      console.log('Correcto: la hija recorre los estados intermedios.');

      // 6. Uniones no permitidas: ni cambios ni eventos.
      const [activo, otroActivo] = [randomUUID(), randomUUID()];
      await prisma.urbanAsset.createMany({
        data: [{ id: activo }, { id: otroActivo }],
      });
      const prohibidas = [
        [{ status: 'rejected' }, {}],
        [{ ...asignada, status: 'resolved' }, {}],
        [{ ...asignada, status: 'closed' }, {}],
        [{ ...asignada, status: 'reopened' }, {}],
        [{}, asignada],
        [asignada, asignada],
        [{}, { status: 'rejected' }],
        [{}, { status: 'validated' }],
        [asignada, { status: 'validated', priority: 'medium' }],
        [{ urbanAssetId: activo }, { urbanAssetId: otroActivo }],
        [{ principalId: principal }, {}],
        [{}, { principalId: principal }],
      ];
      for (const [datosPrincipal, datosHija] of prohibidas) {
        const p = await crear(ana, datosPrincipal);
        const h = await crear(luis, datosHija);
        const previo = [await contar(), await leer(h)];
        const { estado, datos } = await unir(p, h);
        assert.equal(
          estado,
          409,
          JSON.stringify([datosPrincipal, datosHija, datos]),
        );
        assert.deepEqual([await contar(), await leer(h)], previo);
      }
      const conHija = await crear(ana);
      await crear(luis, { principalId: conHija });
      assert.equal((await unir(await crear(ana), conHija)).estado, 409);
      assert.equal((await unir(conHija, conHija)).estado, 400);
      const inexistente = {
        childId: randomUUID(),
        expectedVersion: 0,
        expectedChildVersion: 0,
        reason: 'Prueba',
      };
      await exigir(404, 'POST', `/${conHija}/merge`, admin, inexistente);
      await exigir(409, 'POST', `/${conHija}/merge`, admin, {
        ...inexistente,
        childId: await crear(ana),
        expectedVersion: 9,
      });
      console.log('Correcto: las uniones no permitidas no modifican nada.');

      // Peticiones antiguas, sin eventos que cambien la versión de auditoría.
      const [pr, hr] = [await crear(ana), await crear(luis)];
      const union = {
        childId: hr,
        expectedVersion: await version(pr),
        expectedChildVersion: await version(hr),
        reason: 'Mismo problema',
      };
      const primera = await exigir(200, 'POST', `/${pr}/merge`, admin, union);
      const trasUnir = await contar();
      assert.deepEqual(
        await exigir(200, 'POST', `/${pr}/merge`, admin, union),
        primera,
      );
      assert.deepEqual(await contar(), trasUnir);
      const separacion = {
        expectedChildVersion: primera.child.version,
        reason: 'Eran distintas',
      };
      const rutaSeparar = `/${pr}/children/${hr}/split`;
      await exigir(200, 'POST', rutaSeparar, admin, separacion);
      await exigir(409, 'POST', `/${pr}/merge`, admin, union);
      assert.equal((await leer(hr)).principalId, null);
      assert.equal((await unir(pr, hr)).estado, 200);
      await exigir(409, 'POST', rutaSeparar, admin, separacion);
      assert.equal((await leer(hr)).principalId, pr);
      assert.equal(
        (await contar()).eventos,
        trasUnir.eventos,
        'Unir y separar sin cambios de estado no generan eventos',
      );
      console.log(
        'Correcto: una petición antigua no deshace una unión o separación posterior.',
      );

      // 7. Un fallo a mitad de la cascada lo revierte todo.
      const p7 = await crear(ana);
      const h7 = await crear(luis);
      assert.equal((await unir(p7, h7)).estado, 200);
      await prisma.$executeRawUnsafe(`CREATE FUNCTION fallar() RETURNS trigger AS $$ BEGIN
      IF NEW."incidenciaId" = '${h7}' THEN RAISE EXCEPTION 'Fallo provocado'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
      await prisma.$executeRaw`CREATE TRIGGER fallar BEFORE INSERT ON audit_outbox FOR EACH ROW EXECUTE FUNCTION fallar()`;
      const previo7 = await contar();
      assert.equal((await cambiarEstado(p7, 'validated')).estado, 503);
      assert.deepEqual(await contar(), previo7);
      assert.equal((await leer(p7)).status, 'reported');
      await prisma.$executeRaw`DROP TRIGGER fallar ON audit_outbox`;
      console.log('Correcto: un fallo en una hija revierte toda la cascada.');

      // 8. Concurrencia.
      const estados = (respuestas) =>
        respuestas.map(({ estado }) => estado).sort();
      for (let ronda = 0; ronda < RONDAS; ronda++) {
        const [a, b, c] = [
          await crear(ana),
          await crear(luis),
          await crear(luis),
        ];
        assert.deepEqual(
          estados(await Promise.all([unir(a, c), unir(b, c)])),
          [200, 409],
        );
        const [d, e] = [await crear(ana), await crear(luis)];
        assert.deepEqual(
          estados(await Promise.all([unir(d, e), unir(e, d)])),
          [200, 409],
        );
        const [f, g] = [await crear(ana), await crear(luis)];
        assert.deepEqual(
          estados(await Promise.all([unir(f, g), unir(f, g)])),
          [200, 200],
        );
        assert.equal(
          await prisma.cambioAgrupacion.count({ where: { incidenciaId: g } }),
          1,
        );

        // Unir, separar y cambiar a la vez: nunca 503 por bloqueo mutuo.
        const nueva = await crear(luis);
        const mezcla = await Promise.all([
          cambiarEstado(f, 'validated'),
          unir(f, nueva),
          separar(f, g),
          cambiarEstado(nueva, 'validated'),
        ]);
        assert.ok(
          mezcla.every(({ estado }) => [200, 409].includes(estado)),
          JSON.stringify(mezcla),
        );
        const final = await leer(f);
        for (const miembro of await prisma.incident.findMany({
          where: { principalId: f },
        }))
          assert.equal(miembro.status, final.status, 'Hija desalineada');
      }
      console.log(
        'Correcto: operaciones simultáneas sin contradicciones ni bloqueos mutuos.',
      );
    } finally {
      await app.close();
    }
  },
);
