export interface ConfiguracionEntorno {
  readonly puerto: number;
  readonly modo: 'development' | 'test' | 'production';
}

export class ErrorConfiguracion extends Error {}

export function validarEntorno(
  entorno: Readonly<Record<string, string | undefined>>,
): ConfiguracionEntorno {
  const valorPuerto = entorno.PORT ?? '3001';
  const puerto = Number(valorPuerto);
  if (
    !/^\d+$/.test(valorPuerto) ||
    !Number.isInteger(puerto) ||
    puerto < 1 ||
    puerto > 65535
  ) {
    throw new ErrorConfiguracion('PORT debe ser un entero entre 1 y 65535.');
  }

  const modo = entorno.NODE_ENV ?? 'development';
  if (modo !== 'development' && modo !== 'test' && modo !== 'production') {
    throw new ErrorConfiguracion(
      'NODE_ENV debe ser development, test o production.',
    );
  }

  return Object.freeze({ puerto, modo });
}
