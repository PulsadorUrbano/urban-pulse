import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ColasMetricasService } from "../../src/observabilidad/colas-metricas.service.js";
import { ObservabilidadService } from "../../src/observabilidad/observabilidad.service.js";
const conectar = vi.hoisted(() => vi.fn());
vi.mock("amqplib", () => ({ connect: conectar }));
afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});
function preparar() {
  const canal = Object.assign(new EventEmitter(), {
    checkQueue: vi.fn().mockResolvedValue({ messageCount: 3 }),
    close: vi.fn().mockResolvedValue(undefined),
  });
  const conexion = Object.assign(new EventEmitter(), {
    createChannel: vi.fn().mockResolvedValue(canal),
    close: vi.fn().mockResolvedValue(undefined),
  });
  conectar.mockResolvedValue(conexion);
  const observabilidad = new ObservabilidadService({
    habilitado: true,
    token: "",
  });
  return {
    canal,
    conexion,
    observabilidad,
    servicio: new ColasMetricasService(observabilidad, "amqp://aislada/audit"),
  };
}
describe("Inspección pasiva de colas", () => {
  it("solo consulta ready de las tres colas, cierra y retira muestras si falta una", async () => {
    vi.useFakeTimers();
    const p = preparar();
    p.servicio.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(0);
    expect(p.canal.checkQueue.mock.calls.map((llamada) => llamada[0])).toEqual([
      "urbanpulse.audit.events",
      "urbanpulse.audit.retry",
      "urbanpulse.audit.failed",
    ]);
    expect(await p.observabilidad.registro.metrics()).toContain(
      'queue_ready{cola="failed"} 3',
    );
    expect(p.conexion.close).toHaveBeenCalled();
    p.canal.checkQueue.mockRejectedValue(new Error("COLA_AUSENTE"));
    await vi.advanceTimersByTimeAsync(10000);
    expect(await p.observabilidad.registro.metrics()).not.toContain(
      "queue_ready{",
    );
    await p.servicio.onModuleDestroy();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("cancela una apertura pendiente y cierra también la conexión tardía", async () => {
    vi.useFakeTimers();
    const p = preparar();
    let abrir!: (valor: typeof p.conexion) => void;
    conectar.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          abrir = resolve;
        }),
    );
    p.servicio.onApplicationBootstrap();
    const señal = conectar.mock.calls[0]![1].signal as AbortSignal;
    await p.servicio.onModuleDestroy();
    expect(señal.aborted).toBe(true);
    abrir(p.conexion);
    await vi.advanceTimersByTimeAsync(0);
    expect(p.conexion.close).toHaveBeenCalled();
    expect(p.canal.checkQueue).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("timeout cancela inspección sin respuesta y puede muestrear después", async () => {
    vi.useFakeTimers();
    const p = preparar();
    p.canal.checkQueue.mockImplementationOnce(
      () => new Promise(() => undefined),
    );
    p.servicio.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(2000);
    expect(await p.observabilidad.registro.metrics()).toContain(
      'collection_success{fuente="amqp"} 0',
    );
    await vi.advanceTimersByTimeAsync(10000);
    expect(await p.observabilidad.registro.metrics()).toContain(
      'queue_ready{cola="events"} 3',
    );
    await p.servicio.onModuleDestroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});
