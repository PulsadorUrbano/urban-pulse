import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { ObservabilidadService } from "./observabilidad.service.js";

interface Peticion extends IncomingMessage {
  originalUrl?: string;
  correlationId?: string;
}

@Injectable()
export class ConsultasMiddleware {
  constructor(
    @Inject(ObservabilidadService)
    private readonly observabilidad: ObservabilidadService,
  ) {}
  use(
    peticion: Peticion,
    respuesta: ServerResponse,
    siguiente: () => void,
  ): void {
    const ruta = (peticion.originalUrl ?? peticion.url ?? "")
      .split("?")[0]!
      .replace(/\/$/, "")
      .toLowerCase();
    const prefijo = "/internal/audit/";
    const tipo =
      ruta === prefijo + "events"
        ? "listado"
        : ruta === prefijo + "statistics"
          ? "estadisticas"
          : /^\/internal\/audit\/events\/[^/]+\/?$/.test(ruta)
            ? "detalle"
            : undefined;
    if (peticion.method !== "GET" || !tipo) {
      siguiente();
      return;
    }
    peticion.correlationId ??= randomUUID();
    const inicio = performance.now();
    const terminar = () => {
      respuesta.off("finish", terminar);
      respuesta.off("close", terminar);
      this.observabilidad.consulta(
        tipo,
        respuesta.writableFinished ? String(respuesta.statusCode) : "abortada",
        (performance.now() - inicio) / 1000,
        peticion.correlationId!,
      );
    };
    respuesta.once("finish", terminar);
    respuesta.once("close", terminar);
    siguiente();
  }
}
