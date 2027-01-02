import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendService } from '../../src/backend/backend.service.js';

const INCIDENCIA = '22222222-2222-4222-8222-222222222222';
const TECNICO = '33333333-3333-4333-8333-333333333333';
const RESPUESTA = {
  title: 'Farola rota',
  recipients: [{ userId: TECNICO, email: 'ana@ciudad.example', pushTokens: [] }],
};

describe('Consultas al backend', () => {
  const peticion = vi.fn<typeof fetch>();
  const backend = new BackendService({ url: 'http://backend:3000/api/', token: 'secreto' });

  beforeEach(() => {
    peticion.mockReset().mockImplementation(async () => Response.json(RESPUESTA));
    vi.stubGlobal('fetch', peticion);
  });

  it('pide los destinatarios con el token interno y respeta la ruta base', async () => {
    await expect(
      backend.consultarDestinatarios({ incidentId: INCIDENCIA, tipo: 'resuelta' }),
    ).resolves.toEqual(RESPUESTA);
    const [url, opciones] = peticion.mock.calls[0]!;
    expect((url as URL).href).toBe(
      `http://backend:3000/api/internal/incidents/${INCIDENCIA}/recipients?notice=resolved`,
    );
    expect(opciones).toMatchObject({
      method: 'GET',
      redirect: 'error',
      headers: { Authorization: 'Bearer secreto' },
    });
  });

  it('indica el técnico en una asignación', async () => {
    await backend.consultarDestinatarios({
      incidentId: INCIDENCIA,
      tipo: 'asignada',
      technicianId: TECNICO,
    });
    expect((peticion.mock.calls[0]![0] as URL).href).toMatch(
      new RegExp(`\\?notice=assigned&technicianId=${TECNICO}$`),
    );
  });

  it('elimina un token enviándolo en el cuerpo, no en la dirección', async () => {
    peticion.mockResolvedValue(new Response(null, { status: 204 }));
    await backend.eliminarTokenPush('token-1');
    const [url, opciones] = peticion.mock.calls[0]!;
    expect((url as URL).href).toBe('http://backend:3000/api/internal/push-tokens');
    expect(opciones).toMatchObject({ method: 'DELETE', body: '{"token":"token-1"}' });
  });

  it.each([
    [() => Promise.resolve(new Response(null, { status: 404 })), 'BACKEND_HTTP_404'],
    [() => Promise.reject(new Error('http://secreto')), 'BACKEND_NO_DISPONIBLE'],
    [() => Promise.resolve(new Response('<html>')), 'BACKEND_RESPUESTA_INVALIDA'],
    [() => Promise.resolve(Response.json({ title: 'x', recipients: [{}] })), 'BACKEND_RESPUESTA_INVALIDA'],
  ])('convierte el fallo en un código sin datos', async (respuesta, codigo) => {
    peticion.mockImplementation(respuesta);
    const consulta = backend.consultarDestinatarios({ incidentId: INCIDENCIA, tipo: 'creada' });
    await expect(consulta).rejects.toMatchObject({ codigo });
    await expect(consulta).rejects.toThrow(/^(?!.*secreto)/);
  });
});
