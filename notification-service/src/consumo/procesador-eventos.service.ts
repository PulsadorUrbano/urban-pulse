import { Inject, Injectable } from '@nestjs/common';
import type { Evento } from './evento.js';
import { RegistroEventosService } from './registro-eventos.service.js';

@Injectable()
export class ProcesadorEventosService {
  constructor(@Inject(RegistroEventosService) private readonly registro: RegistroEventosService) {}

  /** El consumidor confirma el mensaje cuando esta promesa se resuelve y lo reintenta si falla. */
  async procesar({ eventId }: Evento): Promise<void> {
    if (await this.registro.estaRegistrado(eventId)) return;
    // Registrarlo sin avisos lo daría por procesado: fallar lo conserva en la cola de fallidos.
    throw new Error('La generación de avisos está pendiente de #313.');
  }
}
