import { Logger } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { ErrorBackend } from '../../src/backend/backend.service.js';
import type { BackendService } from '../../src/backend/backend.service.js';
import { ErrorEnvioCorreo } from '../../src/correo/correo.service.js';
import type { CorreoService } from '../../src/correo/correo.service.js';
import { EnviosService } from '../../src/envios/envios.service.js';
import { calcularHuella } from '../../src/envios/huella.js';
import { MAX_INTENTOS } from '../../src/envios/reintentos.js';
import type { Aviso } from '../../src/generated/prisma/client.js';
import type { PrismaService } from '../../src/persistencia/prisma.service.js';
import { ErrorEnvioPush } from '../../src/push/push.service.js';
import type { PushService } from '../../src/push/push.service.js';

const ANA = 'ana';
const crearAviso = (cambios: Partial<Aviso> = {}): Aviso => ({
  id: 'aviso-1',
  eventId: 'evento-1',
  incidentId: 'incidencia-1',
  type: 'resuelta',
  userId: ANA,
  channel: 'correo',
  status: 'pendiente',
  createdAt: new Date(),
  attempts: 0,
  nextAttemptAt: new Date(),
  sentAt: null,
  providerId: null,
  lastError: null,
  ...cambios,
});

function preparar(avisos: Aviso[], tokens: string[] = ['token-1', 'token-2']) {
  const aviso = {
    findMany: vi.fn().mockResolvedValue(avisos),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
  };
  const envioPush = {
    findMany: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockResolvedValue({}),
  };
  const backend = {
    consultarDestinatarios: vi.fn().mockResolvedValue({
      title: 'Farola rota',
      recipients: [
        { userId: ANA, email: 'ana@ciudad.example', pushTokens: tokens },
        { userId: 'luis', email: 'luis@ciudad.example', pushTokens: [] },
      ],
    }),
    eliminarTokenPush: vi.fn().mockResolvedValue(undefined),
  };
  const correo = { enviar: vi.fn().mockResolvedValue('<correo-1>') };
  const push = { enviar: vi.fn(async (token: string) => `recibo-${token}`) };
  const envios = new EnviosService(
    { aviso, envioPush } as unknown as PrismaService,
    backend as unknown as BackendService,
    correo as unknown as CorreoService,
    push as unknown as PushService,
  );
  const resultado = () => aviso.updateMany.mock.calls.at(-1)?.[0]?.data;
  return { envios, aviso, envioPush, backend, correo, push, resultado };
}

