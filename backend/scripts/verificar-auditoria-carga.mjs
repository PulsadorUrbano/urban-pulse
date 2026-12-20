import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile, copyFile } from 'node:fs/promises';
import { cpus, totalmem, freemem, platform, release, arch } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as pausa } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { getHeapStatistics } from 'node:v8';
import { createHash } from 'node:crypto';
import {
  EntornoIntegrado,
  carpetaBackend,
  COLAS,
} from './auditoria/entorno-integrado.mjs';
import { prepararCarga } from './auditoria/preparar-carga.mjs';
import { evaluarCarga } from './auditoria/evaluar-carga.mjs';

const argumentos = process.argv.slice(2);
assert.ok(
  argumentos.length === 0 ||
    (argumentos.length === 1 && argumentos[0] === '--humo'),
  'Solo se admite --humo',
);
const humo = argumentos.includes('--humo');
const configuracion = {
  humo,
  incidencias: 1000,
  eventosIniciales: 10000,
  tasa: 5,
  vus: 5,
  calentamientoS: humo ? 2 : 30,
  duracionS: humo ? 3 : 120,
  sondeoMs: 100,
  limiteSondeoMs: 30000,
  plazoHttpMs: 3000,
  imagenK6: 'grafana/k6:1.6.1',
};
// Docker Desktop alcanza el puerto host mediante host.docker.internal.
// Solo este lanzador escucha en todas las interfaces; JWT real y puerto efímero.
const entorno = new EntornoIntegrado({ escuchaBackend: '0.0.0.0' });
const nombreK6 = entorno.proyecto + '-carga-k6';
let directorioResultado;
let resultado;
let errorRecorrido;
let cierre = false;
let inicioMono;
let inicioEpochMs;
const muestras = [];

