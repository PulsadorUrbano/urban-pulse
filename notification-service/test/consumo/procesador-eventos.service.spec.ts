import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import type { Evento } from '../../src/consumo/evento.js';
import { ProcesadorEventosService } from '../../src/consumo/procesador-eventos.service.js';
import type { RegistroEventosService } from '../../src/consumo/registro-eventos.service.js';

const EVENTO: Evento = {
  eventId: '11111111-1111-4111-8111-111111111111',
  incidentId: '22222222-2222-4222-8222-222222222222',
  action: 'incident.created',
};

function preparar() {
  const registro = { estaRegistrado: vi.fn(), registrar: vi.fn() };
  const procesador = new ProcesadorEventosService(registro as unknown as RegistroEventosService);
  return { procesador, registro };
}

describe('Procesador de eventos', () => {
  it('termina sin guardar nada si el evento está repetido', async () => {
    const { procesador, registro } = preparar();
    registro.estaRegistrado.mockResolvedValue(true);
    await expect(procesador.procesar(EVENTO)).resolves.toBeUndefined();
    expect(registro.estaRegistrado).toHaveBeenCalledWith(EVENTO.eventId);
    expect(registro.registrar).not.toHaveBeenCalled();
  });

  it('falla con un evento nuevo, sin darlo por procesado', async () => {
    const { procesador, registro } = preparar();
    registro.estaRegistrado.mockResolvedValue(false);
    await expect(procesador.procesar(EVENTO)).rejects.toThrow('#313');
    expect(registro.registrar).not.toHaveBeenCalled();
  });

  it('propaga un fallo de la base para que el evento se reintente', async () => {
    const { procesador, registro } = preparar();
    registro.estaRegistrado.mockRejectedValue(new Error('Fallo de la base'));
    await expect(procesador.procesar(EVENTO)).rejects.toThrow('Fallo de la base');
    expect(registro.registrar).not.toHaveBeenCalled();
  });
});
