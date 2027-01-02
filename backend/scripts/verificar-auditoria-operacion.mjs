import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import {
  EntornoIntegrado,
  carpetaBackend,
  COLAS,
} from './auditoria/entorno-integrado.mjs';
import { normalizarRestricciones } from './auditoria/normalizar-restricciones.mjs';

assert.equal(
  process.argv.length,
  2,
  'Este ensayo no admite destinos ni archivos externos',
);
const origen = new EntornoIntegrado();
const destino = new EntornoIntegrado();
const resultado = {
  fecha: new Date().toISOString(),
  origen: origen.proyecto,
  destino: destino.proyecto,
  restauracionSql: false,
  restricciones: false,
  consultas: false,
  recuperacionPendiente: false,
  duplicado: false,
  desactivacion: false,
  copiaFisicaBroker: 'NO_ENSAYADA',
  cierreOrigen: false,
  cierreDestino: false,
  dictamen: 'INCOMPLETO',
};
let carpetaResultado;

function iguales(actual, esperado, mensaje) {
  assert.ok(isDeepStrictEqual(actual, esperado), mensaje);
}
function rutasDiferentes(actual, esperado, ruta = '') {
  if (isDeepStrictEqual(actual, esperado)) return [];
  if (actual instanceof Date || esperado instanceof Date) return [ruta];
  if (Array.isArray(actual) && Array.isArray(esperado)) {
    const diferencias =
      actual.length === esperado.length ? [] : [ruta + '.length'];
    for (let i = 0; i < Math.min(actual.length, esperado.length); i++)
      diferencias.push(
        ...rutasDiferentes(actual[i], esperado[i], `${ruta}[${i}]`),
      );
    return diferencias.length ? diferencias : [ruta];
  }
  if (
    actual &&
    esperado &&
    typeof actual === 'object' &&
    typeof esperado === 'object'
  ) {
    const diferencias = [];
    for (const clave of new Set([
      ...Object.keys(actual),
      ...Object.keys(esperado),
    ]))
      diferencias.push(
        ...rutasDiferentes(
          actual[clave],
          esperado[clave],
          ruta ? ruta + '.' + clave : clave,
        ),
      );
    return diferencias.length ? diferencias : [ruta];
  }
  return [ruta];
}
async function capturar(entorno, id) {
  return {
    incidencia: await entorno.principal.incident.findUniqueOrThrow({
      where: { id },
    }),
    ubicacion: await entorno.principal.incidentLocation.findUniqueOrThrow({
      where: { incidentId: id },
    }),
    outbox: await entorno.principal.eventoOutboxAuditoria.findMany({
      orderBy: { versionIncidencia: 'asc' },
    }),
    eventos: await entorno.persistencia.eventoAuditoria.findMany({
      orderBy: { incidentVersion: 'asc' },
    }),
    restricciones: await entorno.persistencia.$queryRawUnsafe(
      "SELECT conname, pg_get_constraintdef(oid) AS definicion FROM pg_constraint WHERE conrelid='audit_events'::regclass ORDER BY conname",
    ),
    indices: await entorno.persistencia.$queryRawUnsafe(
      "SELECT indexname, indexdef FROM pg_indexes WHERE tablename='audit_events' ORDER BY indexname",
    ),
    triggers: await entorno.persistencia.$queryRawUnsafe(
      "SELECT tgname, pg_get_triggerdef(oid) AS definicion FROM pg_trigger WHERE tgrelid='audit_events'::regclass AND NOT tgisinternal ORDER BY tgname",
    ),
  };
}
async function esperarPersistencia(entorno, numero) {
  await entorno.hasta(
    async () =>
      (await entorno.principal.eventoOutboxAuditoria.count({
        where: { fechaPublicacion: null },
      })) === 0 &&
      (await entorno.persistencia.eventoAuditoria.count()) === numero,
    'todos los originales publicados y persistidos después de recuperar',
  );
}
async function loginRestaurado(cuenta) {
  const respuesta = await destino.peticion('/auth/login', {
    metodo: 'POST',
    cuerpo: {
      usernameOrEmail: cuenta.username,
      password: 'clave-exclusiva-integracion',
    },
  });
  assert.ok(typeof respuesta.accessToken === 'string');
  return respuesta.accessToken;
}
async function copiarBases() {
  assert.equal(
    origen.aplicaciones.size,
    0,
    'No debe haber procesos escritores durante las copias',
  );
  const copias = [];
  for (const [servicio, nombre, usuario] of [
    ['postgres', 'principal', 'principal_integrada'],
    ['audit-db', 'auditoria', 'audit_integrada'],
  ]) {
    const archivo = join(origen.temporal, nombre + '.dump');
    await origen.compose([
      'exec',
      '-T',
      servicio,
      'pg_dump',
      '--username',
      usuario,
      '--dbname',
      origen.base,
      '--format=custom',
      '--file=/tmp/urbanpulse-copia.dump',
    ]);
    await origen.compose([
      'cp',
      servicio + ':/tmp/urbanpulse-copia.dump',
      archivo,
    ]);
    await origen.compose([
      'exec',
      '-T',
      servicio,
      'rm',
      '--',
      '/tmp/urbanpulse-copia.dump',
    ]);
    const bytes = await readFile(archivo);
    assert.ok(bytes.length > 0);
    copias.push({
      nombre,
      bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    });
  }
  return copias;
}