describe('Envío de avisos', () => {
  let advertir: MockInstance;
  beforeEach(() => {
    advertir = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  it('envía el correo y guarda su identificador', async () => {
    const { envios, correo, resultado } = preparar([crearAviso()]);
    await envios.enviarPendientes('correo');
    expect(correo.enviar).toHaveBeenCalledExactlyOnceWith('resuelta', 'Farola rota', 'ana@ciudad.example');
    expect(resultado()).toEqual({
      status: 'enviado',
      sentAt: expect.any(Date),
      providerId: '<correo-1>',
      lastError: null,
    });
  });

  it('solo busca avisos pendientes del canal indicado', async () => {
    const { envios, aviso } = preparar([]);
    await envios.enviarPendientes('correo');
    expect(aviso.findMany.mock.calls[0]?.[0].where).toMatchObject({
      status: 'pendiente',
      channel: 'correo',
    });
  });

  it('no envía un aviso que ha reservado otra instancia', async () => {
    const { envios, aviso, correo } = preparar([crearAviso()]);
    aviso.updateMany.mockResolvedValue({ count: 0 });
    await envios.enviarPendientes('correo');
    expect(correo.enviar).not.toHaveBeenCalled();
    expect(aviso.updateMany).toHaveBeenCalledOnce();
  });

  it('consulta una sola vez los destinatarios de un mismo aviso', async () => {
    const { envios, backend, correo } = preparar([
      crearAviso({ type: 'creada' }),
      crearAviso({ id: 'aviso-2', type: 'creada', userId: 'luis' }),
    ]);
    await envios.enviarPendientes('correo');
    expect(backend.consultarDestinatarios).toHaveBeenCalledOnce();
    expect(correo.enviar).toHaveBeenCalledTimes(2);
  });

  it('indica el técnico al consultar una asignación', async () => {
    const { envios, backend } = preparar([crearAviso({ type: 'asignada' })]);
    await envios.enviarPendientes('correo');
    expect(backend.consultarDestinatarios).toHaveBeenCalledWith({
      incidentId: 'incidencia-1',
      tipo: 'asignada',
      technicianId: ANA,
    });
  });

  it('un fallo se reintenta más tarde, no detiene los demás y no muestra datos de contacto', async () => {
    const { envios, aviso, correo } = preparar([crearAviso(), crearAviso({ id: 'aviso-2' })]);
    correo.enviar.mockRejectedValueOnce(new ErrorEnvioCorreo('ECONNECTION'));
    const antes = Date.now();
    await envios.enviarPendientes('correo');
    // Cada aviso se reserva y después se anota.
    const [reserva, fallo, , enviado] = aviso.updateMany.mock.calls.map(([argumentos]) => argumentos);
    expect(reserva.data.attempts).toBe(1);
    expect(fallo).toEqual({
      where: { id: 'aviso-1', status: 'pendiente', attempts: 1 },
      data: { status: 'pendiente', lastError: 'ECONNECTION', nextAttemptAt: expect.any(Date) },
    });
    expect(fallo.data.nextAttemptAt.getTime()).toBeGreaterThanOrEqual(antes + 60_000);
    expect(enviado).toMatchObject({
      where: { id: 'aviso-2' },
      data: { status: 'enviado' },
    });
    expect(advertir).toHaveBeenCalledOnce();
    expect(String(advertir.mock.calls)).not.toContain('ciudad.example');
  });

  it('se da por fallido al agotar los intentos', async () => {
    const { envios, backend, resultado } = preparar([crearAviso({ attempts: MAX_INTENTOS - 1 })]);
    backend.consultarDestinatarios.mockRejectedValue(new ErrorBackend('BACKEND_HTTP_503'));
    await envios.enviarPendientes('correo');
    expect(resultado()).toEqual({ status: 'fallido', lastError: 'BACKEND_HTTP_503' });
  });

  it('no reintenta si la persona ya no debe recibirlo', async () => {
    const { envios, correo, resultado } = preparar([crearAviso({ userId: 'otra' })]);
    await envios.enviarPendientes('correo');
    expect(correo.enviar).not.toHaveBeenCalled();
    expect(resultado()).toEqual({ status: 'fallido', lastError: 'SIN_DESTINATARIO' });
  });

  it('se detiene entre avisos al cerrar el servicio', async () => {
    const { envios, correo } = preparar([crearAviso()]);
    await envios.enviarPendientes('correo', AbortSignal.abort());
    expect(correo.enviar).not.toHaveBeenCalled();
  });

  describe('push', () => {
    const avisoPush = crearAviso({ channel: 'push' });

    it('envía a todos los móviles y guarda solo la huella de su token', async () => {
      const { envios, push, envioPush, resultado } = preparar([avisoPush]);
      await envios.enviarPendientes('push');
      expect(push.enviar).toHaveBeenCalledWith('token-1', {
        titulo: 'Incidencia resuelta',
        texto: 'La incidencia «Farola rota» que comunicaste se ha resuelto.',
        incidentId: 'incidencia-1',
      });
      expect(envioPush.create.mock.calls.map(([{ data }]) => data)).toEqual([
        { id: 'recibo-token-1', avisoId: 'aviso-1', deviceHash: calcularHuella('token-1'), attempt: 1 },
        { id: 'recibo-token-2', avisoId: 'aviso-1', deviceHash: calcularHuella('token-2'), attempt: 1 },
      ]);
      expect(resultado()).toMatchObject({ status: 'enviado', providerId: null });
    });

    it('si falla un móvil, reintenta solo ese', async () => {
      const { envios, push, envioPush, resultado } = preparar([avisoPush]);
      push.enviar.mockRejectedValueOnce(new ErrorEnvioPush('EXPO_HTTP_429'));
      await envios.enviarPendientes('push');
      expect(push.enviar).toHaveBeenCalledTimes(2);
      expect(resultado()).toMatchObject({ status: 'pendiente', lastError: 'EXPO_HTTP_429' });

      push.enviar.mockClear();
      envioPush.findMany.mockResolvedValue([
        { deviceHash: calcularHuella('token-2'), attempt: 1, status: 'pendiente', lastError: null },
      ]);
      await envios.enviarPendientes('push');
      expect(push.enviar.mock.calls.map(([token]) => token)).toEqual(['token-1']);
      expect(resultado()).toMatchObject({ status: 'enviado' });
    });

    it('elimina un móvil que ya no existe y no reintenta si no queda ninguno', async () => {
      const { envios, push, backend, resultado } = preparar([avisoPush], ['token-1']);
      push.enviar.mockRejectedValue(new ErrorEnvioPush('DeviceNotRegistered'));
      await envios.enviarPendientes('push');
      expect(backend.eliminarTokenPush).toHaveBeenCalledExactlyOnceWith('token-1');
      expect(resultado()).toEqual({ status: 'fallido', lastError: 'SIN_MOVILES' });
    });

    it('si no puede eliminar un móvil, envía a los demás y reintenta', async () => {
      const { envios, push, backend, envioPush, resultado } = preparar([avisoPush]);
      push.enviar.mockRejectedValueOnce(new ErrorEnvioPush('DeviceNotRegistered'));
      backend.eliminarTokenPush.mockRejectedValue(new ErrorBackend('BACKEND_HTTP_503'));
      await envios.enviarPendientes('push');
      expect(envioPush.create.mock.calls.map(([{ data }]) => data.id)).toEqual(['recibo-token-2']);
      expect(resultado()).toMatchObject({ status: 'pendiente', lastError: 'BACKEND_HTTP_503' });
    });
  });
});
