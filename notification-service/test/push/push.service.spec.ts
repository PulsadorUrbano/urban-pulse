import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PushService } from '../../src/push/push.service.js';

const MENSAJE = { titulo: 'Incidencia resuelta', texto: 'Hecho', incidentId: 'incidencia-1' };

describe('Push de Expo', () => {
  const peticion = vi.fn<typeof fetch>();
  const push = new PushService();
  const responder = (data: unknown, status = 200) =>
    peticion.mockImplementation(async () => Response.json({ data }, { status }));

  beforeEach(() => {
    peticion.mockReset();
    vi.stubGlobal('fetch', peticion);
  });

  it('envía a un solo móvil con la incidencia que debe abrir la app', async () => {
    responder({ status: 'ok', id: 'recibo-1' });
    await expect(push.enviar('token-1', MENSAJE)).resolves.toBe('recibo-1');
    const [url, opciones] = peticion.mock.calls[0]!;
    expect((url as URL).href).toBe('https://exp.host/--/api/v2/push/send');
    expect(JSON.parse(opciones?.body as string)).toEqual({
      to: 'token-1',
      title: 'Incidencia resuelta',
      body: 'Hecho',
      data: { incidentId: 'incidencia-1' },
      channelId: 'default',
    });
  });

  it.each([
    [{ status: 'error', message: '"token-1" no', details: { error: 'DeviceNotRegistered' } }, 200, 'DeviceNotRegistered'],
    [{ status: 'error', message: '"token-1" no' }, 200, 'EXPO_DESCONOCIDO'],
    [{}, 429, 'EXPO_HTTP_429'],
    ['no es un objeto', 200, 'EXPO_RESPUESTA_INVALIDA'],
  ])('devuelve solo el código del fallo', async (datos, estado, codigo) => {
    responder(datos, estado);
    const envio = push.enviar('token-1', MENSAJE);
    await expect(envio).rejects.toMatchObject({ codigo });
    await expect(envio).rejects.toThrow(/^(?!.*token-1)/);
  });

  it('avisa si no hay conexión', async () => {
    peticion.mockRejectedValue(new Error('sin red'));
    await expect(push.enviar('token-1', MENSAJE)).rejects.toMatchObject({
      codigo: 'EXPO_NO_DISPONIBLE',
    });
  });

  it('lee los recibos y omite los que todavía no existen', async () => {
    responder({
      a: { status: 'ok' },
      b: { status: 'error', details: { error: 'MessageTooBig' } },
    });
    const recibos = await push.consultarRecibos(['a', 'b', 'c']);
    expect([...recibos]).toEqual([
      ['a', { aceptado: true }],
      ['b', { aceptado: false, codigo: 'MessageTooBig' }],
    ]);
  });
});
