import 'reflect-metadata';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { setTimeout as pausa } from 'node:timers/promises';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../dist/generated/prisma/client.js';
import { hash } from 'bcryptjs';
import { PrismaModule } from '../../dist/prisma/prisma.module.js';
import { AuthModule } from '../../dist/auth/auth.module.js';
import { IncidentsModule } from '../../dist/incidents/incidents.module.js';
import { IncidentsService } from '../../dist/incidents/incidents.service.js';
import {
  AlmacenamientoFotosS3Service,
  S3_CLIENT,
} from '../../dist/incidents/services/almacenamiento-fotos-s3.service.js';
import { GeocodificacionInversaService } from '../../dist/incidents/services/geocodificacion-inversa.service.js';
import { ConsultasAuditoriaModule } from '../../dist/consultas-auditoria/consultas-auditoria.module.js';
import { ObservabilidadModule } from '../../dist/observabilidad/observabilidad.module.js';
import { ConexionRabbitmqService } from '../../dist/auditoria/services/conexion-rabbitmq.service.js';
import { ConfigService } from '@nestjs/config';

export const carpetaBackend = fileURLToPath(new URL('../../', import.meta.url));
const carpetaAudit = fileURLToPath(
  new URL('../../../audit-service/', import.meta.url),
);
export const COLAS = ['events', 'retry', 'failed'];

/** Entorno de prueba propietario de todos sus recursos; no acepta destinos externos. */
export class EntornoIntegrado {
  proyecto =
    'urbanpulse-integrada-' + randomUUID().replaceAll('-', '').slice(0, 12);
  base = 'integrada_' + randomUUID().replaceAll('-', '');
  secretos = Object.fromEntries(
    ['jwt', 'interno', 'cursor', 'metricas'].map((clave) => [
      clave,
      randomBytes(32).toString('base64url'),
    ]),
  );
  aplicaciones = new Set();
  procesos = new Set();
  transportes = new Set();
  pausados = new Set();
  registros = [];
  objetosS3 = new Map();
  borradosS3 = [];
  cancelado = false;
  creado = false;
  arrancado = false;

  constructor({ escuchaBackend = '127.0.0.1' } = {}) {
    assert.ok(['127.0.0.1', '0.0.0.0'].includes(escuchaBackend));
    this.escuchaBackend = escuchaBackend;
    this.entornoAnterior = Object.fromEntries(
      ['NODE_ENV', 'DEV_MODE'].map((clave) => [clave, process.env[clave]]),
    );
    process.env.NODE_ENV = 'test';
    process.env.DEV_MODE = 'false';
    const registrar = (...datos) =>
      this.registros.push(
        datos
          .map((dato) =>
            typeof dato === 'string' ? dato : JSON.stringify(dato),
          )
          .join(' '),
      );
    this.logger = { log: registrar, error: registrar, warn: registrar };
    this.interrumpir = () => {
      this.cancelado = true;
      for (const hijo of this.procesos) hijo.kill();
    };
    process.on('SIGINT', this.interrumpir);
    process.on('SIGTERM', this.interrumpir);
  }

  ejecutar(
    programa,
    argumentos,
    {
      cwd = carpetaBackend,
      entorno = {},
      capturar = false,
      entrada = '',
      limpieza = false,
      codigosAceptados = [0],
    } = {},
  ) {
    return new Promise((resolver, rechazar) => {
      if (this.cancelado && !limpieza) {
        rechazar(new Error('CANCELADO'));
        return;
      }
      const hijo = spawn(programa, argumentos, {
        cwd,
        env: {
          ...process.env,
          AUDIT_CHECK_DATABASE: this.baseInfra ?? this.base,
          DOTENV_CONFIG_PATH: this.archivoEnv ?? '',
          DOTENV_CONFIG_QUIET: 'true',
          ...entorno,
          DOTENV_PATH: this.archivoEnv ?? '',
          DOTENV_QUIET: 'true',
        },
        windowsHide: true,
        stdio: ['pipe', capturar ? 'pipe' : 'inherit', 'inherit'],
      });
      this.procesos.add(hijo);
      let salida = '';
      if (capturar)
        hijo.stdout.setEncoding('utf8').on('data', (dato) => {
          salida += dato;
        });
      hijo.once('error', rechazar);
      hijo.once('close', (codigo) => {
        this.procesos.delete(hijo);
        codigosAceptados.includes(codigo)
          ? resolver(salida)
          : rechazar(new Error('COMANDO_INCOMPLETO'));
      });
      hijo.stdin.on('error', () => undefined);
      hijo.stdin.end(entrada);
    });
  }

