import {
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';
import type {
  ConsultaCandidatos,
  CursorCandidatos,
} from '../types/candidatos-duplicados.js';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

@Injectable()
export class CandidatosDuplicadosPipe implements PipeTransform<
  unknown,
  ConsultaCandidatos
> {
  transform(valor: unknown): ConsultaCandidatos {
    if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
      throw new BadRequestException('La consulta de candidatos no es válida');
    }
    const { limit, incidentId, cursor, ...desconocidos } = valor as Record<
      string,
      unknown
    >;
    if (Object.keys(desconocidos).length > 0) {
      throw new BadRequestException(
        'La consulta contiene parámetros no permitidos',
      );
    }
    if (
      limit !== undefined &&
      (typeof limit !== 'string' ||
        !/^[1-9]\d{0,2}$/.test(limit) ||
        Number(limit) > 100)
    ) {
      throw new BadRequestException('limit debe ser un entero entre 1 y 100');
    }
    const id =
      typeof incidentId === 'string' ? incidentId.toLowerCase() : incidentId;
    if (id !== undefined && !esUuid(id)) {
      throw new BadRequestException('incidentId debe ser un UUID válido');
    }
    return {
      limit: Number(limit ?? 20),
      ...(id ? { incidentId: id } : {}),
      ...(cursor === undefined ? {} : { cursor: leerCursor(cursor) }),
    };
  }
}

function leerCursor(valor: unknown): CursorCandidatos {
  try {
    if (typeof valor === 'string' && valor.length <= 300) {
      const { score, childId, principalId } = JSON.parse(
        Buffer.from(valor, 'base64url').toString('utf8'),
      ) as Record<string, unknown>;
      if (
        typeof score === 'number' &&
        score >= 0 &&
        score <= 1 &&
        esUuid(childId) &&
        esUuid(principalId)
      )
        return { score, childId, principalId };
    }
  } catch {
    // Un cursor ilegible se trata igual que uno con campos inválidos.
  }
  throw new BadRequestException('cursor no es válido');
}

function esUuid(valor: unknown): valor is string {
  return typeof valor === 'string' && UUID.test(valor);
}
