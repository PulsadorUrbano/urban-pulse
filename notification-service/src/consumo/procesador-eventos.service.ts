import type { BackendService } from '../backend/backend.service.js';
import type { CanalAviso, TipoAviso } from '../generated/prisma/client.js';
import type { Evento } from './evento.js';
import type { AvisoNuevo, RegistroEventosService } from './registro-eventos.service.js';

export class ProcesadorEventosService {
  constructor(
    private readonly registro: RegistroEventosService,
    private readonly backend: Pick<BackendService, 'consultarDestinatarios'>,
    private readonly canales: readonly CanalAviso[],
  ) {}

  /** El consumidor confirma el mensaje cuando esta promesa se resuelve y lo reintenta si falla. */
  async procesar(evento: Evento): Promise<void> {
    if (await this.registro.estaRegistrado(evento.eventId)) return;
    await this.registro.registrar(evento, await this.prepararAvisos(evento));
  }

  private async prepararAvisos(evento: Evento): Promise<AvisoNuevo[]> {
    const aviso = decidirAviso(evento);
    if (!aviso) return [];
    const { recipients } = await this.backend.consultarDestinatarios({
      incidentId: evento.incidentId,
      ...aviso,
    });
    return recipients.flatMap(({ userId, pushTokens }) =>
      this.canales
        // Sin ningún móvil registrado, la persona solo recibe el correo.
        .filter((channel) => channel !== 'push' || pushTokens.length > 0)
        .map((channel) => ({ type: aviso.tipo, userId, channel })),
    );
  }
}

/** Reglas de docs/notificaciones/comunicacion.md. Devuelve null si el evento no genera avisos. */
function decidirAviso(evento: Evento): { tipo: TipoAviso; technicianId?: string } | null {
  switch (evento.action) {
    case 'incident.created':
      return { tipo: 'creada' };
    case 'incident.assignment_changed': {
      const { before, after } = evento.changes.technicianId;
      return after !== null && after !== before ? { tipo: 'asignada', technicianId: after } : null;
    }
    case 'incident.status_changed': {
      const { before, after } = evento.changes.status;
      return after === 'resolved' && before !== after ? { tipo: 'resuelta' } : null;
    }
    default:
      return null;
  }
}
