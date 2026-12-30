import { createTransport } from 'nodemailer';
import type { ConfiguracionCorreo } from '../configuracion/entorno.js';
import { ErrorConCodigo } from '../error-con-codigo.js';
import type { TipoAviso } from '../generated/prisma/client.js';
import { prepararTexto } from './textos.js';

const TIEMPO_CONEXION_MS = 10_000;
const TIEMPO_INACTIVIDAD_MS = 30_000;

export class ErrorEnvioCorreo extends ErrorConCodigo {
  constructor(codigo: string) {
    super('No se pudo enviar el correo', codigo);
  }
}

export class CorreoService {
  private readonly transporte?: ReturnType<typeof crearTransporte>;

  constructor(configuracion: ConfiguracionCorreo) {
    if (configuracion.habilitado) this.transporte = crearTransporte(configuracion);
  }

  /**
   * Envía un correo a una sola persona y devuelve el identificador del envío,
   * o null si el canal está apagado.
   */
  async enviar(tipo: TipoAviso, titulo: string, email: string): Promise<string | null> {
    if (!this.transporte) return null;
    const { asunto, texto, html } = prepararTexto(tipo, titulo);
    try {
      const { messageId } = await this.transporte.sendMail({
        to: email,
        subject: asunto,
        text: texto,
        html,
      });
      return messageId;
    } catch (error) {
      throw new ErrorEnvioCorreo(leerCodigo(error));
    }
  }
}

function crearTransporte({ url, remitente }: ConfiguracionCorreo) {
  return createTransport(
    {
      url,
      // Las credenciales nunca viajan sin cifrar.
      requireTLS: new URL(url).username !== '',
      // Garantiza un correo por persona: con dos direcciones, falla sin enviar nada.
      maxRecipients: 1,
      connectionTimeout: TIEMPO_CONEXION_MS,
      socketTimeout: TIEMPO_INACTIVIDAD_MS,
    },
    { from: remitente },
  );
}

function leerCodigo(error: unknown): string {
  const codigo = error instanceof Error && 'code' in error ? error.code : undefined;
  return typeof codigo === 'string' ? codigo : 'DESCONOCIDO';
}
