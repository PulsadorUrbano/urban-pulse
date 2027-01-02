import { describe, expect, it, vi } from 'vitest';
import type { BackendService } from '../../src/backend/backend.service.js';
import type { Evento } from '../../src/consumo/evento.js';
import { ProcesadorEventosService } from '../../src/consumo/procesador-eventos.service.js';
import type { RegistroEventosService } from '../../src/consumo/registro-eventos.service.js';
import type { CanalAviso } from '../../src/generated/prisma/client.js';

const BASE = {
  eventId: '11111111-1111-4111-8111-111111111111',
  incidentId: '22222222-2222-4222-8222-222222222222',
};
const ANA = '33333333-3333-4333-8333-333333333333';
const LUIS = '44444444-4444-4444-8444-444444444444';
const ALTA: Evento = { ...BASE, action: 'incident.created' };

const persona = (userId: string, pushTokens: string[] = []) => ({
  userId,
  email: `${userId}@ciudad.example`,
  pushTokens,
});
const estado = (before: string, after: string): Evento => ({
  ...BASE,
  action: 'incident.status_changed',
  changes: { status: { before, after } },
});
const asignacion = (before: string | null, after: string | null): Evento => ({
  ...BASE,
  action: 'incident.assignment_changed',
  changes: { technicianId: { before, after } },
});

function preparar(recipients = [persona(ANA)], canales: CanalAviso[] = ['correo', 'push']) {
  const registro = {
    estaRegistrado: vi.fn().mockResolvedValue(false),
    registrar: vi.fn().mockResolvedValue(true),
  };
  const consultarDestinatarios = vi
    .fn<BackendService['consultarDestinatarios']>()
    .mockResolvedValue({ title: 'Farola rota', recipients });
  const procesador = new ProcesadorEventosService(
    registro as unknown as RegistroEventosService,
    { consultarDestinatarios },
    canales,
  );
  return { procesador, registro, consultarDestinatarios };
}

describe('Procesador de eventos', () => {
  it('avisa por correo a cada persona de la plantilla cuando se crea una incidencia', async () => {
    const { procesador, registro, consultarDestinatarios } = preparar([persona(ANA), persona(LUIS)]);
    await procesador.procesar(ALTA);
    expect(consultarDestinatarios).toHaveBeenCalledWith({
      incidentId: BASE.incidentId,
      tipo: 'creada',
    });
    expect(registro.registrar).toHaveBeenCalledWith(ALTA, [
      { type: 'creada', userId: ANA, channel: 'correo' },
      { type: 'creada', userId: LUIS, channel: 'correo' },
    ]);
  });

  it.each([null, LUIS])('avisa al técnico asignado si antes era %s', async (anterior) => {
    const { procesador, registro, consultarDestinatarios } = preparar();
    const evento = asignacion(anterior, ANA);
    await procesador.procesar(evento);
    expect(consultarDestinatarios).toHaveBeenCalledWith({
      incidentId: BASE.incidentId,
      tipo: 'asignada',
      technicianId: ANA,
    });
    expect(registro.registrar).toHaveBeenCalledWith(evento, [
      { type: 'asignada', userId: ANA, channel: 'correo' },
    ]);
  });

  it('avisa al ciudadano por correo y push cuando se resuelve, aunque tenga varios móviles', async () => {
    const { procesador, registro } = preparar([persona(ANA, ['token-1', 'token-2'])]);
    const evento = estado('in_progress', 'resolved');
    await procesador.procesar(evento);
    expect(registro.registrar).toHaveBeenCalledWith(evento, [
      { type: 'resuelta', userId: ANA, channel: 'correo' },
      { type: 'resuelta', userId: ANA, channel: 'push' },
    ]);
  });

  it('no crea avisos de un canal apagado', async () => {
    const { procesador, registro } = preparar([persona(ANA, ['token-1'])], ['push']);
    await procesador.procesar(estado('in_progress', 'resolved'));
    expect(registro.registrar.mock.calls[0]?.[1]).toEqual([
      { type: 'resuelta', userId: ANA, channel: 'push' },
    ]);
  });

  it.each<[string, Evento]>([
    ['otro estado', estado('assigned', 'in_progress')],
    ['un estado que no cambia', estado('resolved', 'resolved')],
    ['el mismo técnico', asignacion(ANA, ANA)],
    ['una asignación sin técnico', asignacion(ANA, null)],
    ['un cambio de prioridad', { ...BASE, action: 'incident.priority_changed' }],
    ['unas fotos nuevas', { ...BASE, action: 'incident.images_added' }],
  ])('da por procesado sin avisos: %s', async (_caso, evento) => {
    const { procesador, registro, consultarDestinatarios } = preparar();
    await procesador.procesar(evento);
    expect(consultarDestinatarios).not.toHaveBeenCalled();
    expect(registro.registrar).toHaveBeenCalledWith(evento, []);
  });

  it('termina sin hacer nada si el evento está repetido', async () => {
    const { procesador, registro, consultarDestinatarios } = preparar();
    registro.estaRegistrado.mockResolvedValue(true);
    await expect(procesador.procesar(ALTA)).resolves.toBeUndefined();
    expect(consultarDestinatarios).not.toHaveBeenCalled();
    expect(registro.registrar).not.toHaveBeenCalled();
  });

  it('propaga un fallo del backend sin dar el evento por procesado', async () => {
    const { procesador, registro, consultarDestinatarios } = preparar();
    consultarDestinatarios.mockRejectedValue(new Error('Backend caído'));
    await expect(procesador.procesar(ALTA)).rejects.toThrow('Backend caído');
    expect(registro.registrar).not.toHaveBeenCalled();
  });

  it('propaga un fallo de la base para que el evento se reintente', async () => {
    const { procesador, registro } = preparar();
    registro.estaRegistrado.mockRejectedValue(new Error('Fallo de la base'));
    await expect(procesador.procesar(ALTA)).rejects.toThrow('Fallo de la base');
  });
});
