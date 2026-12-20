import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { EntornoIntegrado, COLAS } from './auditoria/entorno-integrado.mjs';

const entorno = new EntornoIntegrado();
const originales = new Map();
const reservado = 'MOTIVO_PRIVADO_281';
const iguales = (actual, esperado, mensaje) =>
  assert.ok(isDeepStrictEqual(actual, esperado), mensaje);
const actor = (cuenta) => ({ type: 'user', id: cuenta.id, role: cuenta.role });
let ciudadano, admin, auditor;

async function recordar(incidenciaId, accion, autor, cambios, motivo) {
  const filas = await entorno.principal.eventoOutboxAuditoria.findMany({
    where: { incidenciaId },
    orderBy: { versionIncidencia: 'asc' },
  });
  const conocidos = [...originales.values()].filter(
    (e) => e.incidentId === incidenciaId,
  ).length;
  assert.equal(
    filas.length,
    conocidos + 1,
    'Una operación confirmada produce exactamente un nuevo evento',
  );
  const fila = filas.at(-1),
    evento = fila.evento;
  assert.equal(evento.eventId, fila.id, 'Identidad de outbox y evento');
  assert.equal(
    evento.incidentId,
    incidenciaId,
    'UUID de incidencia conservado',
  );
  assert.equal(
    evento.incidentVersion,
    conocidos + 1,
    'Versiones consecutivas, sin consumir versión tras rollback',
  );
  assert.equal(fila.versionIncidencia, BigInt(evento.incidentVersion));
  assert.equal(evento.schemaVersion, 1);
  assert.equal(evento.action, accion);
  iguales(
    evento.actor,
    autor,
    'Actor derivado del servidor y rol histórico correctos',
  );
  iguales(
    evento.changes,
    cambios,
    'Valores anteriores/nuevos de la operación correctos',
  );
  iguales(
    evento.reason,
    motivo === null ? null : { text: motivo, truncated: false },
    'Motivo y truncado según contrato',
  );
  assert.match(
    evento.correlationId,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
  assert.equal(new Date(evento.occurredAt).toISOString(), evento.occurredAt);
  assert.equal(
    (
      await entorno.principal.incident.findUniqueOrThrow({
        where: { id: incidenciaId },
      })
    ).versionAuditoria,
    BigInt(filas.length),
  );
  originales.set(fila.id, structuredClone(evento));
  return evento;
}

async function alta(titulo) {
  const creada = await entorno.peticion('/incidents', {
    metodo: 'POST',
    estado: 201,
    token: ciudadano.token,
    cuerpo: {
      title: titulo,
      description: reservado,
      latitude: 36.72,
      longitude: -4.42,
    },
  });
  assert.equal(
    creada.civicId,
    ciudadano.id,
    'El propietario procede del ciudadano autenticado',
  );
  const cambios = Object.fromEntries(
    Object.entries({
      status: 'reported',
      priority: 'low',
      categoryId: null,
      urbanAssetId: null,
      departmentId: null,
      teamId: null,
      technicianId: null,
    }).map(([campo, after]) => [campo, { before: null, after }]),
  );
  return {
    incidencia: creada,
    evento: await recordar(
      creada.id,
      'incident.created',
      actor(ciudadano),
      cambios,
      null,
    ),
  };
}

async function converger() {
  await entorno.hasta(async () => {
    const pendientes = await entorno.principal.eventoOutboxAuditoria.count({
      where: { fechaPublicacion: null },
    });
    return (
      pendientes === 0 &&
      (await entorno.persistencia.eventoAuditoria.count()) === originales.size
    );
  }, 'publicación y persistencia de todos los eventos originales');
  assert.equal(
    await entorno.principal.eventoOutboxAuditoria.count(),
    originales.size,
    'Ninguna operación rechazada genera evento',
  );
  for (const [id, original] of originales) {
    const detalle = await entorno.peticion('/audit/events/' + id, {
      token: auditor.token,
    });
    const { receivedAt, ...evento } = detalle;
    iguales(
      evento,
      original,
      'El detalle HTTP reproduce exactamente el evento original de outbox',
    );
    assert.equal(
      new Date(receivedAt).toISOString(),
      receivedAt,
      'Fecha de primera recepción válida',
    );
  }
}

async function estadisticas(filtros = '', token = auditor.token) {
  const datos = await entorno.peticion(
    '/audit/statistics' + (filtros ? '?' + filtros : ''),
    { token },
  );
  assert.equal(
    datos.byAction.reduce((suma, fila) => suma + fila.count, 0),
    datos.total,
    'Suma por acción coherente',
  );
  assert.equal(
    datos.series.reduce((suma, fila) => suma + fila.count, 0),
    datos.total,
    'Serie UTC coherente',
  );
  assert.equal(datos.consistency, 'eventual');
  assert.equal(datos.coverageStartedAt, null);
  return datos;
}

async function instantanea(id) {
  return {
    incidencia: await entorno.principal.incident.findUniqueOrThrow({
      where: { id },
    }),
    incidencias: await entorno.principal.incident.count(),
    ubicaciones: await entorno.principal.incidentLocation.count(),
    eventos: await entorno.principal.eventoOutboxAuditoria.count(),
    estados: await entorno.principal.cambioEstado.count(),
    prioridades: await entorno.principal.cambioPrioridad.count(),
    asignaciones: await entorno.principal.cambioAsignacion.count(),
    imagenes: await entorno.principal.incidentImage.count(),
  };
}
function formulario() {
  const datos = new FormData();
  datos.append(
    'images',
    new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], {
      type: 'image/jpeg',
    }),
    'foto-prueba.jpg',
  );
  return datos;
}
function comprobarMensaje(mensaje) {
  const id = mensaje.properties.messageId;
  const original = originales.get(id);
  assert.ok(
    original,
    'Toda entrega inspeccionada debe tener origen conocido en outbox',
  );
  iguales(
    JSON.parse(mensaje.content.toString('utf8')),
    original,
    'Cuerpo original preservado en colas y reenvíos',
  );
  assert.equal(mensaje.properties.correlationId, original.correlationId);
  assert.equal(mensaje.properties.type, original.action);
  assert.equal(mensaje.properties.deliveryMode, 2);
}

