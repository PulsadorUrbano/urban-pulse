import 'reflect-metadata';
import assert from 'node:assert/strict';
import { spawn, fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { setTimeout as pausa } from 'node:timers/promises';
import { PrismaService } from '../dist/persistencia/prisma.service.js';
import { PersistirEventoService } from '../dist/consumo/services/persistir-evento.service.js';
import { DetectarHuecosService } from '../dist/consumo/services/detectar-huecos.service.js';
import { ConsumidorAuditoriaService } from '../dist/consumo/services/consumidor-auditoria.service.js';
import { TransporteConsumidorService } from '../dist/consumo/services/transporte-consumidor.service.js';
import { validarEvento } from '../dist/consumo/validacion/validar-evento.js';
import { COLA, COLA_REINTENTOS, COLA_FALLIDOS, EXCHANGE, huella, propiedadesTraslado } from '../dist/consumo/configuracion/metadatos.js';
import { reenviarFallido } from '../dist/cli/reenviar-fallido.js';

const servicio = fileURLToPath(new URL('../', import.meta.url));
const identificador = randomUUID().replaceAll('-', '');
const proyecto = `urbanpulse-consumidor-${identificador.slice(0, 10)}`;
const basePruebas = `consumidor_${identificador}`;
const composeBase = ['compose', '--file', join(servicio, 'test/consumo/infra/compose.yml'), '--project-name', proyecto];
const conocidos = new Map();
const hijos = new Set();
const transportes = new Set();
let prisma, urlSql, urlRabbit, inspector;
let repeticiones = 0;

function ejecutar(programa, argumentos, { entrada = '', entorno = process.env, capturar = false } = {}) {
  return new Promise((resolve, reject) => {
    const proceso = spawn(programa, argumentos, { cwd: servicio, env: entorno, windowsHide: true, stdio: ['pipe', capturar ? 'pipe' : 'inherit', 'inherit'] });
    let salida = '';
    if (capturar) proceso.stdout.setEncoding('utf8').on('data', dato => { salida += dato; });
    proceso.once('error', reject);
    proceso.once('close', codigo => codigo === 0 ? resolve(salida) : reject(new Error(`${programa}: código ${codigo}`)));
    proceso.stdin.on('error', () => {}); proceso.stdin.end(entrada);
  });
}
const compose = (args, opciones) => ejecutar('docker', [...composeBase, ...args], opciones);
const sql = entrada => compose(['exec', '-T', 'audit-db', 'psql', '-X', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-U', 'audit_check', '-d', basePruebas], { entrada, capturar: true });
async function puerto(contenedor, interno) { return Number((await compose(['port', contenedor, String(interno)], { capturar: true })).trim().split(':').at(-1)); }
async function actualizarPuertos() {
  urlSql = `postgresql://audit_check:audit_check_password@127.0.0.1:${await puerto('audit-db', 5432)}/${basePruebas}`;
  urlRabbit = `amqp://audit_check:broker_check_password@127.0.0.1:${await puerto('rabbitmq', 5672)}/audit?heartbeat=10`;
}
async function hasta(comprobar, descripcion, limite = 30000) {
  const fin = Date.now() + limite; let ultimo;
  while (Date.now() < fin) {
    try { const resultado = await comprobar(); if (resultado) return resultado; }
    catch (error) { ultimo = error; }
    await pausa(200);
  }
  throw new Error(`Espera agotada: ${descripcion}`, { cause: ultimo });
}
function evento(incidentId = randomUUID(), incidentVersion = 1) {
  return { schemaVersion: 1, eventId: randomUUID(), incidentId, incidentVersion, action: 'incident.priority_changed', actor: { type: 'service', id: 'backend.priority' }, occurredAt: '2026-12-13T10:00:00.123Z', correlationId: randomUUID(), reason: { text: 'Verificación aislada', truncated: false }, changes: { priority: { before: 'low', after: 'high' } } };
}
function mensaje(eventoEntrada, cuerpo = Buffer.from(JSON.stringify(eventoEntrada))) {
  const properties = { deliveryMode: 2, contentType: 'application/json', contentEncoding: 'utf-8', messageId: eventoEntrada.eventId, correlationId: eventoEntrada.correlationId, type: eventoEntrada.action, headers: {} };
  const resultado = { content: cuerpo, properties };
  conocidos.set(huella(resultado), { cuerpo, identidad: [properties.messageId, properties.correlationId, properties.type] });
  return resultado;
}
function comprobarOriginal(entrega) {
  const conocido = conocidos.get(huella(entrega));
  assert.ok(conocido, `Mensaje desconocido: ${entrega.properties.messageId}`);
  assert.deepEqual(entrega.content, conocido.cuerpo);
  assert.deepEqual([entrega.properties.messageId, entrega.properties.correlationId, entrega.properties.type], conocido.identidad);
}
async function transporte() {
  const instancia = new TransporteConsumidorService(urlRabbit); transportes.add(instancia);
  return { instancia, sesion: await instancia.abrir() };
}
async function publicar(original, clave = 'incident.event', propiedades = original.properties) {
  await inspector.instancia.publicar(inspector.sesion, clave, original.content, { ...propiedades, persistent: true, mandatory: true });
}
// Los ajenos permanecen sin ack hasta cerrar el canal, nunca se descartan para encontrar otro.
async function tomar(cola, id, limite = 30000) {
  return hasta(async () => {
    const canal = await inspector.sesion.conexion.createChannel(); canal.on('error', () => {});
    let seleccionado;
    try {
      for (let indice = 0; indice < 100; indice++) {
        const entrega = await canal.get(cola, { noAck: false }); if (!entrega) break;
        comprobarOriginal(entrega);
        if (huella(entrega) === id) { seleccionado = entrega; break; }
      }
      if (seleccionado) return { mensaje: seleccionado, canal, cerrar: async () => { await canal.close().catch(() => {}); } };
    } finally { if (!seleccionado) await canal.close().catch(() => {}); }
    return undefined;
  }, `mensaje ${id} en ${cola}`, limite);
}
async function retirarPrueba(cola, id) { const entrega = await tomar(cola, id); entrega.canal.ack(entrega.mensaje); await entrega.cerrar(); return entrega.mensaje; }
async function fila(id) { return prisma.eventoAuditoria.findUnique({ where: { eventId: id } }); }

async function trabajador(modo = 'normal') {
  const hijo = fork(join(servicio, 'scripts/consumidor-prueba.mjs'), [modo], { cwd: servicio, env: { ...process.env, AUDIT_VERIFICACION_AISLADA: proyecto, AUDIT_DATABASE_URL: urlSql, AUDIT_RABBITMQ_URL: urlRabbit }, windowsHide: true, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  hijos.add(hijo);
  const mensajes = [];
  hijo.on('message', dato => mensajes.push(dato));
  hijo.once('exit', () => hijos.delete(hijo));
  await hasta(() => { if (hijo.exitCode !== null) throw new Error('Trabajador terminó antes de arrancar'); return mensajes.some(dato => dato.tipo === 'listo'); }, 'arranque de proceso');
  return { hijo, mensajes };
}
async function cerrarTrabajador(trabajadorEntrada, forzar = false) {
  const hijo = trabajadorEntrada.hijo;
  const cerrado = new Promise(resolve => hijo.once('exit', resolve));
  if (forzar) hijo.kill('SIGKILL'); else hijo.send('cerrar');
  const resultado = await Promise.race([cerrado.then(() => true), pausa(7000).then(() => false)]);
  if (!resultado) { hijo.kill('SIGKILL'); await cerrado; throw new Error('El proceso no cerró ordenadamente'); }
}
function consumidor(persistencia, t) { return new ConsumidorAuditoriaService(persistencia, t, false); }

async function verificar() {
  await ejecutar('docker', ['info', '--format', '{{.ServerVersion}}'], { capturar: true });
  console.log(`Proyecto aislado ${proyecto}; base ${basePruebas}. Volúmenes conservados.`);
  try {
    await compose(['config', '--quiet']);
    await compose(['up', '-d', '--wait', '--wait-timeout', '240']);
    await compose(['exec', '-T', 'audit-db', 'psql', '-U', 'audit_check', '-d', 'audit_check', '-v', 'ON_ERROR_STOP=1', '-c', `CREATE DATABASE "${basePruebas}";`]);
    await actualizarPuertos();
    const migrar = () => ejecutar(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy', '--config', 'prisma7.config.ts'], { entorno: { ...process.env, AUDIT_DATABASE_URL: urlSql } });
    await migrar();
    prisma = new PrismaService(urlSql);
    const persistencia = new PersistirEventoService(prisma); const huecos = new DetectarHuecosService(prisma);
    inspector = await transporte();
    const previo = evento(); const previoMensaje = mensaje(previo);
    assert.equal(await persistencia.procesar(validarEvento(previoMensaje.content, previoMensaje.properties)), 'INSERTADO');
    const fechaPrevia = (await fila(previo.eventId)).receivedAt;
    await migrar(); assert.deepEqual((await fila(previo.eventId)).receivedAt, fechaPrevia);
    await sql(`DO $verificar$ BEGIN
      BEGIN UPDATE audit_events SET schema_version=1; RAISE EXCEPTION 'UPDATE permitido'; EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
      BEGIN DELETE FROM audit_events; RAISE EXCEPTION 'DELETE permitido'; EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
      BEGIN TRUNCATE audit_events; RAISE EXCEPTION 'TRUNCATE permitido'; EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
      IF EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='audit_events'::regclass AND contype='f') THEN RAISE EXCEPTION 'Relación externa inesperada'; END IF;
    END $verificar$;`);
    console.log('Migración/reaplicación con fila previa y protección de solo adición: correctas.');

    // Restricciones concurrentes reales y comparación por todos los campos.
    const concurrente = evento(); const concurrenteMensaje = mensaje(concurrente); const validado = validarEvento(concurrenteMensaje.content, concurrenteMensaje.properties);
    const resultados = await Promise.all(Array.from({ length: 8 }, () => new PersistirEventoService(prisma).procesar(validado)));
    assert.equal(resultados.filter(valor => valor === 'INSERTADO').length, 1); assert.equal(resultados.filter(valor => valor === 'DUPLICADO').length, 7);
    const originalConcurrente = await fila(concurrente.eventId);
    const reordenado = mensaje(concurrente, Buffer.from(JSON.stringify({ ...Object.fromEntries(Object.entries(concurrente).reverse()), changes: { priority: { after: 'high', before: 'low' } } })));
    assert.equal(await persistencia.procesar(validarEvento(reordenado.content, reordenado.properties)), 'DUPLICADO');
    assert.deepEqual(await fila(concurrente.eventId), originalConcurrente);
    const conflicto = { ...concurrente, reason: { text: 'Contenido diferente', truncated: false } }; const conflictoMensaje = mensaje(conflicto);
    assert.equal(await persistencia.procesar(validarEvento(conflictoMensaje.content, conflictoMensaje.properties)), 'CONFLICTO_EVENTO');
    const alternativo = { ...concurrente, eventId: randomUUID() }; const alternativoMensaje = mensaje(alternativo);
    assert.equal(await persistencia.procesar(validarEvento(alternativoMensaje.content, alternativoMensaje.properties)), 'CONFLICTO_VERSION');
    const idDesorden = randomUUID();
    for (const version of [3, 1, 2]) {
      const e = evento(idDesorden, version), m = mensaje(e); await persistencia.procesar(validarEvento(m.content, m.properties));
      assert.deepEqual(await huecos.detectar(idDesorden), version === 3 ? [{ desde: 1, hasta: 2 }] : version === 1 ? [{ desde: 2, hasta: 2 }] : []);
    }
    console.log('Ocho inserciones concurrentes, igualdad semántica, conflictos y huecos 3/1/2: correctos.');

    // Dos procesos de producción consumiendo simultáneamente.
    const primero = await trabajador(), segundo = await trabajador();
    const lote = Array.from({ length: 8 }, () => evento());
    for (const e of lote) { const m = mensaje(e); await publicar(m); await publicar(m); }
    await publicar(conflictoMensaje); await publicar(alternativoMensaje);
    const invalido = mensaje(evento(), Buffer.from([0xff, 0x00])); await publicar(invalido);
    await hasta(async () => (await prisma.eventoAuditoria.count({ where: { eventId: { in: lote.map(e => e.eventId) } } })) === lote.length, 'lote con dos consumidores');
    for (const m of [conflictoMensaje, alternativoMensaje, invalido]) await retirarPrueba(COLA_FALLIDOS, huella(m));
    await hasta(async () => (await inspector.sesion.principal.checkQueue(COLA)).messageCount === 0, 'drenaje del lote');
    await cerrarTrabajador(primero); await cerrarTrabajador(segundo);
    // Cancelar puede devolver una entrega que aún no tenía ack; consumir otra vez si ocurre.
    if ((await inspector.sesion.principal.checkQueue(COLA)).messageCount > 0) {
      const drenaje = await trabajador();
      await hasta(async () => (await inspector.sesion.principal.checkQueue(COLA)).messageCount === 0, 'reentregas conocidas al cerrar');
      await cerrarTrabajador(drenaje);
    }
    for (const e of lote) assert.equal(await prisma.eventoAuditoria.count({ where: { eventId: e.eventId } }), 1);
    console.log('Dos procesos consumidores, entregas repetidas, inválidos y conflictos en failed: correctos.');

    // Proceso detenido con mensaje pendiente y caída tras commit real antes de ack.
    const antesArranque = evento(), antesMensaje = mensaje(antesArranque); await publicar(antesMensaje);
    const caida = await trabajador('commit-sin-ack');
    await hasta(() => caida.mensajes.some(dato => dato.tipo === 'commit' && dato.eventId === antesArranque.eventId), 'commit antes de ack');
    const guardado = await fila(antesArranque.eventId); assert.ok(guardado);
    await cerrarTrabajador(caida, true);
    const recuperado = await trabajador();
    await hasta(async () => (await inspector.sesion.principal.checkQueue(COLA)).messageCount === 0, 'consumo tras caída');
    await cerrarTrabajador(recuperado); assert.deepEqual(await fila(antesArranque.eventId), guardado);
    repeticiones++;
    console.log('Pendiente con servicio detenido y SIGKILL tras commit real/antes de ack: recuperación sin modificar fila.');

    // Sesión manual real para inyectar fallo SQL/confirmación sin alterar src/.
    const dbCaida = evento(), dbMensaje = mensaje(dbCaida); await publicar(dbMensaje);
    await compose(['stop', 'audit-db']);
    const manual = await transporte();
    let entrega = await tomar(COLA, huella(dbMensaje));
    await consumidor(persistencia, manual.instancia).procesarEntrega(manual.sesion, entrega.canal, entrega.mensaje, false); await entrega.cerrar();
    let retry = await tomar(COLA_REINTENTOS, huella(dbMensaje));
    assert.equal(retry.mensaje.properties.headers['x-audit-intento'], 1);
    assert.ok(Date.parse(retry.mensaje.properties.headers['x-audit-no-antes']) > Date.now() - 1500);
    await retry.cerrar(); // Recuperación por cierre sin ack conserva fecha/contador.
    await compose(['up', '-d', '--wait', 'audit-db']); await actualizarPuertos();
    await prisma.beforeApplicationShutdown(); prisma = new PrismaService(urlSql);
    const persistenciaRecuperada = new PersistirEventoService(prisma);
    retry = await tomar(COLA_REINTENTOS, huella(dbMensaje));
    const inicioEspera = Date.now(); const noAntes = Date.parse(retry.mensaje.properties.headers['x-audit-no-antes']);
    await consumidor(persistenciaRecuperada, manual.instancia).procesarEntrega(manual.sesion, retry.canal, retry.mensaje, true); await retry.cerrar();
    assert.ok(Date.now() >= Math.max(noAntes, inicioEspera)); assert.ok(await fila(dbCaida.eventId));
    console.log('audit-db detenida y recuperada: retry persistido y posterior commit correctos.');

    // Agotamiento real durante caída de base, con esperas 1/5/30 intactas.
    const agotado = evento(), agotadoMensaje = mensaje(agotado); await publicar(agotadoMensaje);
    await compose(['stop', 'audit-db']);
    entrega = await tomar(COLA, huella(agotadoMensaje));
    await consumidor(persistenciaRecuperada, manual.instancia).procesarEntrega(manual.sesion, entrega.canal, entrega.mensaje, false); await entrega.cerrar();
    for (let intento = 1; intento <= 3; intento++) {
      retry = await tomar(COLA_REINTENTOS, huella(agotadoMensaje)); assert.equal(retry.mensaje.properties.headers['x-audit-intento'], intento);
      const fecha = Date.parse(retry.mensaje.properties.headers['x-audit-no-antes']);
      await consumidor(persistenciaRecuperada, manual.instancia).procesarEntrega(manual.sesion, retry.canal, retry.mensaje, true); await retry.cerrar(); assert.ok(Date.now() >= fecha);
    }
    const fallido = await tomar(COLA_FALLIDOS, huella(agotadoMensaje));
    assert.equal(fallido.mensaje.properties.headers['x-audit-codigo'], 'REINTENTOS_AGOTADOS'); await fallido.cerrar();
    await compose(['up', '-d', '--wait', 'audit-db']); await actualizarPuertos();
    await prisma.beforeApplicationShutdown(); prisma = new PrismaService(urlSql);
    assert.equal((await reenviarFallido(new TransporteConsumidorService(urlRabbit), huella(agotadoMensaje), false)).resultado, 'INSPECCIONADO');
    assert.equal((await reenviarFallido(new TransporteConsumidorService(urlRabbit), huella(agotadoMensaje), true)).resultado, 'REENVIADO');
    const receptor = await trabajador(); await hasta(() => fila(agotado.eventId), 'reenvío tras recuperar SQL'); await cerrarTrabajador(receptor);
    console.log('Tres reintentos reales con esperas 1/5/30, agotamiento, inspección y reenvío: correctos.');

    // Fallo de ruta real antes de retirar original; confirmar oculta es simulación explícita.
    const fallosRuta = async (clave, colaDestino, sqlFalla) => {
      const e = evento(), m = mensaje(e, sqlFalla ? undefined : Buffer.from('{invalido')); await publicar(m);
      const t = await transporte(); const original = await tomar(COLA, huella(m));
      await inspector.sesion.principal.unbindQueue(colaDestino, EXCHANGE, clave);
      const p = sqlFalla ? { procesar: async () => { throw new Error('SQL simulado para aislar transporte'); } } : new PersistirEventoService(prisma);
      await assert.rejects(consumidor(p, t.instancia).procesarEntrega(t.sesion, original.canal, original.mensaje, false));
      await original.cerrar(); t.instancia.cerrar();
      const sigue = await tomar(COLA, huella(m)); await sigue.cerrar();
      await inspector.sesion.principal.bindQueue(colaDestino, EXCHANGE, clave);
      const nuevo = await transporte(); const reentrega = await tomar(COLA, huella(m));
      await consumidor(p, nuevo.instancia).procesarEntrega(nuevo.sesion, reentrega.canal, reentrega.mensaje, false); await reentrega.cerrar();
      await retirarPrueba(colaDestino, huella(m)); nuevo.instancia.cerrar();
    };
    await fallosRuta('incident.retry', COLA_REINTENTOS, true);
    await fallosRuta('incident.failed', COLA_FALLIDOS, false);
    console.log('Return real al faltar rutas retry/failed: original recuperable y traslado tras reparar binding.');

    const incierto = evento(), inciertoMensaje = mensaje(incierto, Buffer.from('no-json')); await publicar(inciertoMensaje);
    const tIncierto = await transporte(); const entregaIncierta = await tomar(COLA, huella(inciertoMensaje));
    const publicarReal = tIncierto.instancia.publicar.bind(tIncierto.instancia);
    tIncierto.instancia.publicar = async (...argumentos) => { await publicarReal(...argumentos); throw new Error('Confirmación real ocultada al consumidor'); };
    await assert.rejects(consumidor(new PersistirEventoService(prisma), tIncierto.instancia).procesarEntrega(tIncierto.sesion, entregaIncierta.canal, entregaIncierta.mensaje, false));
    await entregaIncierta.cerrar(); tIncierto.instancia.cerrar();
    const destinoConfirmado = await retirarPrueba(COLA_FALLIDOS, huella(inciertoMensaje)); comprobarOriginal(destinoConfirmado);
    const originalIncierto = await tomar(COLA, huella(inciertoMensaje)); originalIncierto.canal.ack(originalIncierto.mensaje); await originalIncierto.cerrar(); repeticiones++;
    console.log('Confirmación real de traslado ocultada: destino conservado y original todavía recuperable. No es partición de red.');

    // CLI sin destino y segundo ciclo manual, sobre una copia de failed conocida.
    const cliEvento = evento(), cliMensaje = mensaje(cliEvento); const cliId = huella(cliMensaje);
    await publicar(cliMensaje, 'incident.failed', propiedadesTraslado(cliMensaje, { intento: 3, reenvios: 0, noAntes: 0 }, 'REINTENTOS_AGOTADOS'));
    const cliTransporte = new TransporteConsumidorService(urlRabbit);
    const abrirCli = cliTransporte.abrir.bind(cliTransporte);
    cliTransporte.abrir = async () => { const s = await abrirCli(); await s.principal.unbindQueue(COLA, EXCHANGE, 'incident.event'); return s; };
    await assert.rejects(reenviarFallido(cliTransporte, cliId, true));
    const conservaCli = await tomar(COLA_FALLIDOS, cliId); await conservaCli.cerrar();
    await inspector.sesion.principal.bindQueue(COLA, EXCHANGE, 'incident.event');
    assert.equal((await reenviarFallido(new TransporteConsumidorService(urlRabbit), cliId, true)).resultado, 'REENVIADO');
    const reenviado = await tomar(COLA, cliId); assert.equal(reenviado.mensaje.properties.headers['x-audit-reenvios'], 1);
    await publicar(reenviado.mensaje, 'incident.failed', propiedadesTraslado(reenviado.mensaje, { intento: 3, reenvios: 1, noAntes: 0 }, 'REINTENTOS_AGOTADOS')); reenviado.canal.ack(reenviado.mensaje); await reenviado.cerrar();
    await assert.rejects(reenviarFallido(new TransporteConsumidorService(urlRabbit), cliId, true), /REENVIO_AGOTADO/);
    await retirarPrueba(COLA_FALLIDOS, cliId);
    console.log('Reenvío sin destino conserva failed; reenvío posterior válido y segundo ciclo rechazado.');

    // Corte real del socket tras enviar, sin afirmar si el broker alcanzó a conservar copia.
    const corteMensaje = mensaje(evento(), Buffer.from('json inválido')); await publicar(corteMensaje);
    const corte = await transporte(); const corteEntrega = await tomar(COLA, huella(corteMensaje));
    const enviarAntesCorte = corte.sesion.publicacion.publish.bind(corte.sesion.publicacion);
    corte.sesion.publicacion.publish = (...argumentos) => {
      const resultado = enviarAntesCorte(...argumentos);
      queueMicrotask(() => corte.instancia.invalidar(corte.sesion));
      return resultado;
    };
    await assert.rejects(consumidor(new PersistirEventoService(prisma), corte.instancia).procesarEntrega(corte.sesion, corteEntrega.canal, corteEntrega.mensaje, false));
    await corteEntrega.cerrar();
    const trasCorte = await tomar(COLA, huella(corteMensaje)); comprobarOriginal(trasCorte.mensaje); trasCorte.canal.ack(trasCorte.mensaje); await trasCorte.cerrar();
    console.log('Socket real cortado durante traslado: original recuperable, posible copia en failed admitida.');

    const ackMensaje = mensaje(evento(), Buffer.from('inválido para probar ack perdido')); await publicar(ackMensaje);
    const ackTraslado = await transporte(); const ackEntrega = await tomar(COLA, huella(ackMensaje));
    const canalSinAck = new Proxy(ackEntrega.canal, { get(objeto, clave) { if (clave === 'ack') return () => { throw new Error('Ack de origen interrumpido después del traslado'); }; const valor = Reflect.get(objeto, clave); return typeof valor === 'function' ? valor.bind(objeto) : valor; } });
    await assert.rejects(consumidor(new PersistirEventoService(prisma), ackTraslado.instancia).procesarEntrega(ackTraslado.sesion, canalSinAck, ackEntrega.mensaje, false));
    await ackEntrega.cerrar(); await retirarPrueba(COLA_FALLIDOS, huella(ackMensaje));
    const ackOriginal = await tomar(COLA, huella(ackMensaje));
    await consumidor(new PersistirEventoService(prisma), ackTraslado.instancia).procesarEntrega(ackTraslado.sesion, ackOriginal.canal, ackOriginal.mensaje, false); await ackOriginal.cerrar();
    await retirarPrueba(COLA_FALLIDOS, huella(ackMensaje)); repeticiones++;
    console.log('Fallo controlado entre traslado confirmado y ack: reentrega idéntica y segunda copia verificadas.');

    const cliInciertoMensaje = mensaje(evento()); const cliInciertoId = huella(cliInciertoMensaje);
    await publicar(cliInciertoMensaje, 'incident.failed', propiedadesTraslado(cliInciertoMensaje, { intento: 3, reenvios: 0, noAntes: 0 }, 'REINTENTOS_AGOTADOS'));
    const cliIncierto = new TransporteConsumidorService(urlRabbit); const publicarCliReal = cliIncierto.publicar.bind(cliIncierto);
    cliIncierto.publicar = async (...argumentos) => { await publicarCliReal(...argumentos); throw new Error('Confirmación de reenvío ocultada'); };
    await assert.rejects(reenviarFallido(cliIncierto, cliInciertoId, true));
    await retirarPrueba(COLA_FALLIDOS, cliInciertoId); const cliCopia = await retirarPrueba(COLA, cliInciertoId);
    assert.equal(cliCopia.properties.headers['x-audit-reenvios'], 1); repeticiones++;
    console.log('Confirmación real de reenvío ocultada: failed original y nueva entrega conservados.');

    // La CLI no confirma ajenos ni recorre un lote sin límite.
    const ajenos = Array.from({ length: 101 }, () => mensaje(evento()));
    for (const m of ajenos) await publicar(m, 'incident.failed', propiedadesTraslado(m, { intento: 3, reenvios: 0, noAntes: 0 }, 'REINTENTOS_AGOTADOS'));
    const antesLote = (await inspector.sesion.principal.checkQueue(COLA_FALLIDOS)).messageCount;
    const noEncontrado = await reenviarFallido(new TransporteConsumidorService(urlRabbit), huella(ajenos.at(-1)), true);
    assert.equal(noEncontrado.resultado, 'NO_ENCONTRADO_EN_LOTE');
    await hasta(async () => (await inspector.sesion.principal.checkQueue(COLA_FALLIDOS)).messageCount === antesLote, 'devolución de ajenos del lote');
    // Retirar solo estas fixtures ya comprobadas, sin purgar la cola ni ocultar desconocidos.
    for (const m of ajenos) await retirarPrueba(COLA_FALLIDOS, huella(m));
    console.log('CLI sobre lote de más de 100: límite y conservación de mensajes ajenos correctos.');

    // Reinicio con mensajes confirmados en cada cola. Solo se cierran recursos de prueba.
    const persistentes = [mensaje(evento()), mensaje(evento()), mensaje(evento())];
    await publicar(persistentes[0]);
    const propiedadesPersistidas = propiedadesTraslado(persistentes[1], { intento: 2, reenvios: 0, noAntes: Date.now() + 5000 }, 'TRANSITORIO');
    await publicar(persistentes[1], 'incident.retry', propiedadesPersistidas);
    await publicar(persistentes[2], 'incident.failed', propiedadesTraslado(persistentes[2], { intento: 3, reenvios: 0, noAntes: 0 }, 'REINTENTOS_AGOTADOS'));
    for (const t of transportes) t.cerrar();
    await compose(['restart', 'rabbitmq']); await compose(['up', '-d', '--wait', 'rabbitmq']); await actualizarPuertos(); inspector = await hasta(() => transporte(), 'RabbitMQ local tras reinicio', 45000);
    const colas = [COLA, COLA_REINTENTOS, COLA_FALLIDOS];
    for (let indice = 0; indice < 3; indice++) {
      const entregaPersistida = await retirarPrueba(colas[indice], huella(persistentes[indice]));
      if (indice === 1) { assert.equal(entregaPersistida.properties.headers['x-audit-intento'], 2); assert.equal(entregaPersistida.properties.headers['x-audit-no-antes'], propiedadesPersistidas.headers['x-audit-no-antes']); }
    }
    assert.deepEqual((await fila(previo.eventId)).receivedAt, fechaPrevia);
    console.log('Reinicio RabbitMQ: cuerpos/identidades de principal, retry y failed persistidos.');
    console.log(`Verificación completada. ${repeticiones} casos de reentrega/traslado incierto comprobados; no se garantiza exactamente una vez.`);
  } finally {
    for (const hijo of hijos) hijo.kill('SIGKILL');
    for (const t of transportes) t.cerrar();
    if (prisma) await prisma.beforeApplicationShutdown().catch(() => {});
    await compose(['down', '--remove-orphans']);
    console.log(`Retirados contenedores/red de ${proyecto}; volúmenes conservados.`);
  }
}
await verificar();
