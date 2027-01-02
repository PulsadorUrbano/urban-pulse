import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

import { IncidentValidationView } from '../../components/incident-validation-view';
import type { IncidentDetail } from '../../types/incident';
import type { SessionUser } from '../../types/user';

const user: SessionUser = {
  id: 'usuario-prueba',
  username: 'admin',
  email: 'admin@example.test',
  role: 'admin',
  source: 'backend',
  phone: null,
};

const incident: Omit<IncidentDetail, 'status'> = {
  id: 'incidencia-prueba',
  title: 'Farola apagada',
  description: null,
  civicId: 'ciudadano-prueba',
  categoryId: null,
  category: null,
  urbanAssetId: null,
  departmentId: null,
  teamId: null,
  technicianId: null,
  location: { latitude: null, longitude: null, accuracy: null, createdAt: '2026-11-20T10:00:00Z' },
  images: [],
  priority: 'high',
  createdAt: '2026-11-20T10:00:00Z',
};

const useIncidentValidation = vi.hoisted(() => vi.fn());

vi.mock('../../hooks/use-incident-validation', () => ({ useIncidentValidation }));
vi.mock('../../components/resolution-form', () => ({
  ResolutionForm: () => <button type="button">Validar incidencia</button>,
}));

function renderDetail(sessionUser: SessionUser = user, onBack?: () => void): string {
  return renderToStaticMarkup(
    <IncidentValidationView
      incidentId={incident.id}
      user={sessionUser}
      token="token-prueba"
      isDarkMode={false}
      onToggleTheme={vi.fn()}
      onLogout={vi.fn()}
      onBack={onBack}
    />,
  );
}

it('muestra el estado y la prioridad guardada de una incidencia resuelta', () => {
  useIncidentValidation.mockReturnValue({ incident: { ...incident, status: 'resolved' }, loading: false });

  const detail = renderDetail();

  expect(detail).toMatch(/<dd[^>]*>Resuelta<\/dd>/);
  expect(detail).toMatch(/<dd[^>]*>Alta<\/dd>/);
  expect(detail).not.toContain('assignment-heading');
});

it('muestra asignación de una reabierta a administración o departamento autorizado', () => {
  useIncidentValidation.mockReturnValue({ incident: { ...incident, status: 'reopened' }, loading: false });

  expect(renderDetail()).toContain('id="assignment-heading"');
  expect(renderDetail({ ...user, role: 'administrative' })).toContain('id="assignment-heading"');
  expect(renderDetail({ ...user, role: 'department' })).toContain('assignment-heading');
  expect(renderDetail({ ...user, role: 'team' })).not.toContain('assignment-heading');
});

it('conserva el detalle de un perfil de departamento y oculta el formulario de validación', () => {
  useIncidentValidation.mockReturnValue({ incident: { ...incident, status: 'reported' }, loading: false });

  const detail = renderDetail({ ...user, role: 'department' });

  expect(useIncidentValidation).toHaveBeenLastCalledWith(incident.id, 'token-prueba');
  expect(detail).toContain('Farola apagada');
  expect(detail).not.toContain('Validar incidencia');
  expect(renderDetail()).toContain('Validar incidencia');
});

it('integra el botón de vuelta bajo la cabecera en carga, error y detalle cuando recibe onBack', () => {
  const onBack = vi.fn();

  useIncidentValidation.mockReturnValue({ incident: null, loading: true, loadError: null });
  expect(renderDetail(user, onBack)).toContain('Volver al listado');

  useIncidentValidation.mockReturnValue({ incident: null, loading: false, loadError: 'No disponible', reset: vi.fn() });
  expect(renderDetail(user, onBack)).toContain('Volver al listado');

  useIncidentValidation.mockReturnValue({ incident: { ...incident, status: 'reported' }, loading: false });
  expect(renderDetail(user, onBack)).toContain('Volver al listado');
});

it.each(['assigned', 'in_progress'] as const)('ofrece la transición técnica solo al asignado en %s', (status) => {
  const technician = { ...user, role: 'technician' as const };
  useIncidentValidation.mockReturnValue({ incident: { ...incident, status, technicianId: user.id, teamId: 'equipo' }, loading: false });
  const label = status === 'assigned' ? 'Poner en curso' : 'Resolver incidencia';
  expect(renderDetail(technician)).toContain(label);
  expect(renderDetail({ ...technician, id: 'otro' })).not.toContain(label);
  expect(renderDetail()).not.toContain(label);
});

it('no ofrece una acción técnica sin equipo activo conocido en el expediente', () => {
  useIncidentValidation.mockReturnValue({ incident: { ...incident, status: 'assigned', technicianId: user.id }, loading: false });
  expect(renderDetail({ ...user, role: 'technician' })).not.toContain('Poner en curso');
});

it('una hija remite a su principal y no ofrece ninguna gestión', () => {
  useIncidentValidation.mockReturnValue({
    incident: { ...incident, status: 'validated', principalId: 'principal', childrenCount: 0, version: 2 }, loading: false,
  });
  const detail = renderDetail();
  expect(detail).toContain('se gestiona desde su principal');
  expect(detail).not.toContain('Validar incidencia');
  expect(detail).not.toContain('assignment-heading');
});

it('una principal muestra su contexto y su grupo sin perder la gestión', () => {
  useIncidentValidation.mockReturnValue({
    incident: {
      ...incident, status: 'reported', principalId: null, childrenCount: 2, version: 2,
      urbanContext: { weather: 'Lluvia', traffic: null, mobility: null, environment: null, demography: null },
    },
    loading: false,
  });
  const detail = renderDetail();
  expect(detail).toContain('Agrupa 2 incidencias más');
  expect(detail).toContain('id="group-heading"');
  expect(detail).toContain('Meteorología (AEMET)');
  expect(detail).toContain('Validar incidencia');
});
