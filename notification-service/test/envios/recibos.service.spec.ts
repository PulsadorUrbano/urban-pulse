import { Logger } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ErrorBackend } from '../../src/backend/backend.service.js';
import type { BackendService } from '../../src/backend/backend.service.js';
import { calcularHuella } from '../../src/envios/huella.js';
import { RecibosService } from '../../src/envios/recibos.service.js';
import type { PrismaService } from '../../src/persistencia/prisma.service.js';
import type { PushService, Recibo } from '../../src/push/push.service.js';

const HORA_MS = 60 * 60_000;
const crearEnvio = (id: string, antiguedadMs = HORA_MS) => ({
  id,
  avisoId: 'aviso-1',
  deviceHash: calcularHuella(`token-${id}`),
  createdAt: new Date(Date.now() - antiguedadMs),
  aviso: {
    id: 'aviso-1',
    incidentId: 'incidencia-1',
    type: 'resuelta',
    userId: 'ana',
    status: 'enviado',
    attempts: 1,
  },
});

function preparar(envios: unknown[], recibos: [string, Recibo][] = []) {
  const envioPush = {
    findMany: vi.fn().mockResolvedValue(envios),
    update: vi.fn().mockResolvedValue({}),
  };
  const aviso = { updateMany: vi.fn().mockResolvedValue({ count: 1 }) };
  const $transaction = (operacion: (transaccion: unknown) => unknown) => operacion({ aviso, envioPush });
  const backend = {
    consultarDestinatarios: vi.fn().mockResolvedValue({
      title: 'Farola rota',
      recipients: [{ userId: 'ana', email: 'ana@ciudad.example', pushTokens: ['token-a', 'token-b'] }],
    }),
    eliminarTokenPush: vi.fn().mockResolvedValue(undefined),
  };
  const push = { consultarRecibos: vi.fn().mockResolvedValue(new Map(recibos)) };
  const servicio = new RecibosService(
    { envioPush, $transaction } as unknown as PrismaService,
    backend as unknown as BackendService,
    push as unknown as PushService,
  );
  return { servicio, aviso, envioPush, backend, push };
}

describe('Recibos de Expo', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  it('no consulta a Expo si no hay nada pendiente', async () => {
    const { servicio, push } = preparar([]);
    await servicio.revisar();
    expect(push.consultarRecibos).not.toHaveBeenCalled();
  });

  it('anota los aceptados y deja pendientes los que aún no tienen recibo', async () => {
    const { servicio, envioPush } = preparar(
      [crearEnvio('a'), crearEnvio('b')],
      [['a', { aceptado: true }]],
    );
    await servicio.revisar();
    expect(envioPush.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: 'a' },
      data: { status: 'aceptado' },
    });
  });

  it('elimina solo el móvil que Expo ya no reconoce', async () => {
    const { servicio, envioPush, backend } = preparar(
      [crearEnvio('b')],
      [['b', { aceptado: false, codigo: 'DeviceNotRegistered' }]],
    );
    await servicio.revisar();
    expect(backend.eliminarTokenPush).toHaveBeenCalledExactlyOnceWith('token-b');
    expect(envioPush.update).toHaveBeenCalledWith({
      where: { id: 'b' },
      data: { status: 'fallido', lastError: 'DeviceNotRegistered' },
    });
  });

  it('si no puede eliminar el móvil, lo deja pendiente y sigue con los demás', async () => {
    const { servicio, envioPush, backend } = preparar(
      [crearEnvio('a'), crearEnvio('b')],
      [
        ['a', { aceptado: false, codigo: 'DeviceNotRegistered' }],
        ['b', { aceptado: true }],
      ],
    );
    backend.eliminarTokenPush.mockRejectedValue(new ErrorBackend('BACKEND_HTTP_503'));
    await servicio.revisar();
    expect(envioPush.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: 'b' },
      data: { status: 'aceptado' },
    });
  });

  it('no anota nada si otra instancia ya ha puesto el aviso a reintentar', async () => {
    const { servicio, aviso, envioPush } = preparar([crearEnvio('a')], [['a', { aceptado: true }]]);
    aviso.updateMany.mockResolvedValue({ count: 0 });
    await servicio.revisar();
    expect(envioPush.update).not.toHaveBeenCalled();
  });

  it('deja de esperar un recibo a las 24 horas', async () => {
    const { servicio, envioPush } = preparar([crearEnvio('a', 25 * HORA_MS)]);
    await servicio.revisar();
    expect(envioPush.update).toHaveBeenCalledWith({
      where: { id: 'a' },
      data: { status: 'fallido', lastError: 'RECIBO_CADUCADO' },
    });
  });
});
