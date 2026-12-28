import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';

import { ContenidoEventoAuditoria } from '../../components/detalle-auditoria';
import { EVENTO } from '../fixtures/auditoria';

it('presenta el evento y escapa texto libre sin interpretar HTML', () => {
  const html = renderToStaticMarkup(<ContenidoEventoAuditoria evento={{ ...EVENTO,
    reason: { text: '<img src=x onerror=alert(1)>', truncated: true },
    changes: { priority: { before: 'high', after: 'high' } },
  }} />);
  expect(html).toContain('&lt;img'); expect(html).not.toContain('<img');
  expect(html).toContain('truncado'); expect(html).toContain('Sin cambio');
  expect(html).toContain('Correlación histórica'); expect(html).toContain(EVENTO.correlationId);
  expect(html).toContain('No incluido (actor de servicio)');
});

it('diferencia null de campo opcional ausente y arrays vacíos de listas con UUID', () => {
  const asignacion = renderToStaticMarkup(<ContenidoEventoAuditoria evento={{ ...EVENTO,
    action: 'incident.assignment_changed', reason: null,
    changes: { departmentId: { before: null, after: EVENTO.incidentId },
      teamId: { before: null, after: EVENTO.incidentId }, technicianId: { before: null, after: null } },
  }} />);
  expect(asignacion).toContain('Sin valor'); expect(asignacion).toContain('No incluido');
  expect(asignacion).toContain('Sin motivo registrado');
  const imagenes = renderToStaticMarkup(<ContenidoEventoAuditoria evento={{ ...EVENTO,
    action: 'incident.images_added', reason: null, changes: { imageIds: { before: [], after: [EVENTO.incidentId] } },
  }} />);
  expect(imagenes).toContain('Lista vacía'); expect(imagenes).toContain('<ul');
});