function comprobarCancelacion() {
  if (entorno.cancelado) throw new Error('CANCELADO');
}
async function esperarHasta(instante) {
  while (true) {
    comprobarCancelacion();
    const restante = instante - performance.now();
    if (restante <= 0) return;
    await pausa(Math.min(100, restante));
  }
}
async function jsonDocker(args) {
  return JSON.parse(await entorno.ejecutar('docker', args, { capturar: true }));
}
function limites(contenedor) {
  const c = contenedor.HostConfig;
  return {
    servicio: contenedor.Config.Labels['com.docker.compose.service'],
    imagenId: contenedor.Image,
    memoriaBytes: c.Memory,
    memoriaSwapBytes: c.MemorySwap,
    nanoCpus: c.NanoCpus,
    cpuQuota: c.CpuQuota,
    cpuPeriod: c.CpuPeriod,
    cpusetCpus: c.CpusetCpus,
    pidsLimit: c.PidsLimit,
  };
}
async function inventario() {
  const info = await jsonDocker(['info', '--format', '{{json .}}']);
  const ids = (await entorno.compose(['ps', '-q'], { capturar: true }))
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  assert.equal(ids.length, 3);
  const contenedores = await jsonDocker(['inspect', ...ids]);
  const imagenes = [];
  for (const id of [
    ...new Set(contenedores.map((c) => c.Image)),
    configuracion.imagenK6,
  ]) {
    const [imagen] = await jsonDocker(['image', 'inspect', id]);
    imagenes.push({
      id: imagen.Id,
      digests: imagen.RepoDigests,
      arquitectura: imagen.Architecture,
    });
  }
  const procesos =
    process.platform === 'win32'
      ? JSON.parse(
          await entorno.ejecutar(
            'powershell',
            [
              '-NoProfile',
              '-NonInteractive',
              '-Command',
              'Get-Process | Group-Object ProcessName | ForEach-Object { [pscustomobject]@{ nombre=$_.Name; cantidad=$_.Count; memoriaBytes=($_.Group | Measure-Object WorkingSet64 -Sum).Sum; cpuSegundos=($_.Group | Measure-Object CPU -Sum).Sum } } | ConvertTo-Json -Compress',
            ],
            { capturar: true },
          ),
        )
      : {
          procesos: await entorno.ejecutar('ps', ['-eo', 'comm=,pcpu=,rss='], {
            capturar: true,
          }),
        };
  const indices = await entorno.persistencia.$queryRawUnsafe(
    "SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'audit_events' ORDER BY indexname",
  );
  const versionSql = await entorno.persistencia.$queryRawUnsafe(
    'SELECT version() AS version',
  );
  const versionPrincipal = await entorno.principal.$queryRawUnsafe(
    'SELECT version() AS version',
  );
  const revision = (
    await entorno.ejecutar('git', ['rev-parse', 'HEAD'], { capturar: true })
  ).trim();
  const cambios = (
    await entorno.ejecutar('git', ['status', '--short'], { capturar: true })
  ).trim();
  const fuentes = {};
  for (const archivo of [
    'scripts/verificar-auditoria-carga.mjs',
    'scripts/auditoria/entorno-integrado.mjs',
    'scripts/auditoria/preparar-carga.mjs',
    'scripts/auditoria/evaluar-carga.mjs',
    'test/auditoria/carga/consultas.k6.js',
  ])
    fuentes[archivo] = createHash('sha256')
      .update(await readFile(join(carpetaBackend, archivo)))
      .digest('hex');
  return {
    fuentes,
    fecha: new Date().toISOString(),
    revision,
    cambios,
    plataforma: platform(),
    sistema: release(),
    arquitectura: arch(),
    cpuHost: {
      logicas: cpus().length,
      modelos: [...new Set(cpus().map((c) => c.model))],
    },
    ramHost: { totalBytes: totalmem(), disponibleBytes: freemem() },
    procesosHost: procesos,
    node: {
      version: process.version,
      pid: process.pid,
      heapLimiteBytes: getHeapStatistics().heap_size_limit,
      memoria: process.memoryUsage(),
      cpu: process.cpuUsage(),
      execArgv: process.execArgv,
      serviciosEnMismoProceso: [
        'backend',
        'audit-service',
        'productor',
        'sonda',
      ],
      limiteCpu: 'sin cuota de proceso impuesta por el lanzador',
    },
    docker: {
      version: info.ServerVersion,
      cpu: info.NCPU,
      memoriaBytes: info.MemTotal,
    },
    contenedores: contenedores
      .map(limites)
      .sort((a, b) => a.servicio.localeCompare(b.servicio)),
    imagenes,
    k6: {
      version: (
        await entorno.ejecutar(
          'docker',
          [
            'run',
            '--rm',
            '--name',
            nombreK6,
            '--label',
            'com.docker.compose.project=' + entorno.proyecto,
            '--label',
            'com.docker.compose.service=carga-k6',
            configuracion.imagenK6,
            'version',
          ],
          { capturar: true },
        )
      ).trim(),
      limites: { nanoCpus: 1000000000, memoriaBytes: 536870912 },
    },
    indices,
    versionSql,
    versionPrincipal,
  };
}

