import { describe, expect, it, vi } from 'vitest';
import type { TransporteConsumidorService } from '../../src/consumo/services/transporte-consumidor.service.js';
import { leerArgumentos, reenviarFallido } from '../../src/cli/reenviar-fallido.js';
import { huella, propiedadesTraslado } from '../../src/consumo/configuracion/metadatos.js';
import { mensajePrueba } from '../consumo/eventos-prueba.js';

function preparar() {
  const mensaje = mensajePrueba(); mensaje.properties.headers = propiedadesTraslado(mensaje, { intento: 3, reenvios: 0, noAntes: 0 }, 'REINTENTOS_AGOTADOS').headers;
  const sesion = { principal: { get: vi.fn().mockResolvedValueOnce(mensaje).mockResolvedValue(false), ack: vi.fn() }, controlador: new AbortController() };
  const transporte = { abrir: vi.fn().mockResolvedValue(sesion), publicar: vi.fn().mockResolvedValue(undefined), cerrarOrdenado: vi.fn().mockResolvedValue(undefined) };
  return { mensaje, sesion, transporte, ejecutar: (confirmar = false) => reenviarFallido(transporte as unknown as TransporteConsumidorService, huella(mensaje), confirmar) };
}
describe('Reenvío explícito limitado', () => {
  it('inspecciona por defecto y devuelve código sin cuerpo ni ack', async () => {
    const p = preparar(); expect(await p.ejecutar()).toEqual({ resultado: 'INSPECCIONADO', failureId: huella(p.mensaje), codigo: 'REINTENTOS_AGOTADOS' });
    expect(p.transporte.publicar).not.toHaveBeenCalled(); expect(p.sesion.principal.ack).not.toHaveBeenCalled(); expect(p.transporte.cerrarOrdenado).toHaveBeenCalledOnce();
  });
  it('confirma una entrega tras publicar y conserva su cuerpo/identidad', async () => {
    const p = preparar(); await p.ejecutar(true);
    expect(p.transporte.publicar).toHaveBeenCalledWith(p.sesion, 'incident.event', p.mensaje.content, expect.objectContaining({ messageId: p.mensaje.properties.messageId, headers: expect.objectContaining({ 'x-audit-reenvios': 1, 'x-audit-intento': 0 }) }));
    expect(p.sesion.principal.ack).toHaveBeenCalledWith(p.mensaje, false);
  });
  it('no retira el seleccionado si el traslado falla', async () => {
    const p = preparar(); p.transporte.publicar.mockRejectedValue(new Error('incierto'));
    await expect(p.ejecutar(true)).rejects.toThrow(); expect(p.sesion.principal.ack).not.toHaveBeenCalled(); expect(p.transporte.cerrarOrdenado).toHaveBeenCalledOnce();
  });
  it('rechaza segundo ciclo y examina máximo 100 sin ack de ajenos', async () => {
    const p = preparar(); p.mensaje.properties.headers!['x-audit-reenvios'] = 1;
    await expect(p.ejecutar(true)).rejects.toThrow('REENVIO_AGOTADO');
    p.sesion.principal.get.mockReset().mockResolvedValue(p.mensaje);
    await expect(reenviarFallido(p.transporte as unknown as TransporteConsumidorService, 'a'.repeat(64), true)).resolves.toMatchObject({ resultado: 'NO_ENCONTRADO_EN_LOTE' });
    expect(p.sesion.principal.get).toHaveBeenCalledTimes(100); expect(p.sesion.principal.ack).not.toHaveBeenCalled();
  });
  it('exige selección y confirmación idénticas, sin modo masivo', () => {
    const id = 'a'.repeat(64);
    expect(leerArgumentos(['--failure-id', id])).toEqual({ id, confirmar: false });
    expect(leerArgumentos(['--failure-id', id, '--confirmar', id])).toEqual({ id, confirmar: true });
    for (const argumentos of [[], ['--all'], ['--failure-id', id, '--confirmar', 'b'.repeat(64)], ['--failure-id', id, '--failure-id', id]]) expect(() => leerArgumentos(argumentos)).toThrow('ARGUMENTOS_INVALIDOS');
  });
});
