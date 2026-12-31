// Comprueba la migración y el registro compilado con un PostgreSQL temporal en Docker.
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as esperar } from 'node:timers/promises';
import { promisify } from 'node:util';
import { ProcesadorEventosService } from '../dist/consumo/procesador-eventos.service.js';
import { EnviosService } from '../dist/envios/envios.service.js';
import { RegistroEventosService } from '../dist/consumo/registro-eventos.service.js';
import { PrismaService } from '../dist/persistencia/prisma.service.js';

const ejecutar = promisify(execFile);
const docker = async (...argumentos) => (await ejecutar('docker', argumentos)).stdout.trim();
const contenedor = `notificaciones-registro-${randomUUID().slice(0, 8)}`;

const evento = () => ({ eventId: randomUUID(), incidentId: randomUUID() });
const aviso = (channel = 'correo', userId = randomUUID()) => ({ type: 'resuelta', userId, channel });

let prisma;
try {
  await docker(
    ...['run', '--detach', '--rm', '--name', contenedor, '--publish', '127.0.0.1::5432'],
    ...['--env', 'POSTGRES_PASSWORD=prueba', 'postgres:16-alpine'],
  );
  const puerto = (await docker('port', contenedor, '5432')).split(':').pop();
  const url = `postgresql://postgres:prueba@127.0.0.1:${puerto}/postgres`;
  prisma = new PrismaService(url);
  const limite = Date.now() + 60_000;
  while (!(await prisma.comprobarDisponibilidad().then(() => true, () => false))) {
    if (Date.now() > limite) throw new Error('PostgreSQL no está disponible.');
    await esperar(200);
  }

  // La segunda ejecución comprueba que repetir la migración no cambia nada.
  for (let i = 0; i < 2; i++) {
    await ejecutar('pnpm', ['migrate:deploy'], {
      env: { ...process.env, NOTIFICATIONS_DATABASE_URL: url },
    });
  }
  console.log('Correcto: aplica la migración y se puede repetir');

  const registro = new RegistroEventosService(prisma);
  const contar = async ({ eventId }) => [
    await prisma.eventoProcesado.count({ where: { eventId } }),
    await prisma.aviso.count({ where: { eventId } }),
  ];

  const normal = evento();
  const userId = randomUUID();
  const avisos = [aviso('correo', userId), aviso('push', userId)];
  assert.equal(await registro.estaRegistrado(normal.eventId), false);
  assert.equal(await registro.registrar(normal, avisos), true);
  assert.equal(await registro.estaRegistrado(normal.eventId), true);
  const guardados = await prisma.aviso.findMany({ where: { eventId: normal.eventId } });
  assert.ok(guardados.every(({ status }) => status === 'pendiente'));
  assert.deepEqual(await contar(normal), [1, 2]);
  console.log('Correcto: guarda el evento y un aviso pendiente por canal');

  assert.equal(await registro.registrar(normal, avisos), false);
  assert.deepEqual(await contar(normal), [1, 2]);
  console.log('Correcto: una entrega repetida no crea avisos');

  const backend = {
    consultarDestinatarios: async () => ({ title: 'Prueba', recipients: [{ userId, pushTokens: [] }] }),
  };
  const procesador = new ProcesadorEventosService(registro, backend, ['correo', 'push']);
  await procesador.procesar({ ...normal, action: 'incident.created' });
  assert.deepEqual(await contar(normal), [1, 2]);
  const nuevo = evento();
  await procesador.procesar({ ...nuevo, action: 'incident.created' });
  assert.deepEqual(await contar(nuevo), [1, 1]);
  console.log('Correcto: el procesador ignora un evento repetido y guarda los avisos de uno nuevo');

  for (let i = 0; i < 20; i++) {
    const simultaneo = evento();
    const resultados = await Promise.all([
      registro.registrar(simultaneo, [aviso()]),
      registro.registrar(simultaneo, [aviso()]),
    ]);
    assert.deepEqual(resultados.sort(), [false, true]);
    assert.deepEqual(await contar(simultaneo), [1, 1]);
  }
  console.log('Correcto: de dos entregas simultáneas solo se guarda una');

  const fallido = evento();
  const repetido = aviso();
  await assert.rejects(registro.registrar(fallido, [repetido, repetido]), { code: 'P2002' });
  assert.deepEqual(await contar(fallido), [0, 0]);
  assert.equal(await registro.registrar(fallido, [repetido]), true);
  console.log('Correcto: un fallo a mitad no guarda nada y se puede reintentar');

  const sinAvisos = evento();
  assert.equal(await registro.registrar(sinAvisos, []), true);
  assert.deepEqual(await contar(sinAvisos), [1, 0]);
  console.log('Correcto: registra un evento que no genera avisos');

  // Dos instancias y un envío que dura más que la reserva, aquí de 600 ms.
  const compartido = evento();
  await registro.registrar(compartido, [aviso('push', userId)]);
  await prisma.aviso.updateMany({
    where: { eventId: { not: compartido.eventId } },
    data: { status: 'fallido' },
  });
  const peticiones = [];
  const moviles = Array.from({ length: 7 }, (_, i) => `token-${i}`);
  const servicios = {
    backend: {
      consultarDestinatarios: async () => ({
        title: 'Prueba',
        recipients: [{ userId, email: 'x', pushTokens: moviles }],
      }),
    },
    push: {
      enviar: async (token) => {
        peticiones.push(token);
        await esperar(300);
        return randomUUID();
      },
    },
  };
  const [primera, segunda] = [0, 1].map(
    () => new EnviosService(prisma, servicios.backend, {}, servicios.push, 600),
  );
  let terminado = false;
  const envio = primera.enviarPendientes('push').finally(() => (terminado = true));
  while (!terminado) {
    await esperar(50);
    await segunda.enviarPendientes('push');
  }
  await envio;
  assert.deepEqual(peticiones, moviles);
  const { status, attempts } = await prisma.aviso.findFirst({ where: { eventId: compartido.eventId } });
  assert.deepEqual([status, attempts], ['enviado', 1]);
  console.log('Correcto: dos instancias no envían a la vez el mismo aviso, aunque tarde más que la reserva');
  console.log('Verificación completada.');
} finally {
  await prisma?.$disconnect();
  await docker('stop', '--time', '1', contenedor).catch(() => undefined);
}
