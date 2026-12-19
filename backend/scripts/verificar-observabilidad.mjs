import 'reflect-metadata';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { setTimeout as pausa } from 'node:timers/promises';
import { request } from 'node:http';
import { Module, Controller, Get, UnauthorizedException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { ObservabilidadModule } from '../dist/observabilidad/observabilidad.module.js';
import { ObservabilidadService } from '../dist/observabilidad/observabilidad.service.js';
import { connect } from 'amqplib';

const backend = fileURLToPath(new URL('../', import.meta.url));
const audit = fileURLToPath(new URL('../../audit-service/', import.meta.url));
const proyecto =
  'urbanpulse-observabilidad-' + randomUUID().replaceAll('-', '').slice(0, 12);
const base = 'observabilidad_' + randomUUID().replaceAll('-', '');
const token = randomBytes(32).toString('base64url');
const aplicaciones = [],
  procesos = new Set();
let temporal,
  composeBase,
  prisma,
  conexion,
  creado = false,
  arrancado = false,
  pausados = false,
  cancelado = false;
const registros = [];
const logger = {
  log: (dato) => registros.push(String(dato)),
  error: () => undefined,
  warn: () => undefined,
};

function ejecutar(
  programa,
  argumentos,
  capturar = false,
  limpieza = false,
  carpeta = backend,
) {
  return new Promise((resolver, rechazar) => {
    if (cancelado && !limpieza) {
      rechazar(new Error('CANCELADO'));
      return;
    }
    const hijo = spawn(programa, argumentos, {
      cwd: carpeta,
      windowsHide: true,
      stdio: ['ignore', capturar ? 'pipe' : 'inherit', 'inherit'],
    });
    procesos.add(hijo);
    let salida = '';
    if (capturar)
      hijo.stdout.setEncoding('utf8').on('data', (dato) => {
        salida += dato;
      });
    hijo.once('error', rechazar);
    hijo.once('close', (codigo) => {
      procesos.delete(hijo);
      codigo === 0
        ? resolver(salida)
        : rechazar(new Error('COMANDO_INCOMPLETO'));
    });
  });
}
const compose = (args, capturar = false, limpieza = false) =>
  ejecutar('docker', [...composeBase, ...args], capturar, limpieza);
const interrumpir = () => {
  cancelado = true;
  for (const hijo of procesos) hijo.kill();
};
process.on('SIGINT', interrumpir);
process.on('SIGTERM', interrumpir);
async function hasta(comprobar, descripcion, ms = 35000) {
  const fin = performance.now() + ms;
  while (performance.now() < fin) {
    if (cancelado) throw new Error('CANCELADO');
    try {
      const valor = await comprobar();
      if (valor) return valor;
    } catch {}
    await pausa(250);
  }
  throw new Error('PLAZO_AGOTADO: ' + descripcion);
}
async function puerto(servicio, interno) {
  const salida = await compose(['port', servicio, String(interno)], true);
  const valor = salida.trim().match(/^127\.0\.0\.1:(\d+)$/)?.[1];
  assert.ok(valor, 'Puerto aislado no reconocido');
  return Number(valor);
}
const credencial = { authorization: 'Bearer ' + token };
async function metricas(url) {
  const respuesta = await fetch(url + '/internal/metrics', {
    headers: credencial,
    signal: AbortSignal.timeout(3000),
  });
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get('cache-control'), 'no-store');
  assert.match(respuesta.headers.get('content-type'), /text\/plain/);
  const cuerpo = await respuesta.text();
  assert.ok(!cuerpo.includes(token));
  return cuerpo;
}
function peticionDuplicada(url) {
  return new Promise((resolver, rechazar) => {
    const destino = new URL(url + '/internal/metrics');
    const req = request(
      destino,
      {
        headers: [
          'Host',
          destino.host,
          'Authorization',
          'Bearer ' + token,
          'authorization',
          'Bearer ' + token,
        ],
      },
      (res) => {
        res.resume();
        res.on('end', () => resolver(res.statusCode));
      },
    );
    req.setTimeout(3000, () => req.destroy(new Error('TIMEOUT')));
    req.on('error', rechazar);
    req.end();
  });
}
async function iniciar(Modulo, fabrica = NestFactory) {
  const app = await fabrica.create(Modulo, { logger, abortOnError: false });
  aplicaciones.push(app);
  await app.listen(0, '0.0.0.0');
  return { app, url: 'http://127.0.0.1:' + app.getHttpServer().address().port };
}
function raiz(modulo, ruta, Excepcion = UnauthorizedException) {
  // Rutas controladas: acreditan middleware/estados, no consultas ni permisos de negocio de #281.
  class Controlado {
    listado() {
      throw new Excepcion();
    }
  }
  Controller(ruta)(Controlado);
  Get('events')(
    Controlado.prototype,
    'listado',
    Object.getOwnPropertyDescriptor(Controlado.prototype, 'listado'),
  );
  class Raiz {}
  Module({ imports: [modulo], controllers: [Controlado] })(Raiz);
  return Raiz;
}

