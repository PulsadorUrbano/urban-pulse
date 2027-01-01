import { Controller, Get, Header, Inject, Req, Res } from "@nestjs/common";
import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { ObservabilidadService } from "./observabilidad.service.js";

@Controller("internal/metrics")
export class MetricasController {
  constructor(
    @Inject(ObservabilidadService)
    private readonly observabilidad: ObservabilidadService,
  ) {}
  @Get()
  @Header("Cache-Control", "no-store")
  async consultar(
    @Req() peticion: IncomingMessage,
    @Res() respuesta: ServerResponse,
  ): Promise<void> {
    respuesta.setHeader("Cache-Control", "no-store");
    const cabeceras = peticion.rawHeaders.filter(
      (_, indice) =>
        indice % 2 === 0 &&
        peticion.rawHeaders[indice]!.toLowerCase() === "authorization",
    );
    const recibida = Buffer.from(peticion.headers.authorization ?? "");
    const esperada = Buffer.from(
      "Bearer " + this.observabilidad.configuracion.token,
    );
    if (
      cabeceras.length !== 1 ||
      recibida.length !== esperada.length ||
      !timingSafeEqual(recibida, esperada)
    ) {
      respuesta.statusCode = 401;
      respuesta.end();
      return;
    }
    try {
      const cuerpo = await this.observabilidad.registro.metrics();
      respuesta.setHeader(
        "Content-Type",
        this.observabilidad.registro.contentType,
      );
      respuesta.end(cuerpo);
    } catch {
      respuesta.statusCode = 503;
      respuesta.end();
    }
  }
}
