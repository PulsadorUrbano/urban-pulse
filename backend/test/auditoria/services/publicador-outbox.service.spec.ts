import { Logger } from '@nestjs/common';
import { PrismaService } from '../../../src/prisma/prisma.service.js';
import { ConexionRabbitmqService } from '../../../src/auditoria/services/conexion-rabbitmq.service.js';
import {
  PublicadorOutboxService,
  type ReservaPublicacion,
} from '../../../src/auditoria/services/publicador-outbox.service.js';
import { ErrorPublicacion } from '../../../src/auditoria/configuracion/publicador-auditoria.js';
import { esperaPublicacion } from '../../../src/auditoria/configuracion/publicador-auditoria.js';
import { ObservabilidadService } from '../../../src/observabilidad/observabilidad.service.js';

const reserva: ReservaPublicacion = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  incidenciaId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  versionIncidencia: 4n,
  evento: {
    eventId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    incidentVersion: 4,
    occurredAt: '2026-12-09T10:00:00.000Z',
  },
  fechaCreacion: new Date('2026-12-09T10:00:00.000Z'),
  fechaPublicacion: null,
  intentosPublicacion: 1,
  proximoIntentoPublicacion: new Date(),
  tokenPublicacion: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  reservaPublicacionHasta: new Date(Date.now() + 30000),
  ultimoErrorPublicacion: null,
};

function preparar(habilitado = true, observabilidad?: ObservabilidadService) {
  const consultar = vi.fn().mockResolvedValue([{ ...reserva }]);
  const actualizar = vi.fn().mockResolvedValue(1);
  const prisma = {
    $queryRaw: consultar,
    $executeRaw: actualizar,
  } as unknown as PrismaService;
  const transporte = {
    configuracion: { habilitado },
    preparar: vi.fn().mockResolvedValue(undefined),
    publicar: vi.fn().mockResolvedValue(undefined),
    onModuleDestroy: vi.fn(),
  };
  const servicio = new PublicadorOutboxService(
    prisma,
    transporte as unknown as ConexionRabbitmqService,
    observabilidad,
  );
  return { servicio, consultar, actualizar, transporte };
}