  compose(argumentos, opciones = {}) {
    return this.ejecutar(
      'docker',
      [...this.composeBase, ...argumentos],
      opciones,
    );
  }
  async hasta(comprobar, descripcion, limite = 90000) {
    const fin = performance.now() + limite;
    while (performance.now() < fin) {
      if (this.cancelado) throw new Error('CANCELADO');
      try {
        const resultado = await comprobar();
        if (resultado) return resultado;
      } catch (error) {
        // Nunca ocultar un contrato incumplido como si fuera indisponibilidad transitoria.
        if (error instanceof assert.AssertionError) throw error;
      }
      await pausa(250);
    }
    throw new Error('PLAZO_AGOTADO: ' + descripcion);
  }

  async preparar({ copiasDe, publicar = true, consumir = true } = {}) {
    assert.match(this.base, /^integrada_[0-9a-f]{32}$/);
    // PostGIS inicializa tiger en su base de arranque. El restore usa otra base,
    // creada desde template0, conservando intacta esa inicialización.
    if (copiasDe) this.baseInfra = this.base + '_inicial';
    await this.ejecutar('docker', ['info', '--format', '{{.ServerVersion}}'], {
      capturar: true,
    });
    this.temporal = await mkdtemp(join(tmpdir(), 'urbanpulse-integrada-'));
    this.archivoEnv = join(this.temporal, 'compose.env');
    await writeFile(this.archivoEnv, '');
    this.composeBase = [
      'compose',
      '--file',
      join(carpetaBackend, 'test/auditoria/integrada/compose.yml'),
      '--project-name',
      this.proyecto,
      '--env-file',
      this.archivoEnv,
    ];
    await this.compose(['config', '--quiet']);
    console.log(
      `Proyecto aislado ${this.proyecto}; bases nuevas ${this.base}. Volúmenes conservados.`,
    );
    this.creado = true;
    try {
      await this.compose(['up', '-d', '--wait', '--wait-timeout', '240']);
    } catch (error) {
      console.error(
        'La infraestructura aislada no arrancó. Diagnóstico antes de retirar sus contenedores:',
      );
      try {
        await this.compose(['ps', '--all']);
        await this.compose(['logs', '--no-color', '--tail', '120', 'rabbitmq']);
      } catch {
        console.error('No se pudo completar el diagnóstico del arranque.');
      }
      throw error;
    }
    this.arrancado = true;
    if (copiasDe) {
      for (const [servicio, usuario] of [
        ['postgres', 'principal_integrada'],
        ['audit-db', 'audit_integrada'],
      ])
        await this.compose([
          'exec',
          '-T',
          servicio,
          'createdb',
          '--username',
          usuario,
          '--maintenance-db=postgres',
          '--template=template0',
          this.base,
        ]);
    }
    const puerto = async (servicio, interno) => {
      const salida = await this.compose(['port', servicio, String(interno)], {
        capturar: true,
      });
      const valor = salida.trim().match(/^127\.0\.0\.1:(\d+)$/)?.[1];
      assert.ok(valor, 'Puerto aislado no reconocido');
      return valor;
    };
    this.urlPrincipal = `postgresql://principal_integrada:principal_integrada_password@127.0.0.1:${await puerto('postgres', 5432)}/${this.base}`;
    this.urlPersistencia = `postgresql://audit_integrada:audit_integrada_password@127.0.0.1:${await puerto('audit-db', 5432)}/${this.base}`;
    this.urlRabbit = `amqp://rabbit_integrada:rabbit_integrada_password@127.0.0.1:${await puerto('rabbitmq', 5672)}/audit?heartbeat=10`;
    const crearCliente = (url) =>
      new PrismaClient({
        adapter: new PrismaPg({
          connectionString: url,
          max: 2,
          connectionTimeoutMillis: 1000,
          query_timeout: 1000,
          statement_timeout: 1000,
        }),
      });
    this.principal = crearCliente(this.urlPrincipal);
    this.consultaSqlAudit = crearCliente(this.urlPersistencia);
    for (const cliente of [this.principal, this.consultaSqlAudit])
      await this.hasta(
        async () => {
          await cliente.$queryRaw`SELECT 1`;
          return true;
        },
        'SQL TCP real desde host',
        60000,
      );
    if (copiasDe) {
      assert.ok(copiasDe instanceof EntornoIntegrado);
      assert.notEqual(copiasDe.proyecto, this.proyecto);
      assert.notEqual(copiasDe.base, this.base);
      assert.equal(
        copiasDe.aplicaciones.size,
        0,
        'Origen detenido antes de restaurar',
      );
      assert.equal(dirname(resolve(copiasDe.temporal)), resolve(tmpdir()));
      assert.ok(
        resolve(copiasDe.temporal)
          .split(/[\\/]/)
          .at(-1)
          .startsWith('urbanpulse-integrada-'),
      );
      for (const [servicio, nombre, usuario] of [
        ['postgres', 'principal', 'principal_integrada'],
        ['audit-db', 'auditoria', 'audit_integrada'],
      ]) {
        const vacia = await this.sql(
          servicio,
          `SELECT to_regclass('public.${nombre === 'principal' ? 'audit_outbox' : 'audit_events'}') IS NULL;`,
        );
        assert.match(
          vacia,
          /\bt\b/,
          'Restaurar solo en base nueva sin tablas de auditoría',
        );
        await this.compose([
          'cp',
          join(copiasDe.temporal, nombre + '.dump'),
          servicio + ':/tmp/urbanpulse-restaurar.dump',
        ]);
        await this.compose([
          'exec',
          '-T',
          servicio,
          'pg_restore',
          '--username',
          usuario,
          '--dbname',
          this.base,
          '--no-owner',
          '--no-privileges',
          '--exit-on-error',
          '--single-transaction',
          '/tmp/urbanpulse-restaurar.dump',
        ]);
        await this.compose([
          'exec',
          '-T',
          servicio,
          'rm',
          '--',
          '/tmp/urbanpulse-restaurar.dump',
        ]);
      }
    }
    for (const [carpeta, url, nombre] of [
      [carpetaBackend, this.urlPrincipal, 'backend'],
      [carpetaAudit, this.urlPersistencia, 'audit'],
    ]) {
      const config = join(this.temporal, `prisma-${nombre}.mjs`);
      await writeFile(
        config,
        'export default ' +
          JSON.stringify({
            schema: join(carpeta, 'prisma/schema.prisma'),
            migrations: { path: join(carpeta, 'prisma/migrations') },
            datasource: { url },
          }),
      );
      for (let intento = 0; intento < 2; intento++)
        await this.ejecutar(
          process.execPath,
          [
            join(carpeta, 'node_modules/prisma/build/index.js'),
            'migrate',
            'deploy',
            '--config',
            config,
          ],
          { cwd: carpeta },
        );
      if (nombre === 'audit') {
        await this.ejecutar(
          process.execPath,
          [
            join(carpeta, 'node_modules/prisma/build/index.js'),
            'generate',
            '--config',
            config,
          ],
          { cwd: carpeta },
        );
        await this.ejecutar(
          process.execPath,
          [join(carpeta, 'node_modules/@nestjs/cli/bin/nest.js'), 'build'],
          { cwd: carpeta },
        );
      }
    }
    const requireAudit = createRequire(join(carpetaAudit, 'package.json'));
    this.fabricaAudit = requireAudit('@nestjs/core').NestFactory;
    this.ClaseAudit = (
      await import('../../../audit-service/dist/app.module.js')
    ).AppModule;
    this.PrismaAudit = (
      await import('../../../audit-service/dist/persistencia/prisma.service.js')
    ).PrismaService;
    this.TransporteAudit = (
      await import('../../../audit-service/dist/consumo/services/transporte-consumidor.service.js')
    ).TransporteConsumidorService;
    this.huella = (
      await import('../../../audit-service/dist/consumo/configuracion/metadatos.js')
    ).huella;
    this.persistencia = new this.PrismaAudit(this.urlPersistencia);
    await this.iniciarAudit(consumir);
    await this.iniciarBackend({ publicar });
    await this.hasta(
      async () => (await this.inspeccionar('events')).length === 0,
      'AMQP real y topología listos',
      60000,
    );
    console.log(
      'Migraciones/reaplicación, SQL TCP, módulos reales HTTP y topología AMQP: correctos.',
    );
  }

