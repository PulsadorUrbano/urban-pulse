export type CodigoEventoInvalido = 'CUERPO_INVALIDO' | 'CONTRATO_INVALIDO' | 'TRANSPORTE_INVALIDO';

export class ErrorEventoInvalido extends Error {
  constructor(readonly codigo: CodigoEventoInvalido) {
    super(`Evento de auditoría inválido: ${codigo}`);
  }
}
