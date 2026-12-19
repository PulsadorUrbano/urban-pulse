import { describe, expect, it, vi } from 'vitest';
import type { Channel } from 'amqplib';
import { ConsumidorAuditoriaService } from '../../src/consumo/services/consumidor-auditoria.service.js';
import type { PersistirEventoService } from '../../src/consumo/services/persistir-evento.service.js';
import type { SesionConsumo, TransporteConsumidorService } from '../../src/consumo/services/transporte-consumidor.service.js';
import { huella, leerMetadatos, propiedadesTraslado } from '../../src/consumo/configuracion/metadatos.js';
import { configurarConsumo } from '../../src/configuracion/entorno.js';
import { mensajePrueba } from './eventos-prueba.js';
import { ObservabilidadService } from '../../src/observabilidad/observabilidad.service.js';
function preparar(observabilidad?: ObservabilidadService) {
  const persistir = vi.fn().mockResolvedValue('INSERTADO');
  const publicar = vi.fn().mockResolvedValue(undefined);
  const transporte = { publicar, abrir: vi.fn(), cerrar: vi.fn(), invalidar: vi.fn() };
  const sesion = { controlador: new AbortController() } as SesionConsumo;
  const ack = vi.fn(); const canal = { ack } as unknown as Channel;
  const consumidor = new ConsumidorAuditoriaService({ procesar: persistir } as unknown as PersistirEventoService, transporte as unknown as TransporteConsumidorService, false, observabilidad);
  return { persistir, publicar, transporte, sesion, ack, canal, consumidor, mensaje: mensajePrueba() };
}
describe('Decisiones de consumo', () => {
  it('observa persistencia/duplicado y no declara traslado antes de confirmar el destino', async () => {
    const observabilidad = new ObservabilidadService({ habilitado: true, token: '' });
    const observar = vi.spyOn(observabilidad, 'consumo'); const p = preparar(observabilidad);
    await p.consumidor.procesarEntrega(p.sesion, p.canal, p.mensaje, false);
    expect(observar).toHaveBeenLastCalledWith('insertado', expect.objectContaining({ eventId: p.mensaje.properties.messageId }));
    p.persistir.mockResolvedValueOnce('DUPLICADO'); await p.consumidor.procesarEntrega(p.sesion, p.canal, p.mensaje, false);
    expect(observar).toHaveBeenLastCalledWith('duplicado', expect.any(Object));
    observar.mockClear(); p.persistir.mockRejectedValue(new Error('SQL'));
    p.publicar.mockRejectedValueOnce(new Error('SIN_DESTINO'));
    await expect(p.consumidor.procesarEntrega(p.sesion, p.canal, p.mensaje, false)).rejects.toThrow('SIN_DESTINO');
    expect(observar).not.toHaveBeenCalled();
    await p.consumidor.procesarEntrega(p.sesion, p.canal, p.mensaje, false);
    expect(observar).toHaveBeenLastCalledWith('retry', expect.any(Object));
  });
  it('no confirma mientras el commit está pendiente', async () => {
    const p = preparar(); let resolver!: (resultado: string) => void;
    p.persistir.mockImplementation(() => new Promise(resolve => { resolver = resolve; }));
    const pendiente = p.consumidor.procesarEntrega(p.sesion, p.canal, p.mensaje, false);
    await Promise.resolve(); expect(p.ack).not.toHaveBeenCalled();
    resolver('INSERTADO'); await pendiente;
    expect(p.ack).toHaveBeenCalledWith(p.mensaje, false); expect(p.publicar).not.toHaveBeenCalled();
  });
  it.each(['DUPLICADO', 'CONFLICTO_EVENTO', 'CONFLICTO_VERSION'])('resuelve %s', async resultado => {
    const p = preparar(); p.persistir.mockResolvedValue(resultado);
    await p.consumidor.procesarEntrega(p.sesion, p.canal, p.mensaje, false);
    expect(p.ack).toHaveBeenCalledOnce();
    if (resultado === 'DUPLICADO') expect(p.publicar).not.toHaveBeenCalled();
    else expect(p.publicar).toHaveBeenCalledWith(p.sesion, 'incident.failed', p.mensaje.content, expect.objectContaining({ headers: expect.objectContaining({ 'x-audit-codigo': resultado }) }));
  });
  it('traslada errores SQL a retry sin cambiar cuerpo/identidad', async () => {
    const p = preparar(); p.persistir.mockRejectedValue(new Error('SQL'));
    await p.consumidor.procesarEntrega(p.sesion, p.canal, p.mensaje, false);
    expect(p.publicar).toHaveBeenCalledWith(p.sesion, 'incident.retry', p.mensaje.content, expect.objectContaining({
      messageId: p.mensaje.properties.messageId, correlationId: p.mensaje.properties.correlationId,
      headers: expect.objectContaining({ 'x-audit-intento': 1, 'x-audit-reenvios': 0 }),
    }));
    expect(p.ack).toHaveBeenCalledOnce();
  });
  it('conserva agotados y bytes inválidos en failed', async () => {
    const p = preparar(); p.persistir.mockRejectedValue(new Error('SQL'));
    p.mensaje.properties.headers = propiedadesTraslado(p.mensaje, { intento: 3, reenvios: 0, noAntes: 0 }, 'TRANSITORIO').headers;
    await p.consumidor.procesarEntrega(p.sesion, p.canal, p.mensaje, true);
    expect(p.publicar.mock.calls[0][1]).toBe('incident.failed');
    expect(p.publicar.mock.calls[0][3].headers['x-audit-codigo']).toBe('REINTENTOS_AGOTADOS');
    p.mensaje = mensajePrueba(); p.mensaje.content = Buffer.from([0xff]);
    await p.consumidor.procesarEntrega(p.sesion, p.canal, p.mensaje, false);
    expect(p.publicar.mock.calls[1][2]).toBe(p.mensaje.content);
    expect(p.publicar.mock.calls[1][3].headers['x-audit-codigo']).toBe('CUERPO_INVALIDO');
  });
  it('no retira el original si no acredita el traslado', async () => {
    const p = preparar(); p.persistir.mockRejectedValue(new Error('SQL')); p.publicar.mockRejectedValue(new Error('return'));
    await expect(p.consumidor.procesarEntrega(p.sesion, p.canal, p.mensaje, false)).rejects.toThrow('return');
    expect(p.ack).not.toHaveBeenCalled();
  });
  it('no usa un canal viejo si la sesión se pierde durante el commit', async () => {
    const p = preparar(); p.persistir.mockImplementation(() => { p.sesion.controlador.abort(); return Promise.resolve('INSERTADO'); });
    await p.consumidor.procesarEntrega(p.sesion, p.canal, p.mensaje, false);
    expect(p.ack).not.toHaveBeenCalled();
  });
  it('respeta no-antes y cancela espera sin procesar ni confirmar', async () => {
    vi.useFakeTimers();
    try {
      const p = preparar(); p.mensaje.properties.headers = propiedadesTraslado(p.mensaje, { intento: 1, reenvios: 0, noAntes: Date.now() + 1000 }, 'TRANSITORIO').headers;
      const pendiente = p.consumidor.procesarEntrega(p.sesion, p.canal, p.mensaje, true);
      await vi.advanceTimersByTimeAsync(999); expect(p.persistir).not.toHaveBeenCalled();
      p.sesion.controlador.abort(); await pendiente;
      expect(p.persistir).not.toHaveBeenCalled(); expect(p.ack).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });
  it('desactivado no abre conexiones y puede cerrarse', async () => {
    const p = preparar(); p.consumidor.onApplicationBootstrap(); await p.consumidor.onModuleDestroy();
    expect(p.transporte.abrir).not.toHaveBeenCalled(); expect(p.transporte.cerrar).toHaveBeenCalledOnce();
  });
  it('cancela ambos consumidores, acota SQL pendiente y no confirma un commit tardío', async () => {
    vi.useFakeTimers();
    try {
      const callbacks: ((mensaje: ReturnType<typeof mensajePrueba>) => void)[] = [];
      const ack = vi.fn();
      const canal = () => ({ consume: vi.fn((_cola, callback) => { callbacks.push(callback); return Promise.resolve({ consumerTag: 'prueba' }); }), cancel: vi.fn().mockResolvedValue(undefined), ack });
      const principal = canal(), retry = canal(); const controlador = new AbortController();
      const sesion = { principal, reintentos: retry, controlador } as unknown as SesionConsumo;
      let resolver!: (resultado: string) => void;
      const persistir = vi.fn(() => new Promise(resolve => { resolver = resolve; }));
      const transporte = { abrir: vi.fn().mockResolvedValue(sesion), invalidar: vi.fn(() => controlador.abort()), cerrar: vi.fn(() => controlador.abort()) };
      const instancia = new ConsumidorAuditoriaService({ procesar: persistir } as unknown as PersistirEventoService, transporte as unknown as TransporteConsumidorService, true);
      instancia.onApplicationBootstrap();
      for (let indice = 0; indice < 6; indice++) await Promise.resolve();
      expect(callbacks).toHaveLength(2); callbacks[0]!(mensajePrueba());
      const cierre = instancia.onModuleDestroy(); await vi.advanceTimersByTimeAsync(5000); await cierre;
      expect(principal.cancel).toHaveBeenCalledOnce(); expect(retry.cancel).toHaveBeenCalledOnce(); expect(transporte.cerrar).toHaveBeenCalledOnce();
      resolver('INSERTADO'); await Promise.resolve(); expect(ack).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });
  it('mantiene espera creciente tras desconexiones aunque logró registrar consumidores', async () => {
    vi.useFakeTimers();
    try {
      const sesiones: SesionConsumo[] = [];
      const canal = () => ({ consume: vi.fn().mockResolvedValue({ consumerTag: 'prueba' }), cancel: vi.fn().mockResolvedValue(undefined) });
      const transporte = {
        abrir: vi.fn(async () => { const sesion = { principal: canal(), reintentos: canal(), controlador: new AbortController() } as unknown as SesionConsumo; sesiones.push(sesion); return sesion; }),
        invalidar: vi.fn((sesion: SesionConsumo) => sesion.controlador.abort()),
        cerrar: vi.fn(() => { for (const sesion of sesiones) sesion.controlador.abort(); }),
      };
      const instancia = new ConsumidorAuditoriaService({} as PersistirEventoService, transporte as unknown as TransporteConsumidorService, true);
      const continuaciones = async () => { for (let indice = 0; indice < 8; indice++) await Promise.resolve(); };
      instancia.onApplicationBootstrap(); await continuaciones();
      sesiones[0]!.controlador.abort(); await continuaciones(); await vi.advanceTimersByTimeAsync(1000);
      expect(transporte.abrir).toHaveBeenCalledTimes(2);
      sesiones[1]!.controlador.abort(); await continuaciones(); await vi.advanceTimersByTimeAsync(1999);
      expect(transporte.abrir).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1); expect(transporte.abrir).toHaveBeenCalledTimes(3);
      await instancia.onModuleDestroy();
    } finally { vi.useRealTimers(); }
  });
});
describe('Metadatos y configuración', () => {
  it('la huella conserva identidad y cuerpo pero no depende del intento', () => {
    const mensaje = mensajePrueba(); const id = huella(mensaje);
    mensaje.properties.headers = propiedadesTraslado(mensaje, { intento: 2, reenvios: 0, noAntes: 0 }, 'TRANSITORIO').headers;
    expect(huella(mensaje)).toBe(id);
    mensaje.content = Buffer.from('otro'); expect(huella(mensaje)).not.toBe(id);
  });
  it.each([-1, 4, '1', null, 0.1])('rechaza intento inválido %j en retry', intento => {
    const mensaje = mensajePrueba(); mensaje.properties.headers = { ...propiedadesTraslado(mensaje, { intento: 1, reenvios: 0, noAntes: 0 }, 'TRANSITORIO').headers, 'x-audit-intento': intento };
    expect(() => leerMetadatos(mensaje, true)).toThrow('METADATOS_INVALIDOS');
  });
  it('rechaza huella falsa, espera excesiva y campos reservados desconocidos', () => {
    const mensaje = mensajePrueba(); mensaje.properties.headers = propiedadesTraslado(mensaje, { intento: 1, reenvios: 0, noAntes: Date.now() + 60000 }, 'TRANSITORIO').headers;
    expect(() => leerMetadatos(mensaje, true)).toThrow();
    mensaje.properties.headers = { 'x-audit-failure-id': 'falso' }; expect(() => leerMetadatos(mensaje, false)).toThrow();
    mensaje.properties.headers = { 'x-audit-extra': true }; expect(() => leerMetadatos(mensaje, false)).toThrow();
  });
  it('no copia TTL ni rutas CC/BCC o cabeceras arbitrarias al trasladar', () => {
    const mensaje = mensajePrueba(); mensaje.properties.expiration = '1'; mensaje.properties.headers = { CC: ['otra'], secreto: 'valor' };
    const nuevas = propiedadesTraslado(mensaje, { intento: 1, reenvios: 0, noAntes: 0 }, 'TRANSITORIO');
    expect(nuevas).not.toHaveProperty('expiration'); expect(nuevas.headers).not.toHaveProperty('CC'); expect(nuevas.headers).not.toHaveProperty('secreto');
  });
  it('valida activación y URL sin revelar secretos', () => {
    expect(configurarConsumo({})).toEqual({ habilitado: false, url: '' });
    expect(configurarConsumo({ AUDIT_CONSUMER_ENABLED: 'true', AUDIT_RABBITMQ_URL: 'amqp://audit:prueba@localhost/audit' }).url).toContain('heartbeat=10');
    expect(() => configurarConsumo({ AUDIT_CONSUMER_ENABLED: '1' })).toThrow('AUDIT_CONSUMER_ENABLED');
    expect(() => configurarConsumo({ AUDIT_CONSUMER_ENABLED: 'true', AUDIT_RABBITMQ_URL: 'secreto' })).toThrow('AUDIT_RABBITMQ_URL debe ser una URL AMQP válida.');
  });
});