describe('Publicador coordinado de outbox', () => {
  it('solo observa confirmación después del marcado SQL y distingue un marcado incierto', async () => {
    const observabilidad = new ObservabilidadService({ habilitado: true, token: '' });
    const observar = vi.spyOn(observabilidad, 'publicacion');
    const p = preparar(true, observabilidad);
    let marcar!: (valor: number) => void;
    p.actualizar.mockImplementationOnce(() => new Promise(resolve => { marcar = resolve; }));
    const trabajo = p.servicio.procesarSiguiente();
    await vi.waitFor(() => expect(p.actualizar).toHaveBeenCalled());
    expect(observar).not.toHaveBeenCalled(); marcar(1); await trabajo;
    expect(observar).toHaveBeenLastCalledWith('confirmado', reserva.evento);
    p.actualizar.mockResolvedValueOnce(0); await p.servicio.procesarSiguiente();
    expect(observar).toHaveBeenLastCalledWith('marcado_incierto', reserva.evento);
    p.actualizar.mockRejectedValueOnce(new Error('SQL'));
    await expect(p.servicio.procesarSiguiente()).rejects.toThrow('SQL');
    expect(observar).toHaveBeenLastCalledWith('marcado_incierto', reserva.evento);
    p.transporte.publicar.mockRejectedValueOnce(new ErrorPublicacion('SIN_DESTINO'));
    await p.servicio.procesarSiguiente(); expect(observar).toHaveBeenLastCalledWith('fallo', reserva.evento);
    await p.servicio.onModuleDestroy();
  });
  beforeEach(() =>
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined),
  );
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('desactivado no toca SQL ni broker', async () => {
    const p = preparar(false);
    p.servicio.onApplicationBootstrap();
    expect(await p.servicio.procesarSiguiente()).toBe(false);
    expect(p.consultar).not.toHaveBeenCalled();
    expect(p.transporte.preparar).not.toHaveBeenCalled();
    await p.servicio.onModuleDestroy();
  });

  it('solo reserva elegibles con SKIP LOCKED en un statement parametrizado', async () => {
    const p = preparar();
    expect(await p.servicio.reservar()).toEqual(reserva);
    const [sql, token] = p.consultar.mock.calls[0];
    expect(sql.join('')).toContain('FOR UPDATE SKIP LOCKED');
    expect(sql.join('')).toContain('"fechaPublicacion" IS NULL');
    expect(sql.join('')).toContain(
      '"reservaPublicacionHasta" <= clock_timestamp()',
    );
    expect(sql.join('')).toContain(
      '"proximoIntentoPublicacion" <= clock_timestamp()',
    );
    expect(token).toMatch(/^[a-f0-9-]{36}$/);
    expect(sql.join('')).not.toContain('Incident"');
  });

  it('sin pendientes no publica ni marca', async () => {
    const p = preparar();
    p.consultar.mockResolvedValue([]);
    expect(await p.servicio.procesarSiguiente()).toBe(false);
    expect(p.transporte.publicar).not.toHaveBeenCalled();
    expect(p.actualizar).not.toHaveBeenCalled();
    await p.servicio.onModuleDestroy();
  });

  it('envía después de reservar y marca solo después de confirmar transporte', async () => {
    const p = preparar();
    let confirmar!: () => void;
    p.transporte.publicar.mockImplementationOnce(
      () =>
        new Promise<void>((resolver) => {
          confirmar = resolver;
        }),
    );
    const trabajo = p.servicio.procesarSiguiente();
    await vi.waitFor(() =>
      expect(p.transporte.publicar).toHaveBeenCalledWith(reserva.evento),
    );
    expect(p.actualizar).not.toHaveBeenCalled();
    expect(await p.servicio.procesarSiguiente()).toBe(false);
    confirmar();
    expect(await trabajo).toBe(true);
    const [sql, id, token] = p.actualizar.mock.calls[0];
    expect(sql.join('')).toContain('"fechaPublicacion" = clock_timestamp()');
    expect(sql.join('')).toContain(
      '"reservaPublicacionHasta" > clock_timestamp()',
    );
    expect([id, token]).toEqual([reserva.id, reserva.tokenPublicacion]);
    expect(reserva.evento).toMatchObject({
      incidentVersion: 4,
      occurredAt: '2026-12-09T10:00:00.000Z',
    });
    await p.servicio.onModuleDestroy();
  });

  it('token obsoleto o reserva vencida no se consideran marcado exitoso', async () => {
    const p = preparar();
    p.actualizar.mockResolvedValue(0);
    expect(await p.servicio.confirmar(reserva)).toBe(false);
    expect(p.actualizar.mock.calls[0][0].join('')).toContain(
      '"tokenPublicacion" =',
    );
    await p.servicio.onModuleDestroy();
  });

  it.each([
    'SIN_DESTINO',
    'NACK',
    'CONFIRMACION_INCIERTA',
    'CONEXION',
  ] as const)(
    'con %s aplaza sin publicar ni modificar el cuerpo',
    async (codigo) => {
      const p = preparar();
      p.transporte.publicar.mockRejectedValueOnce(new ErrorPublicacion(codigo));
      expect(await p.servicio.procesarSiguiente()).toBe(true);
      const [sql, espera, fallo, id, token] = p.actualizar.mock.calls[0];
      expect(espera).toBeGreaterThanOrEqual(1000);
      expect(espera).toBeLessThanOrEqual(1200);
      expect(sql.join('')).not.toContain('"fechaPublicacion" =');
      expect(sql.join('')).not.toContain('"evento" =');
      expect([fallo, id, token]).toEqual([
        codigo,
        reserva.id,
        reserva.tokenPublicacion,
      ]);
      await p.servicio.onModuleDestroy();
    },
  );

  it('sin broker no reserva filas ni altera transacciones de negocio', async () => {
    const p = preparar();
    p.transporte.preparar.mockRejectedValueOnce(new Error('broker caído'));
    await expect(p.servicio.procesarSiguiente()).rejects.toThrow(
      'broker caído',
    );
    expect(p.consultar).not.toHaveBeenCalled();
    expect(p.actualizar).not.toHaveBeenCalled();
    await p.servicio.onModuleDestroy();
  });

  it('fallo SQL tras enviar conserva resultado incierto sin sobrescribirlo', async () => {
    const p = preparar();
    p.actualizar.mockRejectedValueOnce(new Error('resultado SQL incierto'));
    await expect(p.servicio.procesarSiguiente()).rejects.toThrow(
      'resultado SQL incierto',
    );
    expect(p.transporte.publicar).toHaveBeenCalledOnce();
    expect(p.actualizar).toHaveBeenCalledTimes(1);
    await p.servicio.onModuleDestroy();
  });

  it('si falla el aplazado conserva la reserva para su caducidad', async () => {
    const p = preparar();
    p.transporte.publicar.mockRejectedValueOnce(new Error('error privado'));
    p.actualizar.mockRejectedValueOnce(new Error('SQL caído'));
    await expect(p.servicio.procesarSiguiente()).rejects.toThrow('SQL caído');
    expect(p.actualizar).toHaveBeenCalledTimes(1);
    expect(p.actualizar.mock.calls[0][2]).toBe('CONEXION');
    await p.servicio.onModuleDestroy();
  });

  it('bootstrap no espera una conexión bloqueada y cierre evita un envío posterior', async () => {
    const p = preparar();
    let conectar!: () => void;
    p.transporte.preparar.mockImplementationOnce(
      () =>
        new Promise<void>((resolver) => {
          conectar = resolver;
        }),
    );
    expect(p.servicio.onApplicationBootstrap()).toBeUndefined();
    const cierre = p.servicio.onModuleDestroy();
    conectar();
    await cierre;
    expect(p.transporte.publicar).not.toHaveBeenCalled();
    expect(p.consultar).not.toHaveBeenCalled();
  });

  it('espera creciente con variación acotada y tope, sin límite de intentos', () => {
    expect(
      [1, 2, 3, 4, 5, 6, 7, 2147483647].map((n) => esperaPublicacion(n, 0)),
    ).toEqual([1000, 2000, 4000, 8000, 16000, 32000, 60000, 60000]);
    expect(esperaPublicacion(1, 0.5)).toBe(1100);
    expect(esperaPublicacion(7, 0.99)).toBe(60000);
  });

  it('un trabajador nuevo usa el número de intentos persistido para aplazar', async () => {
    const p = preparar();
    p.consultar.mockResolvedValue([{ ...reserva, intentosPublicacion: 7 }]);
    p.transporte.publicar.mockRejectedValueOnce(
      new ErrorPublicacion('SIN_DESTINO'),
    );
    await p.servicio.procesarSiguiente();
    expect(p.actualizar.mock.calls[0][1]).toBe(60000);
    expect(p.actualizar.mock.calls[0][0].join('')).toContain(
      '"proximoIntentoPublicacion" = clock_timestamp()',
    );
    await p.servicio.onModuleDestroy();
  });

  it('reconexión aplica espera creciente y cierre cancela el sondeo', async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const p = preparar();
    p.transporte.preparar.mockRejectedValue(new Error('broker caído'));
    p.servicio.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(0);
    expect(p.transporte.preparar).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(p.transporte.preparar).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1999);
    expect(p.transporte.preparar).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(p.transporte.preparar).toHaveBeenCalledTimes(3);
    await p.servicio.onModuleDestroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('una fila fallida deja avanzar a otra sin rehacer identidad o versión', async () => {
    const p = preparar();
    p.transporte.publicar.mockRejectedValueOnce(
      new ErrorPublicacion('SIN_DESTINO'),
    );
    p.consultar
      .mockResolvedValueOnce([{ ...reserva, intentosPublicacion: 99 }])
      .mockResolvedValueOnce([
        { ...reserva, id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' },
      ]);
    await p.servicio.procesarSiguiente();
    await p.servicio.procesarSiguiente();
    expect(p.transporte.publicar).toHaveBeenCalledTimes(2);
    expect(p.actualizar.mock.calls[0][1]).toBe(60000);
    expect(p.actualizar.mock.calls[1][1]).toBe(
      'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    );
    await p.servicio.onModuleDestroy();
  });

  it('cierre acotado aunque SQL no responda; una reserva tardía no se envía', async () => {
    vi.useFakeTimers();
    const p = preparar();
    let reservar!: (filas: ReservaPublicacion[]) => void;
    p.consultar.mockImplementationOnce(
      () =>
        new Promise((resolver) => {
          reservar = resolver;
        }),
    );
    p.servicio.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(0);
    const cierre = p.servicio.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(1000);
    await cierre;
    reservar([reserva]);
    await vi.advanceTimersByTimeAsync(0);
    expect(p.transporte.publicar).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
