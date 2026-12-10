import { EventEmitter } from 'node:events';
import { ConfigService } from '@nestjs/config';
import type { Options, Replies } from 'amqplib';
import { ConexionRabbitmqService } from '../../../src/auditoria/services/conexion-rabbitmq.service.js';
import { configurarPublicador } from '../../../src/auditoria/configuracion/publicador-auditoria.js';

const { conectar } = vi.hoisted(() => ({ conectar: vi.fn() }));
vi.mock('amqplib', () => ({ connect: conectar }));
const evento = {
  eventId: 'id-original',
  correlationId: 'correlacion-original',
  action: 'incident.created',
  occurredAt: '2026-12-09T10:00:00.000Z',
  incidentVersion: 3,
};

class CanalPrueba extends EventEmitter {
  assertExchange = vi.fn().mockResolvedValue({});
  assertQueue = vi.fn().mockResolvedValue({});
  bindQueue = vi.fn().mockResolvedValue({});
  publicar?: (error: unknown, respuesta: Replies.Empty) => void;
  acepta = true;
  publish = vi.fn(
    (
      _exchange: string,
      _clave: string,
      _cuerpo: Buffer,
      _opciones: Options.Publish,
      confirmar: (error: unknown, respuesta: Replies.Empty) => void,
    ) => {
      this.publicar = confirmar;
      return this.acepta;
    },
  );
}

function preparar(habilitado = 'true') {
  const canal = new CanalPrueba();
  const conexion = new EventEmitter();
  const cerrar = vi.fn().mockResolvedValue(undefined);
  Object.assign(conexion, {
    close: cerrar,
    createConfirmChannel: vi.fn().mockResolvedValue(canal),
  });
  conectar.mockResolvedValue(conexion);
  const servicio = new ConexionRabbitmqService(
    new ConfigService({
      AUDIT_PUBLISHER_ENABLED: habilitado,
      AUDIT_RABBITMQ_URL: 'amqp://audit:secreto@localhost/audit',
    }),
  );
  return { servicio, canal, conexion, cerrar };
}

async function esperarEnvio(canal: CanalPrueba) {
  await vi.waitFor(() => expect(canal.publish).toHaveBeenCalled());
}