async function comprobarRestricciones() {
  await destino.sql(
    'audit-db',
    `
DO $pruebas$
BEGIN
  BEGIN
    UPDATE audit_events SET schema_version=schema_version;
    RAISE EXCEPTION 'UPDATE no bloqueado';
  EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
  BEGIN
    DELETE FROM audit_events;
    RAISE EXCEPTION 'DELETE no bloqueado';
  EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
  BEGIN
    TRUNCATE audit_events;
    RAISE EXCEPTION 'TRUNCATE no bloqueado';
  EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
  BEGIN
    INSERT INTO audit_events SELECT * FROM audit_events LIMIT 1;
    RAISE EXCEPTION 'UUID duplicado no bloqueado';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    INSERT INTO audit_events (event_id,schema_version,incident_id,incident_version,action,
      actor_type,actor_id,actor_role,occurred_at,received_at,correlation_id,reason_text,reason_truncated,changes)
    SELECT gen_random_uuid(),schema_version,incident_id,incident_version,action,
      actor_type,actor_id,actor_role,occurred_at,received_at,correlation_id,reason_text,reason_truncated,changes
      FROM audit_events LIMIT 1;
    RAISE EXCEPTION 'Version duplicada no bloqueada';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    INSERT INTO audit_events (event_id,schema_version,incident_id,incident_version,action,
      actor_type,actor_id,actor_role,occurred_at,correlation_id,changes)
    VALUES (gen_random_uuid(),0,gen_random_uuid(),1,'incident.created','user',
      '00000000-0000-4000-8000-000000000001','civic',now(),gen_random_uuid(),'{}'::jsonb);
    RAISE EXCEPTION 'Schema version invalida no bloqueada';
  EXCEPTION WHEN check_violation THEN NULL; END;
END
$pruebas$;
`,
  );
}

async function comprobarActores(entorno) {
  // Cada inserción, incluso la válida, se revierte en su subtransacción.
  // Comprueba el CHECK SQL básico; los permisos HTTP y el consumidor son más estrictos.
  await entorno.sql(
    'audit-db',
    `
DO $actores$
DECLARE caso RECORD; aceptado BOOLEAN;
BEGIN
  FOR caso IN SELECT * FROM (VALUES
    ('user','00000000-0000-4000-8000-000000000001','civic','incident.created',true),
    ('user','00000000-0000-4000-8000-000000000001','admin','incident.created',true),
    ('user','00000000-0000-4000-8000-000000000001','administrative','incident.created',true),
    ('user','00000000-0000-4000-8000-000000000001','department','incident.created',true),
    ('user','00000000-0000-4000-8000-000000000001','team','incident.created',true),
    ('user','00000000-0000-4000-8000-000000000001','technician','incident.created',true),
    ('user','00000000-0000-4000-8000-000000000001','analyst','incident.created',true),
    ('user','00000000-0000-4000-8000-000000000001','auditor','incident.created',false),
    ('user','00000000-0000-4000-8000-000000000001','intruso','incident.created',false),
    ('user','00000000-0000-4000-8000-000000000001',NULL,'incident.created',false),
    ('user','no-es-uuid','admin','incident.created',false),
    ('user','backend.priority','admin','incident.created',false),
    ('service','backend.priority',NULL,'incident.priority_changed',true),
    ('service','servicio.distinto',NULL,'incident.priority_changed',false),
    ('service','backend.priority','admin','incident.priority_changed',false),
    ('service','backend.priority',NULL,'incident.created',false)
  ) AS casos(tipo,identificador,rol,accion,esperado)
  LOOP
    aceptado := false;
    BEGIN
      INSERT INTO audit_events (event_id,schema_version,incident_id,incident_version,action,
        actor_type,actor_id,actor_role,occurred_at,correlation_id,reason_text,changes)
      VALUES (gen_random_uuid(),1,gen_random_uuid(),1,caso.accion::"AccionAuditoria",
        caso.tipo::"TipoActor",caso.identificador,caso.rol,now(),gen_random_uuid(),
        CASE WHEN caso.accion='incident.priority_changed' THEN 'Prueba de actor SQL' ELSE NULL END,'{}'::jsonb);
      aceptado := true;
      RAISE EXCEPTION 'Revertir insercion de ensayo' USING ERRCODE='P0002';
    EXCEPTION WHEN no_data_found THEN NULL; WHEN check_violation THEN NULL;
    END;
    IF aceptado IS DISTINCT FROM caso.esperado THEN
      RAISE EXCEPTION 'Restriccion SQL de actor no conserva el comportamiento esperado';
    END IF;
  END LOOP;
END
$actores$;
`,
  );
}

