import { ErrorConCodigo } from '../error-con-codigo.js';

const URL_EXPO = 'https://exp.host/--/api/v2/push/';
const TIEMPO_RESPUESTA_MS = 10_000;
/** El token ya no es válido, por ejemplo porque se ha desinstalado la app. */
export const MOVIL_NO_REGISTRADO = 'DeviceNotRegistered';

export interface MensajePush {
  readonly titulo: string;
  readonly texto: string;
  /** La app abre esta incidencia al tocar el aviso. */
  readonly incidentId: string;
}

export type Recibo = { readonly aceptado: true } | { readonly aceptado: false; readonly codigo: string };

export class ErrorEnvioPush extends ErrorConCodigo {
  constructor(codigo: string) {
    super('Expo no ha aceptado la petición', codigo);
  }
}

/** API HTTP de Expo: https://docs.expo.dev/push-notifications/sending-notifications/ */
export class PushService {
  constructor(private readonly url = URL_EXPO) {}

  /** Envía a un solo móvil y devuelve el identificador con el que consultar el recibo. */
  async enviar(token: string, { titulo, texto, incidentId }: MensajePush): Promise<string> {
    const datos = await this.pedir('send', {
      to: token,
      title: titulo,
      body: texto,
      data: { incidentId },
      // El canal que crea la app en Android.
      channelId: 'default',
    });
    if (datos.status === 'ok' && typeof datos.id === 'string') return datos.id;
    throw new ErrorEnvioPush(leerCodigoExpo(datos));
  }

  /** Los recibos que todavía no existen no aparecen en el resultado. */
  async consultarRecibos(ids: readonly string[]): Promise<Map<string, Recibo>> {
    const datos = await this.pedir('getReceipts', { ids });
    const recibos = new Map<string, Recibo>();
    for (const id of ids) {
      const recibo = datos[id];
      if (!esObjeto(recibo)) continue;
      recibos.set(
        id,
        recibo.status === 'ok' ? { aceptado: true } : { aceptado: false, codigo: leerCodigoExpo(recibo) },
      );
    }
    return recibos;
  }

  private async pedir(ruta: string, cuerpo: unknown): Promise<Record<string, unknown>> {
    let respuesta: Response;
    try {
      respuesta = await fetch(new URL(ruta, this.url), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(cuerpo),
        signal: AbortSignal.timeout(TIEMPO_RESPUESTA_MS),
      });
    } catch {
      throw new ErrorEnvioPush('EXPO_NO_DISPONIBLE');
    }
    if (!respuesta.ok) throw new ErrorEnvioPush(`EXPO_HTTP_${respuesta.status}`);
    const contenido: unknown = await respuesta.json().catch(() => undefined);
    if (!esObjeto(contenido) || !esObjeto(contenido.data)) {
      throw new ErrorEnvioPush('EXPO_RESPUESTA_INVALIDA');
    }
    return contenido.data;
  }
}

/** El campo `message` de Expo no se usa: puede incluir el token. */
function leerCodigoExpo({ details }: Record<string, unknown>): string {
  const codigo = esObjeto(details) ? details.error : undefined;
  return typeof codigo === 'string' && /^\w{1,64}$/.test(codigo) ? codigo : 'EXPO_DESCONOCIDO';
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}