async function verificar() {
  try {
    await entorno.preparar();
    const cuentas = {};
    for (const rol of [
      'civic',
      'admin',
      'auditor',
      'administrative',
      'department',
      'team',
      'technician',
      'analyst',
    ])
      cuentas[rol] = await entorno.cuenta(rol);
    ({ civic: ciudadano, admin, auditor } = cuentas);
    const departamento = await entorno.principal.department.create({
      data: { name: 'Departamento integrado' },
    });
    const equipo = await entorno.principal.team.create({
      data: { name: 'Equipo integrado', departmentId: departamento.id },
    });
    await entorno.principal.teamMember.create({
      data: {
        userId: cuentas.technician.id,
        teamId: equipo.id,
        isTechnician: true,
      },
    });

    const { incidencia: principal } = await alta('Incidencia integrada');
    const id = principal.id;
    await entorno.peticion(`/incidents/${id}/status`, {
      metodo: 'PATCH',
      token: admin.token,
      cuerpo: { status: 'validated', cause: reservado },
    });
    await recordar(
      id,
      'incident.status_changed',
      actor(admin),
      { status: { before: 'reported', after: 'validated' } },
      reservado,
    );
    await entorno.peticion(`/incidents/${id}/priority`, {
      metodo: 'PATCH',
      token: admin.token,
      cuerpo: { priority: 'high', cause: reservado },
    });
    await recordar(
      id,
      'incident.priority_changed',
      actor(admin),
      { priority: { before: 'low', after: 'high' } },
      reservado,
    );
    await entorno
      .servicioIncidencias()
      .cambiarPrioridadAutomatica(id, { priority: 'medium', cause: reservado });
    await recordar(
      id,
      'incident.priority_changed',
      { type: 'service', id: 'backend.priority' },
      { priority: { before: 'high', after: 'medium' } },
      reservado,
    );

    const clave = randomUUID();
    const imagenes = await entorno.peticion(`/incidents/${id}/images`, {
      metodo: 'POST',
      estado: 201,
      token: ciudadano.token,
      cuerpo: formulario(),
      cabeceras: { 'Idempotency-Key': clave },
    });
    assert.equal(imagenes.length, 1, 'Una foto confirmada por multipart');
    const idsFotos = imagenes.map((foto) => foto.id).sort();
    await recordar(
      id,
      'incident.images_added',
      actor(ciudadano),
      { imageIds: { before: [], after: idsFotos } },
      null,
    );
    const antesRepetida = await instantanea(id);
    await entorno.peticion(`/incidents/${id}/images`, {
      metodo: 'POST',
      estado: 201,
      token: ciudadano.token,
      cuerpo: formulario(),
      cabeceras: { 'Idempotency-Key': clave },
    });
    iguales(
      await instantanea(id),
      antesRepetida,
      'Reintentar tanda confirmada no crea versión, evento o foto',
    );

    await entorno.peticion(`/incidents/${id}/assignment`, {
      metodo: 'PATCH',
      token: admin.token,
      cuerpo: {
        departmentId: departamento.id,
        teamId: equipo.id,
        technicianId: cuentas.technician.id,
        cause: reservado,
      },
    });
    await recordar(
      id,
      'incident.assignment_changed',
      actor(admin),
      {
        departmentId: { before: null, after: departamento.id },
        teamId: { before: null, after: equipo.id },
        technicianId: { before: null, after: cuentas.technician.id },
        status: { before: 'validated', after: 'assigned' },
      },
      reservado,
    );
    await converger();
    assert.equal(
      originales.size,
      6,
      'Cinco acciones y prioridad automática: seis operaciones',
    );
    console.log(
      'Cinco acciones y actor automático: HTTP/SQL/outbox/RabbitMQ/audit-db/detalle exactos; fotos con S3 sustituido e idempotencia correctas.',
    );

    const vistos = new Set();
    let cursor;
    do {
      const parametros = new URLSearchParams({
        incidentId: id,
        limit: '2',
        ...(cursor ? { cursor } : {}),
      });
      const pagina = await entorno.peticion('/audit/events?' + parametros, {
        token: auditor.token,
      });
      assert.equal(pagina.limit, 2);
      assert.equal(pagina.consistency, 'eventual');
      assert.equal(pagina.coverageStartedAt, null);
      for (const resumen of pagina.items) {
        assert.ok(!vistos.has(resumen.eventId), 'Cursor no repite eventos');
        assert.ok(
          originales.has(resumen.eventId),
          'Listado sin eventos desconocidos',
        );
        assert.ok(!('changes' in resumen) && !('reason' in resumen));
        vistos.add(resumen.eventId);
      }
      cursor = pagina.nextCursor;
    } while (cursor && vistos.size <= originales.size);
    assert.equal(cursor, null, 'Paginación termina en conjunto estabilizado');
    assert.equal(vistos.size, 6);
    const global = await estadisticas();
    assert.equal(global.total, 6);
    for (const fila of global.byAction)
      assert.equal(
        fila.count,
        [...originales.values()].filter((e) => e.action === fila.action).length,
        'Indicadores del conjunto completo',
      );
    assert.equal(
      (await estadisticas('actorType=service&actorId=backend.priority')).total,
      1,
    );
    assert.equal(
      (await estadisticas('incidentId=' + id + '&action=incident.images_added'))
        .total,
      1,
    );
    const ejemploId = originales.keys().next().value;
    const rutas = [
      '/audit/events',
      '/audit/events/' + ejemploId,
      '/audit/statistics',
    ];
    for (const [rol, cuenta] of Object.entries(cuentas))
      for (const ruta of rutas)
        await entorno.peticion(ruta, {
          token: cuenta.token,
          estado: ['admin', 'auditor'].includes(rol) ? 200 : 403,
        });
    for (const ruta of rutas) await entorno.peticion(ruta, { estado: 401 });
    await entorno.principal.user.update({
      where: { id: admin.id },
      data: { role: 'analyst' },
    });
    for (const ruta of rutas)
      await entorno.peticion(ruta, { token: admin.token, estado: 403 });
    const historico = await entorno.peticion(
      '/audit/events/' +
        [...originales.values()].find(
          (e) => e.actor.type === 'user' && e.actor.id === admin.id,
        ).eventId,
      { token: auditor.token },
    );
    assert.equal(
      historico.actor.role,
      'admin',
      'Cambiar rol actual no reescribe al actor histórico',
    );
    await entorno.principal.user.update({
      where: { id: admin.id },
      data: { role: 'admin' },
    });
    await entorno.principal.user.update({
      where: { id: auditor.id },
      data: { isActive: false },
    });
    for (const ruta of rutas)
      await entorno.peticion(ruta, { token: auditor.token, estado: 401 });
    await entorno.principal.user.update({
      where: { id: auditor.id },
      data: { isActive: true },
    });
    const antesRechazos = await instantanea(id);
    for (const [cuerpo, token, estado] of [
      [{ priority: 'high', cause: reservado }, ciudadano.token, 403],
      [{ priority: 'alta', cause: reservado }, admin.token, 400],
      [{ priority: 'high', cause: reservado }, admin.token, 409],
    ])
      await entorno.peticion(`/incidents/${id}/priority`, {
        metodo: 'PATCH',
        cuerpo,
        token,
        estado,
      });
    process.env.NODE_ENV = 'development';
    process.env.DEV_MODE = 'true';
    try {
      for (const ruta of rutas) await entorno.peticion(ruta, { estado: 401 });
      await entorno.peticion('/incidents', {
        metodo: 'POST',
        estado: 401,
        cuerpo: { title: 'Sin identidad', latitude: 36.72, longitude: -4.42 },
      });
    } finally {
      process.env.NODE_ENV = 'test';
      process.env.DEV_MODE = 'false';
    }
    iguales(
      await instantanea(id),
      antesRechazos,
      'Rechazos/autorización/DEV_MODE no crean cambios ni eventos',
    );
    console.log(
      'Cursor, filtros e indicadores con eventos del productor; ocho roles, permisos vigentes y DEV_MODE con JWT real: correctos.',
    );

    // Error SQL real en la base aislada: rollback de alta y de una validación con historial/versión.
    const paraRollback = (await alta('Prueba rollback integrada')).incidencia;
    const antesRollback = await instantanea(paraRollback.id);
    await entorno.sql(
      'postgres',
      `CREATE FUNCTION rechazar_outbox_integrada() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'OUTBOX_INTEGRADA'; END $$;
      CREATE TRIGGER fallo_outbox_integrada BEFORE INSERT ON audit_outbox FOR EACH ROW EXECUTE FUNCTION rechazar_outbox_integrada();`,
    );
    try {
      await entorno.peticion('/incidents', {
        metodo: 'POST',
        token: ciudadano.token,
        estado: 503,
        cuerpo: { title: 'Alta revertida', latitude: 36.72, longitude: -4.42 },
      });
      await entorno.peticion(`/incidents/${paraRollback.id}/status`, {
        metodo: 'PATCH',
        token: admin.token,
        estado: 503,
        cuerpo: { status: 'validated', cause: reservado },
      });
      const objetosAntes = entorno.objetosS3.size;
      await entorno.peticion(`/incidents/${paraRollback.id}/images`, {
        metodo: 'POST',
        token: ciudadano.token,
        estado: 503,
        cuerpo: formulario(),
      });
      assert.equal(
        entorno.objetosS3.size,
        objetosAntes,
        'Objetos provisionales del doble S3 limpiados tras fallo SQL',
      );
      assert.ok(entorno.borradosS3.length > 0);
      iguales(
        await instantanea(paraRollback.id),
        antesRollback,
        'Rollback de negocio, ubicación, historiales, fotos, versiones y outbox',
      );
    } finally {
      await entorno.sql(
        'postgres',
        'DROP TRIGGER fallo_outbox_integrada ON audit_outbox; DROP FUNCTION rechazar_outbox_integrada();',
      );
    }
    await entorno.peticion(`/incidents/${paraRollback.id}/status`, {
      metodo: 'PATCH',
      token: admin.token,
      cuerpo: { status: 'validated', cause: reservado },
    });
    await recordar(
      paraRollback.id,
      'incident.status_changed',
      actor(admin),
      { status: { before: 'reported', after: 'validated' } },
      reservado,
    );
    await converger();
    console.log(
      'Fallo SQL de outbox: altas/estado/fotos revertidos sin consumir versión; recuperación de operación confirmada correcta.',
    );

    await entorno.pausar('rabbitmq');
    const sinBroker = await alta('Alta sin broker');
    assert.equal(
      (
        await entorno.principal.eventoOutboxAuditoria.findUniqueOrThrow({
          where: { id: sinBroker.evento.eventId },
        })
      ).fechaPublicacion,
      null,
      'Caída de broker conserva pendiente',
    );
    await entorno.hasta(
      async () =>
        /urbanpulse_audit_outbox_pending\{fuente="sql"\} [1-9]/.test(
          await entorno.metricas(),
        ),
      'métricas observan pendientes con broker caído',
      40000,
    );
    assert.equal(
      (await estadisticas()).total,
      originales.size - 1,
      'Broker caído no elimina la consulta de datos ya persistidos',
    );
    await entorno.recuperar('rabbitmq');
    await converger();
    console.log(
      'Broker pausado: escritura HTTP confirmada, pendiente observable y recuperación de extremo a extremo sin recrear procesos.',
    );

    await entorno.pararAudit();
    await entorno.iniciarAudit(false);
    const sinConsumidor = await alta('Alta sin consumidor');
    await entorno.hasta(
      async () =>
        (
          await entorno.principal.eventoOutboxAuditoria.findUniqueOrThrow({
            where: { id: sinConsumidor.evento.eventId },
          })
        ).fechaPublicacion !== null,
      'publicado con consumidor detenido',
    );
    const cola = await entorno.inspeccionar('events');
    cola.forEach(comprobarMensaje);
    assert.ok(
      cola.some((m) => m.properties.messageId === sinConsumidor.evento.eventId),
      'Mensaje conservado en broker sin consumidor',
    );
    assert.equal(
      (await estadisticas()).total,
      originales.size - 1,
      'Consultas disponibles con consumidor desactivado',
    );
    await entorno.pararAudit();
    await entorno.iniciarAudit(true);
    await converger();
    await entorno.pararAudit();
    const sinServicio = await alta('Alta sin servicio audit');
    for (const ruta of rutas) {
      const datos = await entorno.peticion(ruta, {
        token: auditor.token,
        estado: 503,
      });
      assert.equal(datos.code, 'AUDIT_UNAVAILABLE');
    }
    await entorno.hasta(
      async () =>
        (
          await entorno.principal.eventoOutboxAuditoria.findUniqueOrThrow({
            where: { id: sinServicio.evento.eventId },
          })
        ).fechaPublicacion !== null,
      'broker conserva eventos con servicio detenido',
    );
    await entorno.iniciarAudit(true);
    await converger();
    console.log(
      'Consumidor desactivado y servicio detenido, por separado: conservación en broker, 503 al caer consultas y recuperación correctos.',
    );

    await entorno.pausar('audit-db');
    const sinBase = await alta('Alta sin base audit');
    const falloConsulta = await entorno.peticion('/audit/events', {
      token: auditor.token,
      estado: 503,
    });
    assert.equal(falloConsulta.code, 'AUDIT_UNAVAILABLE');
    let fallidos;
    await entorno.hasta(
      async () => {
        fallidos = await entorno.inspeccionar('failed');
        fallidos.forEach(comprobarMensaje);
        return fallidos.some(
          (m) => m.properties.messageId === sinBase.evento.eventId,
        );
      },
      'agotamiento real 1/5/30 y conservación del evento original en failed',
      120000,
    );
    const fallido = fallidos.find(
      (m) => m.properties.messageId === sinBase.evento.eventId,
    );
    assert.equal(
      fallido.properties.headers['x-audit-codigo'],
      'REINTENTOS_AGOTADOS',
    );
    assert.equal(fallido.properties.headers['x-audit-intento'], 3);
    const idFallo = entorno.huella(fallido);
    assert.equal(fallido.properties.headers['x-audit-failure-id'], idFallo);
    await entorno.recuperar('audit-db');
    await entorno.hasta(async () => {
      await entorno.persistencia.comprobarDisponibilidad();
      return true;
    }, 'audit-db recuperada sin recrear servicio');
    // Una consulta que agotó su timeout puede haber confirmado al recuperarse SQL. El reenvío debe conciliar ese caso también.
    const anteriorReenvio =
      await entorno.persistencia.eventoAuditoria.findUnique({
        where: { eventId: sinBase.evento.eventId },
      });
    assert.equal(
      (await entorno.reenviar(idFallo, false)).resultado,
      'INSPECCIONADO',
    );
    assert.equal(
      (await entorno.reenviar(idFallo, true)).resultado,
      'REENVIADO',
    );
    await converger();
    if (anteriorReenvio)
      iguales(
        await entorno.persistencia.eventoAuditoria.findUnique({
          where: { eventId: sinBase.evento.eventId },
        }),
        anteriorReenvio,
        'Reenvío concilia commit anterior incierto sin modificar fila',
      );
    console.log(
      'audit-db pausada: 503, tres reintentos reales, failed con identidad original, inspección y reenvío CLI tras recuperación correctos.',
    );

    const filaAntes =
      await entorno.persistencia.eventoAuditoria.findUniqueOrThrow({
        where: { eventId: ejemploId },
      });
    const totalAntes = (await estadisticas()).total;
    const duplicadosAntes = Number(
      (await entorno.metricas(true)).match(
        /consume_total\{resultado="duplicado"\} (\d+)/,
      )?.[1] ?? 0,
    );
    await entorno.repetir(originales.get(ejemploId));
    await entorno.hasta(
      async () =>
        Number(
          (await entorno.metricas(true)).match(
            /consume_total\{resultado="duplicado"\} (\d+)/,
          )?.[1] ?? 0,
        ) > duplicadosAntes,
      'duplicado realmente procesado por el consumidor',
    );
    iguales(
      await entorno.persistencia.eventoAuditoria.findUniqueOrThrow({
        where: { eventId: ejemploId },
      }),
      filaAntes,
      'Reentrega conserva fila completa y receivedAt',
    );
    assert.equal(
      (await estadisticas()).total,
      totalAntes,
      'Reentrega no incrementa indicadores',
    );
    await converger();
    const textoLogs = entorno.registros.join('\n');
    assert.ok(
      !textoLogs.includes(reservado),
      'Los logs no contienen motivos ni descripción',
    );
    for (const secreto of [
      ...Object.values(entorno.secretos),
      ciudadano.token,
      admin.token,
      auditor.token,
    ])
      assert.ok(!textoLogs.includes(secreto), 'Los logs no contienen tokens');
    for (const original of originales.values()) {
      assert.ok(
        entorno.registros.some(
          (linea) =>
            linea.includes('"etapa":"publicacion"') &&
            linea.includes(original.eventId) &&
            linea.includes(original.correlationId),
        ),
        'Correlación del productor observable',
      );
      assert.ok(
        entorno.registros.some(
          (linea) =>
            linea.includes('"etapa":"consumo"') &&
            linea.includes(original.eventId) &&
            linea.includes(original.correlationId),
        ),
        'Correlación del consumidor observable',
      );
    }
    await entorno.pararAudit();
    for (const nombre of COLAS) {
      const mensajes = await entorno.inspeccionar(nombre);
      mensajes.forEach(comprobarMensaje);
      console.log(
        `Cola ${nombre}: ${mensajes.length} entregas conocidas recuperables al cierre (las copias de transporte no duplican el historial).`,
      );
    }
    console.log(
      `Flujo funcional comprobado: ${originales.size} eventos originales, historial e indicadores sin duplicados. Comprobando cierre de recursos.`,
    );
  } finally {
    await entorno.cerrar();
  }
  console.log(
    'Verificación integrada completada. No mide carga ni acredita AWS/Observe/cloud.',
  );
}

verificar().catch((error) => {
  console.error(
    error instanceof assert.AssertionError
      ? error.message
      : 'Verificación integrada incompleta: ' + (error?.message ?? 'ERROR'),
  );
  process.exitCode = 1;
});