async function escribirYObservar(
  indice,
  fase,
  programado,
  finVentana,
  fixture,
) {
  const muestra = {
    indice,
    fase,
    programadoMs: programado - inicioMono,
    retrasoInicioMs: performance.now() - programado,
    confirmada: false,
    confirmadaEnVentana: false,
    erroresSondeo: 0,
    disponibilidadMs: null,
    error: null,
  };
  muestras.push(muestra);
  if (muestra.retrasoInicioMs >= 1000 / configuracion.tasa) {
    muestra.descartada = true;
    return;
  }
  const id = fixture.incidencias[indice].id;
  const inicio = performance.now();
  try {
    const respuesta = await fetch(
      entorno.urlBackend + '/incidents/' + id + '/priority',
      {
        method: 'PATCH',
        headers: {
          authorization: 'Bearer ' + fixture.admin.token,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          priority: 'high',
          cause: 'Medicion aislada de auditoria',
        }),
        signal: AbortSignal.timeout(configuracion.plazoHttpMs),
      },
    );
    const texto = await respuesta.text();
    const confirmacion = performance.now();
    muestra.escrituraMs = confirmacion - inicio;
    muestra.estadoHttp = respuesta.status;
    if (respuesta.status !== 200) {
      muestra.error = 'HTTP_ESCRITURA';
      return;
    }
    muestra.confirmada = true;
    muestra.confirmadaEnVentana = confirmacion < finVentana;
    const recurso = JSON.parse(texto);
    if (recurso.id !== id || recurso.priority !== 'high') {
      muestra.error = 'RESPUESTA_ESCRITURA';
      return;
    }
    const fila = await entorno.principal.eventoOutboxAuditoria.findUnique({
      where: {
        incidenciaId_versionIncidencia: {
          incidenciaId: id,
          versionIncidencia: 11n,
        },
      },
    });
    if (!fila) {
      muestra.error = 'OUTBOX_AUSENTE';
      return;
    }
    muestra.identidadCorrecta = true;
    const original = fila.evento;
    const limite = confirmacion + configuracion.limiteSondeoMs;
    while (performance.now() < limite) {
      comprobarCancelacion();
      try {
        const consulta = await fetch(
          entorno.urlBackend + '/audit/events/' + fila.id,
          {
            headers: { authorization: 'Bearer ' + fixture.auditor.token },
            signal: AbortSignal.timeout(
              Math.max(
                1,
                Math.min(configuracion.plazoHttpMs, limite - performance.now()),
              ),
            ),
          },
        );
        const textoConsulta = await consulta.text();
        if (consulta.status === 200) {
          const { receivedAt, ...evento } = JSON.parse(textoConsulta);
          if (!isDeepStrictEqual(evento, original) || !receivedAt) {
            muestra.error = 'EVENTO_DISTINTO';
            return;
          }
          muestra.disponibilidadMs = performance.now() - confirmacion;
          if (muestra.disponibilidadMs > configuracion.limiteSondeoMs)
            muestra.disponibilidadMs = null;
          return;
        }
        if (consulta.status !== 404) muestra.erroresSondeo++;
      } catch {
        muestra.erroresSondeo++;
      }
      await pausa(configuracion.sondeoMs);
    }
    muestra.error = 'EVENTO_NO_OBSERVADO_EN_30S';
  } catch (error) {
    muestra.error = entorno.cancelado ? 'CANCELADO' : 'ERROR_ESCRITURA_O_SONDA';
    muestra.escrituraMs ??= performance.now() - inicio;
  }
}

async function producir(fixture) {
  const tareas = [];
  const totalS = configuracion.calentamientoS + configuracion.duracionS;
  try {
    for (let indice = 0; indice < totalS * configuracion.tasa; indice++) {
      const programado = inicioMono + (indice * 1000) / configuracion.tasa;
      await esperarHasta(programado);
      const fase =
        indice < configuracion.calentamientoS * configuracion.tasa
          ? 'calentamiento'
          : 'medicion';
      const finVentana =
        inicioMono +
        (fase === 'calentamiento' ? configuracion.calentamientoS : totalS) *
          1000;
      tareas.push(
        escribirYObservar(indice, fase, programado, finVentana, fixture),
      );
    }
  } finally {
    await Promise.allSettled(tareas);
  }
}