async function guardar() {
  if (!carpetaResultado) return;
  const texto = JSON.stringify(resultado, null, 2);
  for (const entorno of [origen, destino])
    for (const secreto of Object.values(entorno.secretos))
      assert.ok(!texto.includes(secreto), 'La evidencia no contiene secretos');
  await writeFile(join(carpetaResultado, 'resultado.json'), texto + '\n');
  await writeFile(
    join(carpetaResultado, 'resumen.md'),
    `# Ensayo de operación de auditoría (#283)\n\nResponsable: Artina, con asistencia de Codex (GPT-6, variante no expuesta).\n\n- Fecha: ${resultado.fecha}.\n- Origen: ${origen.proyecto}.\n- Destino nuevo: ${destino.proyecto}.\n- Dictamen: **${resultado.dictamen}**.\n- Restauración de ambas bases: ${resultado.restauracionSql}.\n- Restricciones e inmutabilidad: ${resultado.restricciones}.\n- Consultas tras restaurar: ${resultado.consultas}.\n- Recuperación de pendiente: ${resultado.recuperacionPendiente}.\n- Duplicado sin modificar receivedAt: ${resultado.duplicado}.\n- Desactivación y reactivación conservando datos: ${resultado.desactivacion}.\n- Cierre origen/destino: ${resultado.cierreOrigen}/${resultado.cierreDestino}; volúmenes conservados.\n\n[Datos numéricos y hashes de copias](resultado.json). Los dumps con datos de prueba viven en el temporal propio y se eliminan al cerrar; no se versionan. No restaura físicamente mensajes de RabbitMQ: utiliza un broker nuevo y recupera un pendiente de la base principal. No acredita restauración cloud, S3, roles/ACL SQL de producción ni retención acordada con cliente.\n`,
  );
  console.log('Evidencias de operación: ' + carpetaResultado);
}

