import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CorreoService, ErrorEnvioCorreo } from '../../src/correo/correo.service.js';

const { createTransport, sendMail } = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn(),
}));

vi.mock('nodemailer', () => ({ createTransport }));

const EMAIL = 'persona@ciudad.example';
const configuracion = {
  habilitado: true,
  url: 'smtp://localhost:1025',
  remitente: 'Urban Pulse <avisos@urbanpulse.example>',
};

describe('Envío de correos', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    createTransport.mockReturnValue({ sendMail });
    sendMail.mockResolvedValue({ messageId: '<id@urbanpulse.example>' });
  });

  it('envía el correo a una persona y devuelve su identificador', async () => {
    const servicio = new CorreoService(configuracion);
    await expect(servicio.enviar('resuelta', 'Farola rota', EMAIL)).resolves.toBe(
      '<id@urbanpulse.example>',
    );
    expect(sendMail).toHaveBeenCalledExactlyOnceWith({
      to: EMAIL,
      subject: 'Incidencia resuelta: «Farola rota»',
      text: expect.stringContaining('Farola rota'),
      html: expect.stringContaining('Farola rota'),
    });
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ url: configuracion.url, maxRecipients: 1, requireTLS: false }),
      { from: configuracion.remitente },
    );
  });

  it('exige una conexión cifrada si hay credenciales', () => {
    new CorreoService({ ...configuracion, url: 'smtp://usuario:prueba@localhost:587' });
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ requireTLS: true }),
      expect.anything(),
    );
  });

  it('no contacta con el servidor si el canal está apagado', async () => {
    const servicio = new CorreoService({ habilitado: false, url: '', remitente: '' });
    await expect(servicio.enviar('creada', 'Farola rota', EMAIL)).resolves.toBeNull();
    expect(createTransport).not.toHaveBeenCalled();
  });

  it('informa del fallo sin revelar la dirección ni la respuesta del servidor', async () => {
    sendMail.mockRejectedValue(
      Object.assign(new Error(`550 ${EMAIL} no existe`), { code: 'EENVELOPE', response: EMAIL }),
    );
    const error: unknown = await new CorreoService(configuracion)
      .enviar('creada', 'Farola rota', EMAIL)
      .catch((fallo: unknown) => fallo);
    expect(error).toBeInstanceOf(ErrorEnvioCorreo);
    expect(error).toMatchObject({
      codigo: 'EENVELOPE',
      message: 'No se pudo enviar el correo (EENVELOPE).',
    });
    expect((error as Error).cause).toBeUndefined();
  });

  it('usa un código genérico si el fallo no trae ninguno', async () => {
    sendMail.mockRejectedValue(new Error('fallo'));
    await expect(
      new CorreoService(configuracion).enviar('creada', 'Farola rota', EMAIL),
    ).rejects.toMatchObject({ codigo: 'DESCONOCIDO' });
  });
});
