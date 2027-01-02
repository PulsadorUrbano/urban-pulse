import {
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';
import type {
  ConsultaHijas,
  SepararIncidenciaInput,
  UnirIncidenciasInput,
} from '../types/agrupacion.js';

const MAXIMO_MOTIVO = 1000;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

@Injectable()
export class UnirIncidenciasPipe implements PipeTransform<
  unknown,
  UnirIncidenciasInput
> {
  transform(entrada: unknown): UnirIncidenciasInput {
    const cuerpo = leerObjeto(entrada, [
      'childId',
      'expectedVersion',
      'expectedChildVersion',
      'reason',
    ]);
    return {
      childId: leerUuid(cuerpo.childId, 'childId'),
      expectedVersion: leerVersion(cuerpo.expectedVersion, 'expectedVersion'),
      expectedChildVersion: leerVersion(
        cuerpo.expectedChildVersion,
        'expectedChildVersion',
      ),
      reason: leerMotivo(cuerpo.reason),
    };
  }
}

@Injectable()
export class SepararIncidenciaPipe implements PipeTransform<
  unknown,
  SepararIncidenciaInput
> {
  transform(entrada: unknown): SepararIncidenciaInput {
    const cuerpo = leerObjeto(entrada, ['expectedChildVersion', 'reason']);
    return {
      expectedChildVersion: leerVersion(
        cuerpo.expectedChildVersion,
        'expectedChildVersion',
      ),
      reason: leerMotivo(cuerpo.reason),
    };
  }
}

@Injectable()
export class ConsultaHijasPipe implements PipeTransform<
  unknown,
  ConsultaHijas
> {
  transform(entrada: unknown): ConsultaHijas {
    const { limit, cursor } = leerObjeto(entrada, ['limit', 'cursor']);
    if (
      limit !== undefined &&
      (typeof limit !== 'string' ||
        !/^[1-9]\d{0,2}$/.test(limit) ||
        Number(limit) > 100)
    )
      throw new BadRequestException('limit debe ser un entero entre 1 y 100');
    return {
      limit: Number(limit ?? 20),
      ...(cursor === undefined ? {} : { cursor: leerUuid(cursor, 'cursor') }),
    };
  }
}

function leerObjeto(
  entrada: unknown,
  campos: string[],
): Record<string, unknown> {
  if (
    typeof entrada !== 'object' ||
    entrada === null ||
    Array.isArray(entrada) ||
    Object.keys(entrada).some((campo) => !campos.includes(campo))
  )
    throw new BadRequestException(
      `Solo se admiten los campos: ${campos.join(', ')}`,
    );
  return entrada as Record<string, unknown>;
}

function leerUuid(valor: unknown, campo: string): string {
  const id = typeof valor === 'string' ? valor.toLowerCase() : '';
  if (!UUID.test(id))
    throw new BadRequestException(`${campo} debe ser un UUID válido`);
  return id;
}

function leerVersion(valor: unknown, campo: string): number {
  if (typeof valor !== 'number' || !Number.isSafeInteger(valor) || valor < 0)
    throw new BadRequestException(`${campo} debe ser un entero no negativo`);
  return valor;
}

function leerMotivo(valor: unknown): string {
  const motivo = typeof valor === 'string' ? valor.trim() : '';
  if (
    !motivo ||
    motivo.includes('\0') ||
    Array.from(motivo).length > MAXIMO_MOTIVO
  )
    throw new BadRequestException(
      `reason es obligatorio y admite hasta ${MAXIMO_MOTIVO} caracteres`,
    );
  return motivo;
}
