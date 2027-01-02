/** Solo lleva un código: el error original puede incluir direcciones, tokens o credenciales. */
export class ErrorConCodigo extends Error {
  constructor(
    mensaje: string,
    readonly codigo: string,
  ) {
    super(`${mensaje} (${codigo}).`);
  }
}

export function leerCodigo(error: unknown): string {
  return error instanceof ErrorConCodigo ? error.codigo : 'DESCONOCIDO';
}