async function ejecutarK6(fixture) {
  const config = {
    ...configuracion,
    inicioEpochMs,
    url: entorno.urlBackend.replace('127.0.0.1', 'host.docker.internal'),
    token: fixture.auditor.token,
    detalles: fixture.detalles,
    cursor: fixture.cursor,
  };
  await writeFile(
    join(entorno.temporal, 'carga-config.json'),
    JSON.stringify(config),
    { mode: 0o600 },
  );
  await copyFile(
    join(carpetaBackend, 'test/auditoria/carga/consultas.k6.js'),
    join(entorno.temporal, 'consultas.k6.js'),
  );
  await writeFile(join(entorno.temporal, 'k6-opciones.json'), '{}');
  const trabajo = entorno.ejecutar(
    'docker',
    [
      'run',
      '--rm',
      '--name',
      nombreK6,
      '--label',
      'com.docker.compose.project=' + entorno.proyecto,
      '--label',
      'com.docker.compose.service=carga-k6',
      '--cpus',
      '1',
      '--memory',
      '512m',
      '--user',
      String(process.getuid?.() ?? 0),
      ...(process.platform === 'linux'
        ? ['--add-host', 'host.docker.internal:host-gateway']
        : []),
      '--mount',
      `type=bind,source=${entorno.temporal},target=/prueba`,
      '-e',
      'AUDIT_CARGA_CONFIG=/prueba/carga-config.json',
      '-e',
      'AUDIT_CARGA_RESUMEN=/prueba/k6-resumen.json',
      configuracion.imagenK6,
      'run',
      '--config',
      '/prueba/k6-opciones.json',
      '--summary-mode=legacy',
      '--quiet',
      '/prueba/consultas.k6.js',
    ],
    { codigosAceptados: [0, 99] },
  );
  // Consultar los límites efectivos antes del inicio, no inferirlos del CLI.
  const medirLimites = entorno.hasta(
    async () => {
      const creado = await entorno.ejecutar(
        'docker',
        ['ps', '-aq', '--filter', 'name=^/' + nombreK6 + '$'],
        { capturar: true },
      );
      if (!creado.trim()) return false;
      const [contenedor] = await jsonDocker(['inspect', nombreK6]);
      const efectivos = limites(contenedor);
      assert.equal(efectivos.nanoCpus, 1000000000);
      assert.equal(efectivos.memoriaBytes, 536870912);
      assert.ok(
        performance.now() < inicioMono,
        'k6 debe estar preparado antes del calentamiento',
      );
      resultado.k6Efectivo = efectivos;
      return true;
    },
    'contenedor k6 y límites efectivos',
    9000,
  );
  const terminados = await Promise.allSettled([trabajo, medirLimites]);
  for (const terminado of terminados)
    if (terminado.status === 'rejected') throw terminado.reason;
  return JSON.parse(
    await readFile(join(entorno.temporal, 'k6-resumen.json'), 'utf8'),
  );
}

async function reconciliar() {
  const inicio = performance.now();
  let pendientes = 0;
  do {
    comprobarCancelacion();
    pendientes = await entorno.principal.eventoOutboxAuditoria.count({
      where: { fechaPublicacion: null },
    });
    const outbox = await entorno.principal.eventoOutboxAuditoria.count();
    const recibidos = await entorno.persistencia.eventoAuditoria.count();
    if (pendientes === 0 && recibidos === 10000 + outbox) break;
    await pausa(250);
  } while (performance.now() - inicio < 60000);
  const filas = await entorno.principal.eventoOutboxAuditoria.findMany();
  const { reconstruirEvento } =
    await import('../../audit-service/dist/consumo/services/persistir-evento.service.js');
  let integridad = true;
  let ausentes = 0;
  for (const original of filas) {
    const recibida = await entorno.persistencia.eventoAuditoria.findUnique({
      where: { eventId: original.id },
    });
    if (!recibida) ausentes++;
    else if (!isDeepStrictEqual(reconstruirEvento(recibida), original.evento))
      integridad = false;
  }
  const recibidos = await entorno.persistencia.eventoAuditoria.count();
  integridad &&= recibidos === 10000 + filas.length && ausentes === 0;
  const { COLA, COLA_REINTENTOS, COLA_FALLIDOS } =
    await import('../../audit-service/dist/consumo/configuracion/metadatos.js');
  const nombresColas = {
    events: COLA,
    retry: COLA_REINTENTOS,
    failed: COLA_FALLIDOS,
  };
  const colas = {};
  for (const cola of COLAS) {
    const transporte = new entorno.TransporteAudit(entorno.urlRabbit);
    entorno.transportes.add(transporte);
    try {
      const sesion = await transporte.abrir();
      colas[cola] = (
        await sesion.principal.checkQueue(nombresColas[cola])
      ).messageCount;
    } finally {
      await transporte.cerrarOrdenado();
      entorno.transportes.delete(transporte);
    }
  }
  return {
    pendientes,
    ausentes,
    integridad,
    originales: filas.length,
    recibidos,
    colas,
    cierreReconciliacionMs: performance.now() - inicio,
  };
}