async function verificar() {
  try {
    await ejecutar(
      process.execPath,
      [
        join(audit, 'node_modules/prisma/build/index.js'),
        'generate',
        '--config',
        join(audit, 'prisma7.config.ts'),
      ],
      false,
      false,
      audit,
    );
    await ejecutar(
      process.execPath,
      [join(audit, 'node_modules/@nestjs/cli/bin/nest.js'), 'build'],
      false,
      false,
      audit,
    );
    temporal = await mkdtemp(join(tmpdir(), 'urbanpulse-observabilidad-'));
    const archivoCompose = join(temporal, 'compose.json');
    composeBase = [
      'compose',
      '--file',
      archivoCompose,
      '--project-name',
      proyecto,
    ];
    const configuracion = {
      services: {
        postgres: {
          image: 'postgres:16-alpine',
          environment: {
            POSTGRES_USER: 'obs_check',
            POSTGRES_PASSWORD: 'obs_check_password',
            POSTGRES_DB: base,
          },
          ports: ['127.0.0.1::5432'],
          volumes: ['sql:/var/lib/postgresql/data'],
          healthcheck: {
            test: [
              'CMD-SHELL',
              `pg_isready -h 127.0.0.1 -U obs_check -d ${base}`,
            ],
            interval: '2s',
            timeout: '2s',
            retries: 45,
          },
        },
        rabbitmq: {
          image: 'rabbitmq:4-management-alpine',
          hostname: 'obs-check',
          environment: {
            RABBITMQ_DEFAULT_USER: 'obs_check',
            RABBITMQ_DEFAULT_PASS: 'obs_check_password',
            RABBITMQ_DEFAULT_VHOST: 'audit',
          },
          ports: ['127.0.0.1::5672'],
          volumes: ['broker:/var/lib/rabbitmq'],
          healthcheck: {
            test: ['CMD', 'rabbitmq-diagnostics', '-q', 'ping'],
            interval: '3s',
            timeout: '3s',
            retries: 45,
          },
        },
        prometheus: {
          image: 'prom/prometheus:v3.5.0',
          ports: ['127.0.0.1::9090'],
          extra_hosts: ['host.docker.internal:host-gateway'],
          volumes: [
            {
              type: 'bind',
              source: join(temporal, 'prometheus.json'),
              target: '/etc/prometheus/prometheus.yml',
              read_only: true,
            },
            {
              type: 'bind',
              source: join(temporal, 'token'),
              target: '/etc/prometheus/audit-token',
              read_only: true,
            },
            'metricas:/prometheus',
          ],
        },
      },
      volumes: { sql: {}, broker: {}, metricas: {} },
    };
    await writeFile(archivoCompose, JSON.stringify(configuracion));
    await compose(['config', '--quiet']);
    console.log(
      `Proyecto aislado ${proyecto}; base nueva ${base}. No usa .env ni datos habituales.`,
    );
    creado = true;
    await compose([
      'up',
      '-d',
      '--wait',
      '--wait-timeout',
      '180',
      'postgres',
      'rabbitmq',
    ]);
    arrancado = true;
    const urlSql = `postgresql://obs_check:obs_check_password@127.0.0.1:${await puerto('postgres', 5432)}/${base}`;
    const urlAmqp = `amqp://obs_check:obs_check_password@127.0.0.1:${await puerto('rabbitmq', 5672)}/audit`;
    prisma = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: urlSql,
        max: 1,
        connectionTimeoutMillis: 1000,
        query_timeout: 1000,
        statement_timeout: 1000,
      }),
    });
    await hasta(async () => {
      await prisma.$queryRaw`SELECT 1`;
      return true;
    }, 'SQL TCP real');
    // Fixture mínima de las columnas inspeccionadas; no acredita migraciones o transacciones de negocio.
    await prisma.$executeRaw`CREATE TABLE audit_outbox (id uuid PRIMARY KEY, "fechaCreacion" timestamptz NOT NULL, "fechaPublicacion" timestamptz)`;
    await prisma.$executeRaw`INSERT INTO audit_outbox VALUES (gen_random_uuid(), clock_timestamp() - interval '20 seconds', NULL), (gen_random_uuid(), clock_timestamp(), NULL), (gen_random_uuid(), clock_timestamp(), clock_timestamp())`;
    console.log('SQL TCP listo. Esperando apertura AMQP real desde el host.');
    conexion = await hasta(
      async () => {
        const controlador = new AbortController();
        const temporizador = setTimeout(() => controlador.abort(), 3000);
        let actual;
        const interrumpido = new Promise((_, rechazar) =>
          controlador.signal.addEventListener(
            'abort',
            () => rechazar(new Error('APERTURA_AMQP_AGOTADA')),
            { once: true },
          ),
        );
        const abrir = async () => {
          actual = await connect(urlAmqp, {
            timeout: 3000,
            signal: controlador.signal,
          });
          actual.on('error', () => undefined);
          if (controlador.signal.aborted) {
            void actual.close().catch(() => undefined);
            throw new Error('APERTURA_TARDIA');
          }
          return actual;
        };
        try {
          return await Promise.race([abrir(), interrumpido]);
        } catch (error) {
          controlador.abort();
          if (actual) void actual.close().catch(() => undefined);
          throw error;
        } finally {
          clearTimeout(temporizador);
        }
      },
      'apertura AMQP real (no solo healthcheck interno)',
      60000,
    );
    const canal = await conexion.createConfirmChannel();
    canal.on('error', () => undefined);
    for (const cola of ['events', 'retry', 'failed']) {
      await canal.assertQueue('urbanpulse.audit.' + cola, {
        durable: true,
        arguments: { 'x-queue-type': 'classic' },
      });
      canal.sendToQueue(
        'urbanpulse.audit.' + cola,
        Buffer.from('fixture-observabilidad'),
        { persistent: true },
      );
    }
    await canal.waitForConfirms();
    await canal.close();
    await conexion.close();
    conexion = undefined;

    class Backend {}
    Module({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          ignoreEnvVars: true,
          load: [() => ({ DATABASE_URL: urlSql })],
        }),
        ObservabilidadModule.configurar({ habilitado: true, token }),
      ],
    })(Backend);
    const principal = await iniciar(raiz(Backend, 'audit'));
    const { ObservabilidadModule: ModuloAudit } =
      await import('../../audit-service/dist/observabilidad/observabilidad.module.js');
    const { ObservabilidadService: ObservabilidadAudit } =
      await import('../../audit-service/dist/observabilidad/observabilidad.service.js');
    const requireAudit = createRequire(join(audit, 'package.json'));
    const fabricaAudit = requireAudit('@nestjs/core').NestFactory;
    const consumidor = await iniciar(
      raiz(
        ModuloAudit.configurar({ habilitado: true, token }, urlAmqp),
        'internal/audit',
        requireAudit('@nestjs/common').UnauthorizedException,
      ),
      fabricaAudit,
    );
    class Apagado {}
    Module({
      imports: [
        ObservabilidadModule.configurar({ habilitado: false, token: '' }),
      ],
    })(Apagado);
    const apagado = await iniciar(Apagado);
    assert.equal((await fetch(apagado.url + '/internal/metrics')).status, 404);
    for (const { url } of [principal, consumidor]) {
      assert.equal((await fetch(url + '/internal/metrics')).status, 401);
      assert.equal(
        (
          await fetch(url + '/internal/metrics', {
            headers: { authorization: 'Bearer incorrecto' },
          })
        ).status,
        401,
      );
      assert.equal(await peticionDuplicada(url), 401);
    }
    console.log(
      'Endpoints: ruta desactivada y credenciales ausentes/incorrectas/duplicadas correctas.',
    );
    await hasta(
      async () =>
        (await metricas(principal.url)).includes(
          'outbox_pending{fuente="sql"} 2',
        ),
      'gauge SQL',
    );
    const primera = await metricas(principal.url);
    assert.ok(
      Number(
        primera.match(
          /outbox_oldest_pending_seconds\{fuente="sql"\} ([\d.]+)/,
        )?.[1],
      ) >= 20,
      'La antigüedad SQL del pendiente de prueba debe ser al menos 20 segundos.',
    );
    await hasta(
      async () =>
        (await metricas(consumidor.url)).includes(
          'queue_ready{cola="failed"} 1',
        ),
      'gauge AMQP',
    );
    principal.app.get(ObservabilidadService).publicacion('confirmado', {
      eventId: randomUUID(),
      correlationId: randomUUID(),
      reason: 'secreto-centinela',
    });
    consumidor.app.get(ObservabilidadAudit).consumo('duplicado');
    await fetch(principal.url + '/audit/events?actorId=secreto-centinela');
    await fetch(
      consumidor.url + '/internal/audit/events?cursor=secreto-centinela',
    );
    assert.ok(
      (await metricas(principal.url)).includes(
        'query_total{ruta="listado",estado="401"} 1',
      ),
      'El middleware backend debe registrar la consulta controlada con estado 401.',
    );
    assert.ok(
      (await metricas(consumidor.url)).includes(
        'query_total{ruta="listado",estado="401"} 1',
      ),
      'El middleware audit-service debe registrar la consulta controlada con estado 401.',
    );
    assert.ok(
      !registros.join('\n').includes('secreto-centinela'),
      'Los logs deben excluir contenido centinela.',
    );
    assert.ok(
      !registros.join('\n').includes(token),
      'Los logs deben excluir el token de métricas.',
    );
    console.log(
      'HTTP real: endpoint desactivado, autenticación/duplicados, métricas SQL/AMQP y middleware seguros correctos.',
    );

    const trabajos = [principal, consumidor].map(({ url }, indice) => ({
      job_name: indice === 0 ? 'backend-audit' : 'audit-service',
      metrics_path: '/internal/metrics',
      authorization: {
        type: 'Bearer',
        credentials_file: '/etc/prometheus/audit-token',
      },
      static_configs: [
        { targets: ['host.docker.internal:' + new URL(url).port] },
      ],
    }));
    await writeFile(
      join(temporal, 'prometheus.json'),
      JSON.stringify({
        global: { scrape_interval: '1s', scrape_timeout: '1s' },
        scrape_configs: trabajos,
      }),
    );
    // Directorio mkdtemp privado; el archivo montado debe ser legible por el usuario del contenedor.
    await writeFile(join(temporal, 'token'), token, { mode: 0o644 });
    await compose(['up', '-d', 'prometheus']);
    const urlProm = 'http://127.0.0.1:' + (await puerto('prometheus', 9090));
    await hasta(async () => {
      const datos = await (
        await fetch(
          urlProm + '/api/v1/query?query=' + encodeURIComponent('up'),
          { signal: AbortSignal.timeout(2000) },
        )
      ).json();
      return (
        datos.status === 'success' &&
        datos.data.result.length === 2 &&
        datos.data.result.every((serie) => serie.value[1] === '1')
      );
    }, 'scrape real autenticado de ambos procesos');
    console.log(
      'Prometheus v3.5.0 recoge ambos registros privados: up=1 en los dos jobs. No es el colector común.',
    );

    // pause conserva los puertos publicados: prueba recuperación de las mismas instancias y no recreación de clientes.
    pausados = true;
    await compose(['pause', 'postgres', 'rabbitmq']);
    await hasta(async () => {
      const sql = await metricas(principal.url),
        amqp = await metricas(consumidor.url);
      return (
        sql.includes('collection_success{fuente="sql"} 0') &&
        !sql.includes('outbox_pending{') &&
        amqp.includes('collection_success{fuente="amqp"} 0') &&
        !amqp.includes('queue_ready{')
      );
    }, 'fallos reales de fuentes sin ceros ficticios');
    await compose(['unpause', 'postgres', 'rabbitmq']);
    pausados = false;
    await hasta(
      async () =>
        (await metricas(principal.url)).includes(
          'outbox_pending{fuente="sql"} 2',
        ) &&
        (await metricas(consumidor.url)).includes(
          'queue_ready{cola="failed"} 1',
        ),
      'recuperación sin recrear aplicaciones',
    );
    await prisma.$executeRaw`UPDATE audit_outbox SET "fechaPublicacion" = clock_timestamp() WHERE "fechaPublicacion" IS NULL`;
    await hasta(
      async () =>
        (await metricas(principal.url)).includes(
          'outbox_pending{fuente="sql"} 0',
        ),
      'cero real tras publicar fixtures',
    );
    console.log(
      'Fuentes pausadas/recuperadas sin recrear procesos, retirada de muestras y cero real: correctos.',
    );
  } finally {
    const errores = [];
    const limpiar = async (accion) => {
      try {
        await accion();
      } catch {
        errores.push('LIMPIEZA_INCOMPLETA');
      }
    };
    if (pausados)
      await limpiar(() =>
        compose(['unpause', 'postgres', 'rabbitmq'], false, true),
      );
    if (conexion) await limpiar(() => conexion.close());
    for (const app of aplicaciones.reverse()) await limpiar(() => app.close());
    if (prisma) await limpiar(() => prisma.$disconnect());
    if (creado) {
      await limpiar(() => compose(['down', '--remove-orphans'], false, true));
      await limpiar(async () => {
        assert.equal(
          (
            await ejecutar(
              'docker',
              [
                'ps',
                '-aq',
                '--filter',
                'label=com.docker.compose.project=' + proyecto,
              ],
              true,
              true,
            )
          ).trim(),
          '',
        );
        assert.equal(
          (
            await ejecutar(
              'docker',
              [
                'network',
                'ls',
                '-q',
                '--filter',
                'label=com.docker.compose.project=' + proyecto,
              ],
              true,
              true,
            )
          ).trim(),
          '',
        );
        const volumenes = await ejecutar(
          'docker',
          [
            'volume',
            'ls',
            '-q',
            '--filter',
            'label=com.docker.compose.project=' + proyecto,
          ],
          true,
          true,
        );
        if (arrancado) assert.ok(volumenes.trim().split('\n').length >= 2);
      });
    }
    if (temporal)
      await limpiar(async () => {
        const objetivo = resolve(temporal);
        assert.equal(dirname(objetivo), resolve(tmpdir()));
        assert.ok(
          objetivo
            .split(/[\\/]/)
            .at(-1)
            .startsWith('urbanpulse-observabilidad-'),
        );
        await rm(objetivo, { recursive: true, force: true });
      });
    process.off('SIGINT', interrumpir);
    process.off('SIGTERM', interrumpir);
    if (errores.length)
      throw new Error(
        'LIMPIEZA_INCOMPLETA: revisar recursos del proyecto ' + proyecto,
      );
    console.log(
      `Cierre verificado: aplicaciones/pools cerrados, contenedores/red retirados, temporales propios eliminados; volúmenes de ${proyecto} conservados.`,
    );
  }
  console.log(
    'Verificación de observabilidad completada. No acredita #281 ni carga.',
  );
}
verificar().catch((error) => {
  console.error(
    error instanceof assert.AssertionError
      ? error.message
      : 'Verificación incompleta: ' + (error?.message ?? 'ERROR'),
  );
  process.exitCode = 1;
});
