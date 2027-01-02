export type InvalidEventCode =
  'CUERPO_INVALIDO' | 'CONTRATO_INVALIDO' | 'TRANSPORTE_INVALIDO';

export class InvalidEventError extends Error {
  constructor(readonly code: InvalidEventCode) {
    super(`Evento de auditoría inválido: ${code}`);
  }
}
