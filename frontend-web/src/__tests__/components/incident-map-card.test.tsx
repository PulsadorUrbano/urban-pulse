import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

import { IncidentMapCard, type IncidentMapCardData } from '../../components/incident-map-card';

const incident: IncidentMapCardData = {
  id: 'incidencia-ejemplo',
  title: 'Farola apagada',
  status: 'in_progress',
  priority: 'high',
  category: 'Alumbrado',
};

it('representa los datos confirmados de la incidencia con las etiquetas existentes', () => {
  const markup = renderToStaticMarkup(
    <IncidentMapCard incident={incident} onClose={vi.fn()} onOpenIncident={vi.fn()} />,
  );
  expect(markup).toContain('Farola apagada');
  expect(markup).toContain('En progreso');
  expect(markup).toContain('Alta');
  expect(markup).toContain('Alumbrado');
});

it('presenta el título y la categoría como texto, sin ejecutar HTML de una incidencia', () => {
  const markup = renderToStaticMarkup(
    <IncidentMapCard
      incident={{ ...incident, title: '<img src=x onerror=alert(1)>', category: '<script>alert(1)</script>' }}
      onClose={vi.fn()}
      onOpenIncident={vi.fn()}
    />,
  );
  expect(markup).not.toContain('<img');
  expect(markup).not.toContain('<script>');
  expect(markup).toContain('&lt;img');
  expect(markup).toContain('&lt;script&gt;');
});

it('admite una incidencia sin categoría', () => {
  const markup = renderToStaticMarkup(
    <IncidentMapCard incident={{ ...incident, category: null }} onClose={vi.fn()} onOpenIncident={vi.fn()} />,
  );
  expect(markup).toContain('Sin categoría');
});

it('el mapa de solo lectura no ofrece un enlace al expediente', () => {
  const markup = renderToStaticMarkup(<IncidentMapCard incident={incident} onClose={vi.fn()} />);
  expect(markup).toContain('Farola apagada');
  expect(markup).not.toContain('Abrir expediente');
});
