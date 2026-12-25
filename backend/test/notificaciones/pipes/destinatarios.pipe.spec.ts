import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { DestinatariosPipe } from '../../../src/notificaciones/pipes/destinatarios.pipe.js';

const pipe = new DestinatariosPipe();
const technicianId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

describe('Consulta de destinatarios', () => {
  it.each(['created', 'resolved'])('acepta %s', (notice) => {
    expect(pipe.transform({ notice })).toEqual({ notice });
  });

  it('acepta una asignación y normaliza el técnico', () => {
    expect(
      pipe.transform({
        notice: 'assigned',
        technicianId: technicianId.toUpperCase(),
      }),
    ).toEqual({ notice: 'assigned', technicianId });
  });

  it.each([
    {},
    { notice: 'closed' },
    { notice: ['created', 'resolved'] },
    { notice: 'created', technicianId },
    { notice: 'created', otro: '1' },
    { notice: 'assigned' },
    { notice: 'assigned', technicianId: 'no-es-uuid' },
    { notice: 'assigned', technicianId: [technicianId] },
  ])('rechaza %j', (consulta) => {
    expect(() => pipe.transform(consulta)).toThrow(BadRequestException);
  });
});
