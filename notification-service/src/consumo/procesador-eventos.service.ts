import { Injectable } from '@nestjs/common';
import type { Evento } from './evento.js';

@Injectable()
export class ProcesadorEventosService {
  /**
   * El consumidor confirma el mensaje cuando esta promesa se resuelve.
   * Hasta #312 no hay dónde guardar el evento: fallar evita darlo por procesado y perderlo.
   */
  async procesar(_evento: Evento): Promise<void> {
    throw new Error('El guardado de eventos está pendiente de #312.');
  }
}