async function capturarFinVentana() {
  await esperarHasta(
    inicioMono +
      (configuracion.calentamientoS + configuracion.duracionS) * 1000,
  );
  const inicio = performance.now();
  const pendientesOutbox = await entorno.principal.eventoOutboxAuditoria.count({
    where: { fechaPublicacion: null },
  });
  const originales = await entorno.principal.eventoOutboxAuditoria.count();
  const recibidos = await entorno.persistencia.eventoAuditoria.count();
  return {
    instanteMs: inicio - inicioMono,
    duracionConsultasMs: performance.now() - inicio,
    pendientesOutbox,
    originales,
    recibidos,
    diferenciaRecuentos: 10000 + originales - recibidos,
    memoriaNode: process.memoryUsage(),
    cpuNode: process.cpuUsage(),
    desfaseRelojMs:
      Date.now() - inicioEpochMs - (performance.now() - inicioMono),
  };
}

async function guardar() {
  if (!directorioResultado || !resultado) return;
  resultado.cierreVerificado = cierre;
  resultado.errorRecorrido = errorRecorrido?.message ?? null;
  if (!cierre || errorRecorrido) resultado.dictamenFinal = 'INCOMPLETO';
  else resultado.dictamenFinal = resultado.evaluacion?.dictamen ?? 'INCOMPLETO';
  const texto = JSON.stringify(resultado, null, 2);
  for (const secreto of Object.values(entorno.secretos))
    assert.ok(!texto.includes(secreto), 'Informe sin secretos');
  await writeFile(join(directorioResultado, 'resultado.json'), texto + '\n');
  const rutas = resultado.lecturas?.rutas ?? {};
  const tabla = Object.entries(rutas)
    .map(
      ([nombre, r]) =>
        `| ${nombre} | ${r.peticiones} | ${r.errores} | ${r.p95 ?? 'sin muestra'} |`,
    )
    .join('\n');
  await writeFile(
    join(directorioResultado, 'resumen.md'),
    `# Medición local de auditoría (#282)\n\nResponsable: Artina, con asistencia de Codex (GPT-6, variante no expuesta).\n\n- Fecha: ${resultado.fecha}.\n- Proyecto: ${entorno.proyecto}.\n- Dictamen: **${resultado.dictamenFinal}**.\n- Modo: ${humo ? 'humo; no acredita objetivos' : 'completo'}.\n- Cierre comprobado: ${cierre}. Volúmenes conservados.\n- Programadas/confirmadas/visibles: ${resultado.evaluacion?.programadas ?? 0}/${resultado.evaluacion?.confirmadas ?? 0}/${resultado.evaluacion?.visibles ?? 0}.\n- Fracción confirmada consultable < 5 s: ${resultado.evaluacion?.proporcionAntesDe5s ?? 'sin datos'}.\n\n| Ruta | Peticiones | Errores | p95 ms (todos los intentos) |\n| --- | --- | --- | --- |\n${tabla}\n\nConfiguración, recursos efectivos, revisión Git, recuentos, reconciliación y todas las muestras numéricas en [resultado.json](resultado.json).\n\nReloj monotónico del mismo host desde respuesta HTTP confirmada, incluido lookup de identidad outbox y sondeo de 100 ms; no es una medición desde el instante exacto del commit SQL. Ambos servicios, productor y sonda comparten proceso Node; k6 usa Docker con una CPU y 512 MiB. Historia inicial sintética insertada antes de medir. No acredita capacidad cloud, AWS ni restauración.\n`,
  );
  console.log('Evidencias guardadas: ' + directorioResultado);
  console.log('Dictamen de carga: ' + resultado.dictamenFinal);
}

