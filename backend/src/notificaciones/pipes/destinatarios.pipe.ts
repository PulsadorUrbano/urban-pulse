import {
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';
import type { ConsultaDestinatarios } from '../types/destinatarios.js';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class DestinatariosPipe implements PipeTransform<
  Record<string, unknown>,
  ConsultaDestinatarios
> {
  transform(consulta: Record<string, unknown>): ConsultaDestinatarios {
    const { notice, technicianId, ...desconocidos } = consulta;
    if (Object.keys(desconocidos).length > 0) {
      throw new BadRequestException('Solo se admiten notice y technicianId');
    }
    if (notice === 'assigned') {
      if (typeof technicianId !== 'string' || !UUID.test(technicianId)) {
        throw new BadRequestException('technicianId debe ser un UUID');
      }
      return { notice, technicianId: technicianId.toLowerCase() };
    }
    if (notice !== 'created' && notice !== 'resolved') {
      throw new BadRequestException(
        'notice debe ser created, assigned o resolved',
      );
    }
    if (technicianId !== undefined) {
      throw new BadRequestException(
        'technicianId solo se admite con notice=assigned',
      );
    }
    return { notice };
  }
}
