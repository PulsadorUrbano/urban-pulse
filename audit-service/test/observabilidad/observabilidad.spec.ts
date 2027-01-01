import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { afterEach, describe, expect, it, vi } from "vitest";
import { register } from "prom-client";
import { EventEmitter } from "node:events";
import type { IncomingMessage, ServerResponse } from "node:http";
import { configurarMetricas } from "../../src/observabilidad/configuracion.js";
import { ObservabilidadService } from "../../src/observabilidad/observabilidad.service.js";
import { MetricasController } from "../../src/observabilidad/metricas.controller.js";
import { ConsultasMiddleware } from "../../src/observabilidad/consultas.middleware.js";
import { MuestreoService } from "../../src/observabilidad/muestreo.service.js";

const token = Buffer.alloc(32, 7).toString("base64url");
const id = "11111111-1111-4111-8111-111111111111";
function crear(habilitado = true) {
  return new ObservabilidadService({ habilitado, token });
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("Configuración y exportación privada", () => {
  it("desactivada no exige secretos y rechaza activación ambigua", () => {
    expect(configurarMetricas({ AUDIT_METRICS_TOKEN: "ignorado" })).toEqual({
      habilitado: false,
      token: "",
    });
    expect(() => configurarMetricas({ AUDIT_METRICS_ENABLED: "1" })).toThrow(
      "AUDIT_METRICS_ENABLED",
    );
  });
  it("exige secreto canónico e independiente sin incluirlo en errores", () => {
    expect(
      configurarMetricas({
        AUDIT_METRICS_ENABLED: "true",
        AUDIT_METRICS_TOKEN: token,
      }),
    ).toEqual({ habilitado: true, token });
    for (const valor of ["", "secreto-centinela", token.slice(0, -1) + "z"]) {
      expect(() =>
        configurarMetricas({
          AUDIT_METRICS_ENABLED: "true",
          AUDIT_METRICS_TOKEN: valor,
        }),
      ).toThrow("AUDIT_METRICS_TOKEN");
    }
    for (const clave of [
      "JWT_SECRET",
      "AUDIT_INTERNAL_TOKEN",
      "AUDIT_CURSOR_SECRET",
      "NOTIFICATIONS_INTERNAL_TOKEN",
    ]) {
      expect(() =>
        configurarMetricas({
          AUDIT_METRICS_ENABLED: "true",
          AUDIT_METRICS_TOKEN: token,
          [clave]: token,
        }),
      ).toThrow("independiente");
    }
  });
  it("admite un token de notificaciones distinto y mantiene secretos fuera del error", () => {
    expect(
      configurarMetricas({
        AUDIT_METRICS_ENABLED: "true",
        AUDIT_METRICS_TOKEN: token,
        NOTIFICATIONS_INTERNAL_TOKEN: Buffer.alloc(32, 8).toString("base64url"),
      }),
    ).toEqual({ habilitado: true, token });
    expect(() =>
      configurarMetricas({
        AUDIT_METRICS_ENABLED: "true",
        AUDIT_METRICS_TOKEN: token,
        NOTIFICATIONS_INTERNAL_TOKEN: token,
      }),
    ).toThrow(
      new Error(
        "AUDIT_METRICS_TOKEN debe ser independiente de los otros secretos.",
      ),
    );
    expect(
      configurarMetricas({
        AUDIT_METRICS_ENABLED: "false",
        AUDIT_METRICS_TOKEN: token,
        NOTIFICATIONS_INTERNAL_TOKEN: token,
      }),
    ).toEqual({ habilitado: false, token: "" });
  });
  it.each(["ausente", "incorrecto", "duplicado", "jwt"])(
    "rechaza Bearer %s sin cuerpo de métricas",
    async (caso) => {
      const controlador = new MetricasController(crear());
      const authorization =
        caso === "incorrecto"
          ? "Bearer incorrecto"
          : caso === "jwt"
            ? "Bearer cabecera.cuerpo.firma"
            : "Bearer " + token;
      const rawHeaders =
        caso === "ausente"
          ? []
          : caso === "duplicado"
            ? ["Authorization", authorization, "authorization", authorization]
            : ["Authorization", authorization];
      const respuesta = { setHeader: vi.fn(), end: vi.fn(), statusCode: 200 };
      await controlador.consultar(
        { headers: { authorization }, rawHeaders } as IncomingMessage,
        respuesta as unknown as ServerResponse,
      );
      expect(respuesta.statusCode).toBe(401);
      expect(respuesta.end).toHaveBeenCalledWith();
      expect(respuesta.setHeader).toHaveBeenCalledWith(
        "Cache-Control",
        "no-store",
      );
    },
  );
  it("exporta el registro privado con formato Prometheus y transforma fallo en 503", async () => {
    const servicio = crear();
    const controlador = new MetricasController(servicio);
    const peticion = {
      headers: { authorization: "Bearer " + token },
      rawHeaders: ["Authorization", "Bearer " + token],
    } as IncomingMessage;
    const respuesta = { setHeader: vi.fn(), end: vi.fn(), statusCode: 200 };
    servicio.muestraSql(4, 8);
    await controlador.consultar(
      peticion,
      respuesta as unknown as ServerResponse,
    );
    expect(respuesta.end).toHaveBeenCalledWith(
      expect.stringContaining(
        'urbanpulse_audit_outbox_pending{fuente="sql"} 4',
      ),
    );
    expect(respuesta.setHeader).toHaveBeenCalledWith(
      "Content-Type",
      expect.stringContaining("text/plain"),
    );
    vi.spyOn(servicio.registro, "metrics").mockRejectedValue(
      new Error("secreto-centinela"),
    );
    await controlador.consultar(
      peticion,
      respuesta as unknown as ServerResponse,
    );
    expect(respuesta.statusCode).toBe(503);
    expect(respuesta.end).toHaveBeenLastCalledWith();
  });
});

describe("Resultados, privacidad y estado de las fuentes", () => {
  it("no contamina el registro global ni comparte contadores entre aplicaciones", async () => {
    vi.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
    const primero = crear();
    const segundo = crear();
    primero.publicacion("confirmado", { eventId: id });
    expect(await primero.registro.metrics()).toContain(
      'resultado="confirmado"} 1',
    );
    expect(await segundo.registro.metrics()).not.toContain(
      'resultado="confirmado"} 1',
    );
    expect(await register.metrics()).not.toContain("urbanpulse_audit_");
  });
  it("solo registra IDs válidos, sin cuerpos o etiquetas de entidad", async () => {
    const log = vi
      .spyOn(Logger.prototype, "log")
      .mockImplementation(() => undefined);
    const servicio = crear();
    servicio.publicacion("fallo", {
      eventId: id,
      correlationId: id,
      actorId: "privado",
      reason: "secreto-centinela",
      token,
    });
    servicio.consumo("failed", {
      eventId: "secreto-centinela",
      correlationId: "secreto-centinela",
    });
    expect(JSON.parse(log.mock.calls[0]![0] as string)).toEqual({
      etapa: "publicacion",
      resultado: "fallo",
      eventId: id,
      correlationId: id,
    });
    expect(log.mock.calls.flat().join("")).not.toContain("secreto-centinela");
    expect(log.mock.calls.flat().join("")).not.toContain(token);
    const texto = await servicio.registro.metrics();
    expect(texto).not.toContain(id);
    expect(texto).not.toContain(token);
    expect(texto).toContain('resultado="fallo"');
  });
  it("un fallo del logger no se propaga al productor o consumidor", async () => {
    vi.spyOn(Logger.prototype, "log").mockImplementation(() => {
      throw new Error("LOG_NO_DISPONIBLE");
    });
    const servicio = crear();
    expect(() => servicio.publicacion("confirmado", {})).not.toThrow();
    expect(() => servicio.consumo("insertado")).not.toThrow();
    expect(() => servicio.consulta("listado", "503", 1, id)).not.toThrow();
    const texto = await servicio.registro.metrics();
    expect(texto).toContain('resultado="confirmado"} 1');
    expect(texto).toContain('ruta="listado",estado="503"} 1');
  });
  it("desactivado conserva logs seguros pero no incrementa series", async () => {
    vi.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
    const servicio = crear(false);
    servicio.consumo("insertado");
    expect(await servicio.registro.metrics()).not.toContain(
      'resultado="insertado"',
    );
  });
  it("retira gauges tras fallo, conserva fecha anterior y recupera ceros reales", async () => {
    const servicio = crear();
    servicio.iniciarFuente("sql");
    servicio.iniciarFuente("amqp");
    servicio.muestraSql(2, 10);
    servicio.muestraColas({ events: 3, retry: 1, failed: 2 });
    expect(await servicio.registro.metrics()).toContain('cola="failed"} 2');
    servicio.falloFuente("sql");
    servicio.falloFuente("amqp");
    const fallido = await servicio.registro.metrics();
    expect(fallido).toContain(
      'urbanpulse_audit_collection_success{fuente="sql"} 0',
    );
    expect(fallido).not.toContain("urbanpulse_audit_outbox_pending{");
    expect(fallido).not.toContain("urbanpulse_audit_queue_ready{");
    expect(fallido).not.toContain(
      'urbanpulse_audit_collection_timestamp_seconds{fuente="sql"} 0',
    );
    servicio.muestraSql(0, 0);
    servicio.muestraColas({ events: 0, retry: 0, failed: 0 });
    expect(await servicio.registro.metrics()).toContain(
      'urbanpulse_audit_outbox_pending{fuente="sql"} 0',
    );
    expect(() => servicio.muestraSql(-1, 0)).toThrow("MUESTRA_INVALIDA");
    expect(() =>
      servicio.muestraColas({ events: NaN, retry: 0, failed: 0 }),
    ).toThrow("MUESTRA_INVALIDA");
  });
});

describe("Consultas HTTP completas, incluidas denegaciones y abortos", () => {
  it.each([200, 400, 401, 403, 404, 503])(
    "mide estado %s sin URL ni filtros y una sola vez",
    async (estado) => {
      const servicio = crear();
      const log = vi
        .spyOn(Logger.prototype, "log")
        .mockImplementation(() => undefined);
      const respuesta = Object.assign(new EventEmitter(), {
        writableFinished: true,
        statusCode: estado,
      });
      new ConsultasMiddleware(servicio).use(
        {
          method: "GET",
          url: "/internal/audit/events?actorId=secreto-centinela",
        } as IncomingMessage,
        respuesta as unknown as ServerResponse,
        () => undefined,
      );
      respuesta.emit("finish");
      respuesta.emit("close");
      expect(await servicio.registro.metrics()).toContain(
        `urbanpulse_audit_query_total{ruta="listado",estado="${estado}"} 1`,
      );
      expect(log).toHaveBeenCalledOnce();
      expect(log.mock.calls.flat().join("")).not.toContain("secreto-centinela");
      expect(respuesta.listenerCount("close")).toBe(0);
    },
  );
  it("cuenta aborto y omite rutas ajenas", async () => {
    vi.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
    const servicio = crear();
    const middleware = new ConsultasMiddleware(servicio);
    const respuesta = Object.assign(new EventEmitter(), {
      writableFinished: false,
      statusCode: 200,
    });
    middleware.use(
      { method: "GET", url: "/internal/audit/events/" + id } as IncomingMessage,
      respuesta as unknown as ServerResponse,
      () => undefined,
    );
    respuesta.emit("close");
    expect(await servicio.registro.metrics()).toContain(
      'ruta="detalle",estado="abortada"',
    );
    middleware.use(
      { method: "GET", url: "/internal/metrics" } as IncomingMessage,
      respuesta as unknown as ServerResponse,
      () => undefined,
    );
    expect(respuesta.listenerCount("finish")).toBe(0);
  });
});

describe("Muestreo separado del scrape", () => {
  it("no solapa, respeta espera, captura fallos y cierra sin tareas tardías", async () => {
    vi.useFakeTimers();
    const servicio = crear();
    let resolver!: () => void;
    const recoger = vi
      .fn<() => Promise<void>>()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolver = resolve;
          }),
      )
      .mockRejectedValue(new Error("SQL"));
    const cerrar = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    class Prueba extends MuestreoService {
      protected recoger = recoger;
      protected cerrar = cerrar;
    }
    const muestreo = new Prueba(servicio, "sql");
    muestreo.onApplicationBootstrap();
    muestreo.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(20000);
    expect(recoger).toHaveBeenCalledOnce();
    resolver();
    await vi.advanceTimersByTimeAsync(10000);
    expect(recoger).toHaveBeenCalledTimes(2);
    expect(await servicio.registro.metrics()).toContain(
      'collection_success{fuente="sql"} 0',
    );
    await muestreo.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(30000);
    expect(cerrar).toHaveBeenCalledOnce();
    expect(recoger).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("desactivado nunca recoge ni programa", async () => {
    vi.useFakeTimers();
    const recoger = vi.fn<() => Promise<void>>();
    class Prueba extends MuestreoService {
      protected recoger = recoger;
      protected async cerrar() {}
    }
    const muestreo = new Prueba(crear(false), "sql");
    muestreo.onApplicationBootstrap();
    await muestreo.onModuleDestroy();
    expect(recoger).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