  async iniciarAudit(consumir, consultar = true) {
    const app = await this.fabricaAudit.create(
      this.ClaseAudit.configurar(
        this.urlPersistencia,
        { habilitado: consumir, url: this.urlRabbit },
        {
          habilitado: consultar,
          token: this.secretos.interno,
          claveCursor: Buffer.from(this.secretos.cursor, 'base64url'),
        },
        { habilitado: true, token: this.secretos.metricas },
      ),
      { logger: this.logger, abortOnError: false },
    );
    this.aplicaciones.add(app);
    this.appAudit = app;
    await app.listen(this.puertoAudit ?? 0, '127.0.0.1');
    this.puertoAudit = app.getHttpServer().address().port;
    this.urlAudit = 'http://127.0.0.1:' + this.puertoAudit;
    await this.hasta(
      async () => {
        const respuesta = await fetch(this.urlAudit + '/health/ready', {
          signal: AbortSignal.timeout(3000),
        });
        await respuesta.arrayBuffer();
        return respuesta.status === 200;
      },
      'HTTP y base de auditoría preparados después del arranque',
      30000,
    );
  }
  async pararAudit() {
    if (this.appAudit) {
      await this.appAudit.close();
      this.aplicaciones.delete(this.appAudit);
      this.appAudit = undefined;
    }
  }