async function verificar() {
  try {
    await entorno.preparar();
    // Descargar y comprobar k6 fuera del calentamiento y de la medición.
    await entorno.ejecutar('docker', ['pull', configuracion.imagenK6]);
    const fixture = await prepararCarga(entorno);
    console.log(
      'Preparación: 1000 incidencias y 10000 eventos sintéticos válidos; outbox vacía.',
    );
    const recursos = await inventario();
    assert.ok(
      recursos.cpuHost.logicas > 0 &&
        recursos.docker.cpu > 0 &&
        recursos.docker.memoriaBytes > 0,
    );
    directorioResultado = resolve(
      carpetaBackend,
      '../docs/auditoria/resultados-carga',
      entorno.proyecto,
    );
    await mkdir(directorioResultado, { recursive: true });
    resultado = {
      fecha: new Date().toISOString(),
      proyecto: entorno.proyecto,
      configuracion,
      recursos,
    };
    inicioMono = performance.now() + 10000;
    inicioEpochMs = Date.now() + 10000;
    resultado.inicioProgramado = new Date(inicioEpochMs).toISOString();
    console.log(
      `Carga ${humo ? 'de humo' : 'completa'}: calentamiento ${configuracion.calentamientoS}s, medición ${configuracion.duracionS}s, 5 cambios/s y 5 VUs.`,
    );
    // Ambos trabajos se esperan incluso si uno falla; nunca limpiar con sondas aún vivas.
    const trabajos = await Promise.allSettled([
      ejecutarK6(fixture),
      producir(fixture),
      capturarFinVentana(),
    ]);
    resultado.muestras = muestras;
    for (const trabajo of trabajos)
      if (trabajo.status === 'rejected') throw trabajo.reason;
    resultado.lecturas = trabajos[0].value;
    resultado.finVentana = trabajos[2].value;
    resultado.reconciliacion = await reconciliar();
    const finales = await inventario();
    resultado.recursosFinales = finales;
    const recursosEstables =
      isDeepStrictEqual(recursos.contenedores, finales.contenedores) &&
      isDeepStrictEqual(recursos.docker, finales.docker) &&
      recursos.node.pid === finales.node.pid;
    const medidas = muestras.filter((m) => m.fase === 'medicion');
    resultado.evaluacion = evaluarCarga({
      humo,
      programadas: configuracion.duracionS * configuracion.tasa,
      muestras: medidas,
      rutas: resultado.lecturas.rutas,
      pendientes:
        resultado.reconciliacion.pendientes + resultado.reconciliacion.ausentes,
      integridad: resultado.reconciliacion.integridad,
      recursosEstables,
      lecturasCompletas:
        resultado.lecturas.duracionRealMs >=
          (configuracion.calentamientoS + configuracion.duracionS) * 1000 &&
        Math.abs(resultado.finVentana.desfaseRelojMs) < 500,
    });
    resultado.tasaConfirmadaPorSegundo =
      resultado.evaluacion.confirmadas / configuracion.duracionS;
    resultado.tasaLecturasPorSegundo =
      Object.values(resultado.lecturas.rutas).reduce(
        (suma, ruta) => suma + ruta.peticiones,
        0,
      ) / configuracion.duracionS;
    console.log(
      'Reconciliación final realizada; cerrando recursos antes del dictamen.',
    );
  } catch (error) {
    errorRecorrido = error;
  } finally {
    if (entorno.creado) {
      try {
        const existe = await entorno.ejecutar(
          'docker',
          ['ps', '-aq', '--filter', 'name=^/' + nombreK6 + '$'],
          {
            capturar: true,
            limpieza: true,
          },
        );
        if (existe.trim())
          await entorno.ejecutar('docker', ['rm', '-f', nombreK6], {
            capturar: true,
            limpieza: true,
          });
      } catch {
        /* Puede haberse retirado ya por --rm; cerrar comprueba ausencia por etiqueta. */
      }
    }
    try {
      await entorno.cerrar();
      cierre = true;
    } catch (error) {
      errorRecorrido ??= error;
    }
    await guardar();
  }
  if (errorRecorrido) throw errorRecorrido;
  if (!['CUMPLIDO', 'HUMO_NO_ACREDITA'].includes(resultado.dictamenFinal))
    throw new Error('OBJETIVOS_' + resultado.dictamenFinal);
  console.log(
    humo
      ? 'Humo de carga completado. No acredita 5 s/500 ms.'
      : 'Medición de carga completada; objetivos acreditados solo para este entorno.',
  );
}

verificar().catch((error) => {
  console.error(
    'Verificación de carga incompleta o incumplida: ' + error.message,
  );
  process.exitCode = 1;
});