async function verificar() {
  let fallo;
  try {
    await origen.preparar();
    carpetaResultado = resolve(
      carpetaBackend,
      '../docs/auditoria/resultados-operacion',
      origen.proyecto,
    );
    await mkdir(carpetaResultado, { recursive: true });
    resultado.revision = (
      await origen.ejecutar('git', ['rev-parse', 'HEAD'], { capturar: true })
    ).trim();
    resultado.fuentes = {};
    for (const archivo of [
      'scripts/verificar-auditoria-operacion.mjs',
      'scripts/auditoria/entorno-integrado.mjs',
      'scripts/auditoria/normalizar-restricciones.mjs',
    ])
      resultado.fuentes[archivo] = createHash('sha256')
        .update(await readFile(join(carpetaBackend, archivo)))
        .digest('hex');
    const ciudadano = await origen.cuenta('civic');
    const admin = await origen.cuenta('admin');
    const auditor = await origen.cuenta('auditor');
    const incidencia = await origen.peticion('/incidents', {
      metodo: 'POST',
      estado: 201,
      token: ciudadano.token,
      cuerpo: {
        title: 'Restauracion auditoria',
        latitude: 36.72,
        longitude: -4.42,
      },
    });
    await origen.peticion('/incidents/' + incidencia.id + '/status', {
      metodo: 'PATCH',
      token: admin.token,
      cuerpo: { status: 'validated', cause: 'Validacion previa a copia' },
    });
    await esperarPersistencia(origen, 2);
    await origen.pararBackend();
    await origen.iniciarBackend({ publicar: false });
    await origen.peticion('/incidents/' + incidencia.id + '/priority', {
      metodo: 'PATCH',
      token: admin.token,
      cuerpo: { priority: 'high', cause: 'Pendiente incluido en copia' },
    });
    await origen.pararBackend();
    await origen.pararAudit();
    for (const cola of COLAS)
      assert.equal((await origen.inspeccionar(cola)).length, 0);
    await comprobarActores(origen);
    resultado.actoresOrigen = true;
    const instantanea = await capturar(origen, incidencia.id);
    assert.equal(instantanea.outbox.length, 3);
    assert.equal(instantanea.eventos.length, 2);
    assert.equal(
      instantanea.outbox.filter((f) => f.fechaPublicacion === null).length,
      1,
    );
    assert.equal(instantanea.incidencia.versionAuditoria, 3n);
    resultado.copias = await copiarBases();
    console.log(
      'Origen detenido: dos eventos persistidos y un pendiente; copias coordinadas de ambas bases creadas.',
    );

    await destino.preparar({
      copiasDe: origen,
      publicar: false,
      consumir: false,
    });
    const restaurada = await capturar(destino, incidencia.id);
    const comparable = (valor) => ({
      ...valor,
      restricciones: normalizarRestricciones(valor.restricciones),
    });
    const diferencias = rutasDiferentes(
      comparable(restaurada),
      comparable(instantanea),
    );
    if (diferencias.length) {
      resultado.diagnosticoRestauracion = {
        rutasDiferentes: diferencias.slice(0, 100),
        esquema: {},
      };
      for (const apartado of ['restricciones', 'indices', 'triggers'])
        if (!isDeepStrictEqual(restaurada[apartado], instantanea[apartado]))
          resultado.diagnosticoRestauracion.esquema[apartado] = {
            origen: instantanea[apartado],
            destino: restaurada[apartado],
          };
      console.error(
        'Diferencias de restauración (solo rutas, sin datos): ' +
          diferencias.slice(0, 100).join(', '),
      );
    }
    iguales(
      comparable(restaurada),
      comparable(instantanea),
      'Restauración conserva negocio, outbox, UUID/versiones/receivedAt, restricciones e índices',
    );
    resultado.restauracionSql = true;
    resultado.conversionRolesNormalizada = !isDeepStrictEqual(
      restaurada.restricciones,
      instantanea.restricciones,
    );
    await comprobarActores(destino);
    resultado.actoresDestino = true;
    await comprobarRestricciones();
    iguales(
      await destino.persistencia.eventoAuditoria.findMany({
        orderBy: { incidentVersion: 'asc' },
      }),
      instantanea.eventos,
      'Pruebas negativas no alteran el historial restaurado',
    );
    resultado.restricciones = true;
    let tokenAuditor = await loginRestaurado(auditor);
    const { reconstructEvent: reconstruirEvento } =
      await import('../../audit-service/dist/consumer/services/event-store.service.js');
    for (const fila of instantanea.eventos) {
      const detalle = await destino.peticion('/audit/events/' + fila.eventId, {
        token: tokenAuditor,
      });
      iguales(
        detalle,
        {
          ...reconstruirEvento(fila),
          receivedAt: fila.receivedAt.toISOString(),
        },
        'Detalle exacto tras restaurar',
      );
    }
    const pagina = await destino.peticion('/audit/events?limit=1', {
      token: tokenAuditor,
    });
    assert.ok(pagina.nextCursor);
    assert.equal(
      (
        await destino.peticion(
          '/audit/events?limit=1&cursor=' +
            encodeURIComponent(pagina.nextCursor),
          { token: tokenAuditor },
        )
      ).items.length,
      1,
    );
    assert.equal(
      (await destino.peticion('/audit/statistics', { token: tokenAuditor }))
        .total,
      2,
    );
    resultado.consultas = true;
    console.log(
      'Restauración en bases nuevas: filas y esquema exactos; restricciones activas y consultas con JWT real correctas.',
    );

    await destino.pararBackend();
    await destino.pararAudit();
    await destino.iniciarAudit(true);
    await destino.iniciarBackend();
    await esperarPersistencia(destino, 3);
    for (const fila of instantanea.eventos)
      iguales(
        await destino.persistencia.eventoAuditoria.findUnique({
          where: { eventId: fila.eventId },
        }),
        fila,
        'Recuperar pendiente no modifica recepciones anteriores',
      );
    const outbox = await destino.principal.eventoOutboxAuditoria.findMany({
      orderBy: { versionIncidencia: 'asc' },
    });
    iguales(
      outbox.map((f) => f.evento),
      instantanea.outbox.map((f) => f.evento),
      'Publicador usa originales restaurados, sin reconstruir eventos',
    );
    for (const original of outbox) {
      const recibida =
        await destino.persistencia.eventoAuditoria.findUniqueOrThrow({
          where: { eventId: original.id },
        });
      iguales(
        reconstruirEvento(recibida),
        original.evento,
        'Todos los originales restaurados llegan íntegros',
      );
    }
    resultado.recuperacionPendiente = true;
    const filaAntes =
      await destino.persistencia.eventoAuditoria.findUniqueOrThrow({
        where: { eventId: outbox[0].id },
      });
    const duplicados = async () =>
      Number(
        (await destino.metricas(true)).match(
          /consume_total\{resultado="duplicado"\} (\d+)/,
        )?.[1] ?? 0,
      );
    const antes = await duplicados();
    await destino.repetir(outbox[0].evento);
    await destino.hasta(
      async () => (await duplicados()) > antes,
      'duplicado después de restauración procesado',
    );
    iguales(
      await destino.persistencia.eventoAuditoria.findUniqueOrThrow({
        where: { eventId: outbox[0].id },
      }),
      filaAntes,
      'Reentrega conserva UUID y receivedAt restaurados',
    );
    assert.equal(
      (await destino.peticion('/audit/statistics', { token: tokenAuditor }))
        .total,
      3,
    );
    resultado.duplicado = true;
    console.log(
      'Pendiente restaurado publicado/consumido por procesos reales; reentrega sin cambiar fila/receivedAt ni indicadores.',
    );

    const filasAntes = await destino.persistencia.eventoAuditoria.findMany({
      orderBy: { incidentVersion: 'asc' },
    });
    await destino.pararBackend();
    await destino.pararAudit();
    await destino.iniciarAudit(false, false);
    await destino.iniciarBackend({ publicar: false, consultar: false });
    for (const ruta of [
      '/audit/events',
      '/audit/events/' + outbox[0].id,
      '/audit/statistics',
    ])
      assert.equal(
        (await destino.peticion(ruta, { token: tokenAuditor, estado: 503 }))
          .code,
        'AUDIT_UNAVAILABLE',
      );
    iguales(
      await destino.persistencia.eventoAuditoria.findMany({
        orderBy: { incidentVersion: 'asc' },
      }),
      filasAntes,
      'Desactivar conserva historial',
    );
    await destino.pararBackend();
    await destino.pararAudit();
    await destino.iniciarAudit(true);
    await destino.iniciarBackend();
    tokenAuditor = await loginRestaurado(auditor);
    assert.equal(
      (await destino.peticion('/audit/statistics', { token: tokenAuditor }))
        .total,
      3,
    );
    resultado.desactivacion = true;
    resultado.eventosOriginales = 3;
    resultado.eventosCopiados = 2;
    resultado.pendientesRecuperados = 1;
    console.log(
      'Desactivación y reactivación sin borrar datos: correctas. Comprobando cierre de ambos proyectos.',
    );
  } catch (error) {
    fallo = error;
  } finally {
    for (const [entorno, clave] of [
      [destino, 'cierreDestino'],
      [origen, 'cierreOrigen'],
    ]) {
      try {
        await entorno.cerrar();
        resultado[clave] = true;
      } catch (error) {
        fallo ??= error;
      }
    }
    if (!fallo) resultado.dictamen = 'COMPLETADO';
    resultado.error = fallo?.message ?? null;
    await guardar();
  }
  if (fallo) throw fallo;
  console.log(
    'Verificación de operación completada. Dos bases restauradas; no acredita copia física del broker ni cloud.',
  );
}

verificar().catch((error) => {
  console.error('Verificación de operación incompleta: ' + error.message);
  process.exitCode = 1;
});