describe('Transporte RabbitMQ de auditoría', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('desactivado no abre conexiones y no exige URL', async () => {
    expect(configurarPublicador(() => undefined)).toEqual({
      habilitado: false,
      url: '',
    });
    const p = preparar('false');
    await expect(p.servicio.preparar()).rejects.toMatchObject({
      codigo: 'CERRADO',
    });
    expect(conectar).not.toHaveBeenCalled();
  });

  it.each(['', 'TRUE', '1', true])(
    'rechaza activación inválida %s',
    (activacion) => {
      expect(() => configurarPublicador(() => activacion)).toThrow(
        'AUDIT_PUBLISHER_ENABLED',
      );
    },
  );

  it.each([
    '',
    'https://localhost',
    'amqp://',
    ' amqp://localhost',
    'amqp://localhost/#fragmento',
  ])('rechaza URL inválida sin mostrarla: %s', (url) => {
    expect(() =>
      configurarPublicador((clave) =>
        clave === 'AUDIT_PUBLISHER_ENABLED' ? 'true' : url,
      ),
    ).toThrow('AUDIT_RABBITMQ_URL debe ser una URL AMQP válida.');
  });

  it('declara topología duradera una vez y conserva cuerpo e identidad al confirmar', async () => {
    const p = preparar();
    const envio = p.servicio.publicar(evento);
    await esperarEnvio(p.canal);
    let terminado = false;
    void envio.then(() => {
      terminado = true;
    });
    await Promise.resolve();
    expect(terminado).toBe(false);
    expect(p.canal.assertExchange).toHaveBeenCalledWith(
      'urbanpulse.audit',
      'direct',
      { durable: true, autoDelete: false },
    );
    expect(p.canal.assertQueue).toHaveBeenCalledWith(
      'urbanpulse.audit.events',
      {
        durable: true,
        exclusive: false,
        autoDelete: false,
        arguments: { 'x-queue-type': 'classic' },
      },
    );
    expect(p.canal.bindQueue).toHaveBeenCalledWith(
      'urbanpulse.audit.events',
      'urbanpulse.audit',
      'incident.event',
    );
    const llamada = p.canal.publish.mock.calls[0];
    expect(JSON.parse(llamada[2].toString())).toEqual(evento);
    expect(llamada[3]).toMatchObject({
      mandatory: true,
      persistent: true,
      messageId: evento.eventId,
      correlationId: evento.correlationId,
    });
    p.canal.publicar?.(null, {});
    await envio;
    await p.servicio.preparar();
    expect(conectar).toHaveBeenCalledTimes(1);
    p.servicio.onModuleDestroy();
  });

  it('return seguido de ack conserva el fallo aunque publish devolviera true', async () => {
    const p = preparar();
    const envio = p.servicio.publicar(evento);
    const resultado = expect(envio).rejects.toMatchObject({
      codigo: 'SIN_DESTINO',
    });
    await esperarEnvio(p.canal);
    p.canal.emit('return', { properties: { messageId: evento.eventId } });
    p.canal.publicar?.(null, {});
    await resultado;
    expect(p.canal.listenerCount('return')).toBe(0);
    p.servicio.onModuleDestroy();
  });

  it('espera drain y ack sin reenviar cuando el búfer está lleno', async () => {
    const p = preparar();
    p.canal.acepta = false;
    const envio = p.servicio.publicar(evento);
    await esperarEnvio(p.canal);
    p.canal.publicar?.(null, {});
    let terminado = false;
    void envio.then(() => {
      terminado = true;
    });
    await Promise.resolve();
    expect(terminado).toBe(false);
    p.canal.emit('drain');
    await envio;
    expect(p.canal.publish).toHaveBeenCalledTimes(1);
    p.servicio.onModuleDestroy();
  });

  it('nack no expone el error del broker y obliga a reconectar', async () => {
    const p = preparar();
    const envio = p.servicio.publicar(evento);
    const resultado = expect(envio).rejects.toMatchObject({
      codigo: 'NACK',
      message: 'Publicación de auditoría: NACK',
    });
    await esperarEnvio(p.canal);
    p.canal.publicar?.(new Error('credenciales privadas'), {});
    await resultado;
    await p.servicio.preparar();
    expect(conectar).toHaveBeenCalledTimes(2);
    p.servicio.onModuleDestroy();
  });

  it('acota confirmación perdida, ignora el ack tardío y rechaza envíos superpuestos', async () => {
    vi.useFakeTimers();
    const p = preparar();
    await p.servicio.preparar();
    const envio = p.servicio.publicar(evento);
    const resultado = expect(envio).rejects.toMatchObject({
      codigo: 'CONFIRMACION_INCIERTA',
    });
    await Promise.resolve();
    await expect(p.servicio.publicar(evento)).rejects.toMatchObject({
      codigo: 'OCUPADO',
    });
    await vi.advanceTimersByTimeAsync(5000);
    await resultado;
    p.canal.publicar?.(null, {});
    p.servicio.onModuleDestroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['error', 'close'])(
    'cierre o error %s durante envío rechaza el intento',
    async (suceso) => {
      const p = preparar();
      const envio = p.servicio.publicar(evento);
      const resultado = expect(envio).rejects.toMatchObject({
        codigo: 'CONFIRMACION_INCIERTA',
      });
      await esperarEnvio(p.canal);
      p.canal.emit(suceso);
      await resultado;
      p.servicio.onModuleDestroy();
    },
  );

  it('cancela apertura bloqueada y cierra una conexión que llega tarde', async () => {
    vi.useFakeTimers();
    const p = preparar();
    let abrir!: (valor: EventEmitter) => void;
    conectar.mockImplementationOnce(
      () =>
        new Promise((resolver) => {
          abrir = resolver;
        }),
    );
    const apertura = p.servicio.preparar();
    const resultado = expect(apertura).rejects.toMatchObject({
      codigo: 'CONEXION',
    });
    await vi.advanceTimersByTimeAsync(5000);
    await resultado;
    abrir(p.conexion);
    await Promise.resolve();
    expect(p.cerrar).toHaveBeenCalled();
    p.servicio.onModuleDestroy();
  });

  it('acota una declaración de topología bloqueada y recupera tras rechazo de conexión', async () => {
    vi.useFakeTimers();
    const p = preparar();
    conectar.mockRejectedValueOnce(new Error('amqp://secreto@host'));
    await expect(p.servicio.preparar()).rejects.toMatchObject({
      message: 'Publicación de auditoría: CONEXION',
    });
    p.canal.assertQueue.mockImplementationOnce(
      () => new Promise(() => undefined),
    );
    const apertura = p.servicio.preparar();
    const resultado = expect(apertura).rejects.toMatchObject({
      codigo: 'CONEXION',
    });
    await vi.advanceTimersByTimeAsync(5000);
    await resultado;
    p.servicio.onModuleDestroy();
  });

  it('cerrar cancela una confirmación pendiente y limpia temporizadores', async () => {
    const p = preparar();
    const envio = p.servicio.publicar(evento);
    const resultado = expect(envio).rejects.toMatchObject({
      codigo: 'CONFIRMACION_INCIERTA',
    });
    await esperarEnvio(p.canal);
    p.servicio.onModuleDestroy();
    await resultado;
    await expect(p.servicio.preparar()).rejects.toMatchObject({
      codigo: 'CERRADO',
    });
  });
});
