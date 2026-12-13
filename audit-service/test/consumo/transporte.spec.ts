import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TransporteConsumidorService } from '../../src/consumo/services/transporte-consumidor.service.js';

const conexion = vi.hoisted(() => ({ abrir: vi.fn() }));
vi.mock('amqplib', () => ({ connect: conexion.abrir }));

function canalPrueba() {
  return Object.assign(new EventEmitter(), { assertExchange: vi.fn(), assertQueue: vi.fn(), bindQueue: vi.fn(), prefetch: vi.fn(), publish: vi.fn(), close: vi.fn().mockResolvedValue(undefined) });
}
describe('Transporte confirmado del consumidor', () => {
  beforeEach(() => vi.clearAllMocks());
  async function preparar() {
    const principal = canalPrueba(); const retry = canalPrueba(); const publicacion = canalPrueba();
    const broker = Object.assign(new EventEmitter(), { createChannel: vi.fn().mockResolvedValueOnce(principal).mockResolvedValueOnce(retry), createConfirmChannel: vi.fn().mockResolvedValue(publicacion), close: vi.fn().mockResolvedValue(undefined) });
    conexion.abrir.mockResolvedValue(broker);
    const transporte = new TransporteConsumidorService('amqp://localhost/audit');
    const sesion = await transporte.abrir();
    return { transporte, sesion, principal, retry, publicacion, broker };
  }
  it('declara colas compatibles y limita cada consumidor antes de consumir', async () => {
    const p = await preparar();
    expect(p.principal.assertQueue).toHaveBeenCalledTimes(3);
    expect(p.principal.assertQueue.mock.calls[0]).toEqual(['urbanpulse.audit.events', { durable: true, exclusive: false, autoDelete: false, arguments: { 'x-queue-type': 'classic' } }]);
    expect(p.principal.prefetch).toHaveBeenCalledWith(1); expect(p.retry.prefetch).toHaveBeenCalledWith(1);
    p.transporte.cerrar();
  });
  it.each(['return', 'nack', 'close', 'throw'])('no acredita traslado ante %s', async fallo => {
    const p = await preparar();
    p.publicacion.publish.mockImplementation((_e, _k, _b, _p, confirmar) => {
      if (fallo === 'return') { p.publicacion.emit('return', {}); confirmar(null); }
      if (fallo === 'nack') confirmar(new Error('nack'));
      if (fallo === 'close') p.broker.emit('close');
      if (fallo === 'throw') throw new Error('cerrado');
      return true;
    });
    await expect(p.transporte.publicar(p.sesion, 'incident.failed', Buffer.from('original'), {})).rejects.toThrow();
    expect(p.sesion.controlador.signal.aborted).toBe(true); p.transporte.cerrar();
  });
  it('espera drain y serializa dos envíos, sin republicar el primero', async () => {
    const p = await preparar(); let confirmar!: (error: unknown) => void;
    p.publicacion.publish.mockImplementation((_e, _k, _b, _p, callback) => { confirmar = callback; return false; });
    const primero = p.transporte.publicar(p.sesion, 'incident.retry', Buffer.from('uno'), {});
    const segundo = p.transporte.publicar(p.sesion, 'incident.failed', Buffer.from('dos'), {});
    await Promise.resolve(); confirmar(null); await Promise.resolve(); expect(p.publicacion.publish).toHaveBeenCalledOnce();
    p.publicacion.emit('drain'); await primero; await Promise.resolve();
    expect(p.publicacion.publish).toHaveBeenCalledTimes(2);
    confirmar(null); p.publicacion.emit('drain'); await segundo; p.transporte.cerrar();
  });
  it('acota confirmación y limpia listeners', async () => {
    vi.useFakeTimers();
    try {
      const p = await preparar(); p.publicacion.publish.mockReturnValue(true);
      const pendiente = p.transporte.publicar(p.sesion, 'incident.failed', Buffer.from('uno'), {});
      const rechazo = expect(pendiente).rejects.toThrow('CONFIRMACION_INCIERTA');
      await vi.advanceTimersByTimeAsync(5000); await rechazo;
      expect(p.publicacion.listenerCount('return')).toBe(0); p.transporte.cerrar();
    } finally { vi.useRealTimers(); }
  });
  it('cierra una apertura que termina después de ser cancelada', async () => {
    let resolver!: (conexion: unknown) => void;
    conexion.abrir.mockImplementationOnce(() => new Promise(resolve => { resolver = resolve; }));
    const transporte = new TransporteConsumidorService('amqp://localhost/audit');
    const pendiente = transporte.abrir(); const rechazado = expect(pendiente).rejects.toThrow('CONEXION');
    transporte.cerrar(); await rechazado;
    const tardia = Object.assign(new EventEmitter(), { close: vi.fn().mockResolvedValue(undefined) });
    resolver(tardia); await Promise.resolve(); await Promise.resolve();
    expect(tardia.close).toHaveBeenCalledOnce();
  });
  it('espera close-ok del canal de ack antes de cortar el socket de la CLI', async () => {
    const p = await preparar(); let finalizar!: () => void;
    p.principal.close.mockImplementation(() => new Promise<void>(resolve => { finalizar = resolve; }));
    const cierre = p.transporte.cerrarOrdenado();
    await Promise.resolve();
    expect(p.sesion.controlador.signal.aborted).toBe(false); expect(p.broker.close).not.toHaveBeenCalled();
    finalizar(); await cierre;
    expect(p.retry.close).toHaveBeenCalledOnce(); expect(p.publicacion.close).toHaveBeenCalledOnce(); expect(p.sesion.controlador.signal.aborted).toBe(true);
  });
});
