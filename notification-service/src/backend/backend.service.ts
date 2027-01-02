import type { ConfiguracionBackend } from '../configuracion/entorno.js';
import { ErrorConCodigo } from '../error-con-codigo.js';
import type { TipoAviso } from '../generated/prisma/client.js';

const TIEMPO_RESPUESTA_MS = 10_000;
const NOMBRE_AVISO = { creada: 'created', asignada: 'assigned', resuelta: 'resolved' } as const;

export interface Destinatario {
  readonly userId: string;
  readonly email: string;
  readonly pushTokens: readonly string[];
}

export interface Destinatarios {
  readonly title: string;
  readonly recipients: readonly Destinatario[];
}

export interface ConsultaDestinatarios {
  readonly incidentId: string;
  readonly tipo: TipoAviso;
  /** Obligatorio si el tipo es 'asignada'. */
  readonly technicianId?: string;
}

export class ErrorBackend extends ErrorConCodigo {
  constructor(codigo: string) {
    super('El backend no ha atendido la petición', codigo);
  }
}

/** Rutas internas del backend: backend/docs/spec/endpoint/. */
export class BackendService {
  constructor(private readonly configuracion: ConfiguracionBackend) {}

  async consultarDestinatarios({
    incidentId,
    tipo,
    technicianId,
  }: ConsultaDestinatarios): Promise<Destinatarios> {
    const consulta = new URLSearchParams({ notice: NOMBRE_AVISO[tipo] });
    if (technicianId) consulta.set('technicianId', technicianId);
    const respuesta = await this.pedir('GET', `internal/incidents/${incidentId}/recipients?${consulta}`);
    const datos: unknown = await respuesta.json().catch(() => undefined);
    if (!sonDestinatarios(datos)) throw new ErrorBackend('BACKEND_RESPUESTA_INVALIDA');
    return datos;
  }

  async eliminarTokenPush(token: string): Promise<void> {
    await this.pedir('DELETE', 'internal/push-tokens', { token });
  }

  private async pedir(method: string, ruta: string, cuerpo?: unknown): Promise<Response> {
    const { url, token } = this.configuracion;
    let respuesta: Response;
    try {
      respuesta = await fetch(new URL(ruta, `${url.replace(/\/+$/, '')}/`), {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
        },
        body: cuerpo ? JSON.stringify(cuerpo) : undefined,
        // Una redirección podría llevar el token interno a otro servidor.
        redirect: 'error',
        signal: AbortSignal.timeout(TIEMPO_RESPUESTA_MS),
      });
    } catch {
      throw new ErrorBackend('BACKEND_NO_DISPONIBLE');
    }
    if (!respuesta.ok) throw new ErrorBackend(`BACKEND_HTTP_${respuesta.status}`);
    return respuesta;
  }
}

function sonDestinatarios(datos: unknown): datos is Destinatarios {
  const { title, recipients } = (datos ?? {}) as Partial<Destinatarios>;
  return (
    typeof title === 'string' &&
    Array.isArray(recipients) &&
    recipients.every(
      (persona: Partial<Destinatario> | null) =>
        typeof persona?.userId === 'string' &&
        typeof persona.email === 'string' &&
        Array.isArray(persona.pushTokens) &&
        persona.pushTokens.every((token) => typeof token === 'string'),
    )
  );
}