  async pararBackend() {
    if (this.appBackend) {
      await this.appBackend.close();
      this.aplicaciones.delete(this.appBackend);
      this.appBackend = undefined;
    }
  }

  async iniciarBackend({ publicar = true, consultar = true } = {}) {
    const config = {
      DATABASE_URL: this.urlPrincipal,
      JWT_SECRET: this.secretos.jwt,
      JWT_EXPIRES_IN: '1h',
      DB_SYNC: '',
      NODE_ENV: 'test',
      DEV_MODE: 'false',
      CONTEXT_SERVICE_ENABLED: 'false',
      AUDIT_QUERY_ENABLED: String(consultar),
      AUDIT_INTERNAL_TOKEN: this.secretos.interno,
      AUDIT_SERVICE_URL: this.urlAudit,
      AUDIT_INTERNAL_ALLOW_HTTP: 'true',
      AUDIT_PUBLISHER_ENABLED: String(publicar),
      AUDIT_RABBITMQ_URL: this.urlRabbit,
    };
    class IntegradaModule {}
    Module({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          ignoreEnvVars: true,
          load: [() => config],
        }),
        ObservabilidadModule.configurar({
          habilitado: true,
          token: this.secretos.metricas,
        }),
        PrismaModule,
        AuthModule,
        IncidentsModule,
        ConsultasAuditoriaModule,
      ],
    })(IntegradaModule);
    const almacenamiento = {
      comprobarConfiguracion() {},
      subir: async (clave, contenido, mimeType) => {
        this.objetosS3.set(clave, {
          contenido: Buffer.from(contenido),
          mimeType,
        });
      },
      borrar: async (clave) => {
        this.borradosS3.push(clave);
        this.objetosS3.delete(clave);
      },
      firmarLectura: async () => 'https://foto-prueba.invalid/lectura',
    };
    const modulo = await Test.createTestingModule({
      imports: [IntegradaModule],
    })
      .overrideProvider(AlmacenamientoFotosS3Service)
      .useValue(almacenamiento)
      .overrideProvider(S3_CLIENT)
      .useValue({
        send: async () => {
          throw new Error('AWS_NO_AUTORIZADO_EN_PRUEBA');
        },
        destroy() {},
      })
      .overrideProvider(GeocodificacionInversaService)
      .useValue({ resolver: async () => null })
      .compile();
    const app = modulo.createNestApplication({ logger: this.logger });
    this.aplicaciones.add(app);
    this.appBackend = app;
    await app.listen(0, this.escuchaBackend);
    this.urlBackend = 'http://127.0.0.1:' + app.getHttpServer().address().port;
  }

  async peticion(
    ruta,
    {
      token,
      estado = 200,
      metodo = 'GET',
      cuerpo,
      cabeceras = {},
      interna = false,
    } = {},
  ) {
    const multipart = cuerpo instanceof FormData;
    const respuesta = await fetch(
      (interna ? this.urlAudit : this.urlBackend) + ruta,
      {
        method: metodo,
        signal: AbortSignal.timeout(10000),
        headers: {
          ...(token ? { authorization: 'Bearer ' + token } : {}),
          ...(!multipart && cuerpo !== undefined
            ? { 'content-type': 'application/json' }
            : {}),
          ...cabeceras,
        },
        ...(cuerpo !== undefined
          ? { body: multipart ? cuerpo : JSON.stringify(cuerpo) }
          : {}),
      },
    );
    assert.equal(
      respuesta.status,
      estado,
      `HTTP ${metodo} ${ruta.split('?')[0]}: estado incorrecto`,
    );
    const texto = await respuesta.text();
    const datos = texto ? JSON.parse(texto) : null;
    if (ruta.startsWith('/audit/')) {
      assert.equal(
        respuesta.headers.get('cache-control'),
        'no-store',
        'Auditoría debe responder sin caché',
      );
      if (estado >= 400) {
        assert.equal(datos.statusCode, estado);
        assert.ok(
          typeof datos.code === 'string' &&
            typeof datos.correlationId === 'string',
          'Error público con código y correlación',
        );
      }
    }
    for (const secreto of Object.values(this.secretos))
      assert.ok(
        !texto.includes(secreto),
        'La respuesta no puede incluir secretos operativos',
      );
    return datos;
  }

  async cuenta(rol) {
    const usuario = await this.principal.user.create({
      data: {
        id: randomUUID(),
        username: 'integrada_' + randomUUID().replaceAll('-', ''),
        email: randomUUID() + '@example.invalid',
        password: await hash('clave-exclusiva-integracion', 4),
        role: rol,
        ...(rol === 'civic' ? { citizen: { create: {} } } : {}),
      },
    });
    const login = await this.peticion('/auth/login', {
      metodo: 'POST',
      cuerpo: {
        usernameOrEmail: usuario.username,
        password: 'clave-exclusiva-integracion',
      },
    });
    assert.ok(
      typeof login.accessToken === 'string',
      'Login real debe emitir JWT',
    );
    return { ...usuario, token: login.accessToken };
  }

  async metricas(interna = false) {
    const respuesta = await fetch(
      (interna ? this.urlAudit : this.urlBackend) + '/internal/metrics',
      {
        headers: { authorization: 'Bearer ' + this.secretos.metricas },
        signal: AbortSignal.timeout(5000),
      },
    );
    assert.equal(respuesta.status, 200, 'Métricas privadas disponibles');
    return respuesta.text();
  }

  async inspeccionar(cola) {
    assert.ok(COLAS.includes(cola), 'Solo colas propias de auditoría');
    const transporte = new this.TransporteAudit(this.urlRabbit);
    this.transportes.add(transporte);
    try {
      const sesion = await transporte.abrir();
      const mensajes = [];
      assert.ok(
        (await sesion.principal.checkQueue('urbanpulse.audit.' + cola))
          .messageCount <= 100,
        'El lote de inspección debe abarcar toda la cola aislada',
      );
      for (let i = 0; i < 100; i++) {
        const mensaje = await sesion.principal.get('urbanpulse.audit.' + cola, {
          noAck: false,
        });
        if (!mensaje) break;
        mensajes.push({
          content: Buffer.from(mensaje.content),
          properties: structuredClone(mensaje.properties),
        });
      }
      return mensajes;
    } finally {
      await transporte.cerrarOrdenado();
      this.transportes.delete(transporte);
    }
  }
  async reenviar(id, confirmar) {
    const args = [
      join(carpetaAudit, 'dist/cli/reenviar-fallido.js'),
      '--failure-id',
      id,
      ...(confirmar ? ['--confirmar', id] : []),
    ];
    const salida = await this.ejecutar(process.execPath, args, {
      cwd: carpetaAudit,
      capturar: true,
      entorno: { AUDIT_RABBITMQ_URL: this.urlRabbit },
    });
    return JSON.parse(salida.trim());
  }
  async repetir(evento) {
    const transporte = new ConexionRabbitmqService(
      new ConfigService({
        AUDIT_PUBLISHER_ENABLED: 'true',
        AUDIT_RABBITMQ_URL: this.urlRabbit,
      }),
    );
    this.transportes.add(transporte);
    try {
      await transporte.publicar(evento);
    } finally {
      transporte.onModuleDestroy();
      this.transportes.delete(transporte);
    }
  }
  async pausar(servicio) {
    assert.ok(['postgres', 'audit-db', 'rabbitmq'].includes(servicio));
    this.pausados.add(servicio);
    await this.compose(['pause', servicio]);
  }
  async recuperar(servicio) {
    await this.compose(['unpause', servicio]);
    this.pausados.delete(servicio);
  }
  async sql(servicio, entrada) {
    assert.ok(['postgres', 'audit-db'].includes(servicio));
    return this.compose(
      [
        'exec',
        '-T',
        servicio,
        'psql',
        '-X',
        '-v',
        'ON_ERROR_STOP=1',
        '-U',
        servicio === 'postgres' ? 'principal_integrada' : 'audit_integrada',
        '-d',
        this.base,
      ],
      { entrada, capturar: true },
    );
  }
  servicioIncidencias() {
    return this.appBackend.get(IncidentsService);
  }

  async cerrar() {
    const errores = [];
    const limpiar = async (accion) => {
      try {
        await accion();
      } catch {
        errores.push('LIMPIEZA_INCOMPLETA');
      }
    };
    for (const servicio of this.pausados)
      await limpiar(() =>
        this.compose(['unpause', servicio], { limpieza: true }),
      );
    for (const transporte of this.transportes)
      await limpiar(async () => {
        if ('cerrarOrdenado' in transporte) await transporte.cerrarOrdenado();
        else transporte.onModuleDestroy();
      });
    for (const app of [...this.aplicaciones].reverse())
      await limpiar(() => app.close());
    for (const cliente of [this.principal, this.consultaSqlAudit])
      if (cliente) await limpiar(() => cliente.$disconnect());
    if (this.persistencia)
      await limpiar(() => this.persistencia.beforeApplicationShutdown());
    for (const hijo of this.procesos)
      await limpiar(
        () =>
          new Promise((resolve) => {
            hijo.once('close', resolve);
            hijo.kill();
          }),
      );
    if (this.creado) {
      await limpiar(() =>
        this.compose(['down', '--remove-orphans'], { limpieza: true }),
      );
      await limpiar(async () => {
        const filtro = 'label=com.docker.compose.project=' + this.proyecto;
        for (const args of [
          ['ps', '-aq'],
          ['network', 'ls', '-q'],
        ])
          assert.equal(
            (
              await this.ejecutar('docker', [...args, '--filter', filtro], {
                capturar: true,
                limpieza: true,
              })
            ).trim(),
            '',
            'No deben quedar contenedores/red del proyecto',
          );
        const volumenes = (
          await this.ejecutar(
            'docker',
            ['volume', 'ls', '-q', '--filter', filtro],
            { capturar: true, limpieza: true },
          )
        )
          .trim()
          .split('\n')
          .filter(Boolean);
        if (this.arrancado)
          assert.equal(
            volumenes.length,
            3,
            'Los tres volúmenes de prueba se conservan',
          );
      });
    }
    if (this.temporal && errores.length === 0)
      await limpiar(async () => {
        const objetivo = resolve(this.temporal);
        assert.equal(dirname(objetivo), resolve(tmpdir()));
        assert.ok(
          objetivo.split(/[\\/]/).at(-1).startsWith('urbanpulse-integrada-'),
        );
        await rm(objetivo, { recursive: true, force: true });
      });
    for (const [clave, valor] of Object.entries(this.entornoAnterior)) {
      if (valor === undefined) delete process.env[clave];
      else process.env[clave] = valor;
    }
    process.off('SIGINT', this.interrumpir);
    process.off('SIGTERM', this.interrumpir);
    if (errores.length)
      throw new Error('LIMPIEZA_INCOMPLETA: revisar proyecto ' + this.proyecto);
    console.log(
      this.creado
        ? `Cierre verificado: aplicaciones/pools/transporte cerrados, contenedores/red y temporales propios retirados; volúmenes de ${this.proyecto} conservados.`
        : 'Cierre del verificador: no se llegaron a crear recursos Docker.',
    );
  }
}
