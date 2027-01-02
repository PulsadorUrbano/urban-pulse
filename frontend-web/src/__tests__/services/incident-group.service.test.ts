import { afterEach, expect, it, vi } from 'vitest';

import { BackendContractError } from '../../services/http';
import {
  fetchDuplicateCandidates,
  fetchIncidentChildren,
  mergeIncidents,
  splitIncident,
} from '../../services/incident-group.service';
import { BackendUnavailableError, IncidentAccessError, IncidentConflictError } from '../../services/incident.service';

const summary = { id: 'a', title: 'Farola apagada', status: 'reported', priority: 'low', createdAt: '2027-01-01T10:00:00Z' };
const candidate = {
  principal: summary,
  child: { ...summary, id: 'b' },
  reasons: { sameUrbanAsset: null, sameCategory: true, distanceMeters: 4, hoursApart: 2, textSimilarity: 0.5 },
};
const result = { principal: { ...summary, version: 2 }, child: { ...summary, id: 'b', version: 3 } };
const input = { childId: 'b', expectedVersion: 1, expectedChildVersion: 2, reason: 'Mismo problema' };

function respond(status: number, body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

it('pide las sugerencias y las hijas con Bearer y el cursor codificado', async () => {
  const fetchMock = respond(200, { items: [candidate], limit: 20, nextCursor: 'siguiente' });
  await expect(fetchDuplicateCandidates('jwt', 'a+b')).resolves.toMatchObject({ nextCursor: 'siguiente' });
  expect(fetchMock.mock.calls[0][0]).toBe('/api/incidents/duplicate-candidates?cursor=a%2Bb');
  expect(fetchMock.mock.calls[0][1].headers).toEqual({ Authorization: 'Bearer jwt' });

  const children = respond(200, { items: [{ ...summary, version: 1, urbanContext: null }], limit: 20, nextCursor: null });
  await expect(fetchIncidentChildren('p', 'jwt')).resolves.toMatchObject({ nextCursor: null });
  expect(children.mock.calls[0][0]).toBe('/api/incidents/p/children');
});

it('une y separa enviando las versiones leídas y el motivo', async () => {
  const merge = respond(200, result);
  await expect(mergeIncidents('a', input, 'jwt')).resolves.toEqual(result);
  expect(merge.mock.calls[0][0]).toBe('/api/incidents/a/merge');
  expect(JSON.parse(merge.mock.calls[0][1].body)).toEqual(input);

  const split = respond(200, result);
  await splitIncident('a', 'b', { expectedChildVersion: 3, reason: 'No era' }, 'jwt');
  expect(split.mock.calls[0][0]).toBe('/api/incidents/a/children/b/split');
  expect(JSON.parse(split.mock.calls[0][1].body)).toEqual({ expectedChildVersion: 3, reason: 'No era' });
});

it('rechaza respuestas que no cumplen el contrato', async () => {
  respond(200, { items: [{ ...candidate, reasons: {} }], nextCursor: null });
  await expect(fetchDuplicateCandidates('jwt')).rejects.toBeInstanceOf(BackendContractError);
  respond(200, { items: [{ ...summary, version: 1 }], nextCursor: null });
  await expect(fetchIncidentChildren('p', 'jwt')).rejects.toBeInstanceOf(BackendContractError);
});

it.each([401, 403])('distingue el rechazo de acceso %s', async (status) => {
  respond(status, { message: 'Denegado' });
  const error = await mergeIncidents('a', input, 'jwt').catch((reason: unknown) => reason);
  expect(error).toBeInstanceOf(IncidentAccessError);
  expect(error).toMatchObject({ status });
});

it('conserva el mensaje del conflicto y el de la agrupación desactivada', async () => {
  respond(409, { message: 'La incidencia ha cambiado' });
  const conflict = await mergeIncidents('a', input, 'jwt').catch((reason: unknown) => reason);
  expect(conflict).toBeInstanceOf(IncidentConflictError);
  expect(conflict).toMatchObject({ message: 'La incidencia ha cambiado' });

  respond(503, { message: 'La agrupación de incidencias no está activada' });
  await expect(mergeIncidents('a', input, 'jwt')).rejects.toThrow('La agrupación de incidencias no está activada');
});

it('trata como falta de conexión un fallo de red o un 502 del proxy', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('red')));
  await expect(fetchDuplicateCandidates('jwt')).rejects.toBeInstanceOf(BackendUnavailableError);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 502 })));
  await expect(fetchDuplicateCandidates('jwt')).rejects.toBeInstanceOf(BackendUnavailableError);
});
