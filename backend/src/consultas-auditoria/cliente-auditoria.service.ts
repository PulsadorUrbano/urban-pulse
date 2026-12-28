import {
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  configurarConsultas,
  type ConfiguracionConsultas,
} from './configuracion.js';
import { cuerpoError } from './errores.js';
import {
  validarDetalle,
  validarListado,
  validarEstadisticas,
} from './respuestas.js';
import { estadisticas } from './validacion.js';

@Injectable()
export class ClienteAuditoriaService {
  readonly configuracion: ConfiguracionConsultas;
  constructor(config: ConfigService) {
    this.configuracion = configurarConsultas(
      Object.fromEntries(
        [
          'AUDIT_QUERY_ENABLED',
          'AUDIT_INTERNAL_TOKEN',
          'AUDIT_SERVICE_URL',
          'AUDIT_INTERNAL_ALLOW_HTTP',
          'JWT_SECRET',
        ].map((clave) => [clave, config.get<string>(clave)]),
      ),
    );
  }
  async consultar(
    ruta: string,
    parametros: URLSearchParams,
    correlationId: string,
  ): Promise<unknown> {
    if (!this.configuracion.habilitado) throw new ServiceUnavailableException();
    const url = new URL('/internal/audit/' + ruta, this.configuracion.url);
    url.search = parametros.toString();
    try {
      const respuesta = await fetch(url, {
        redirect: 'error',
        signal: AbortSignal.timeout(3000),
        headers: {
          authorization: 'Bearer ' + this.configuracion.token,
          'x-correlation-id': correlationId,
        },
      });
      const lector = respuesta.body?.getReader();
      if (!lector) throw new Error();
      let total = 0;
      const partes: Uint8Array[] = [];
      try {
        for (;;) {
          const { done, value } = await lector.read();
          if (done) break;
          total += value.byteLength;
          if (total > 1024 * 1024) throw new Error();
          partes.push(value);
        }
      } finally {
        await lector.cancel().catch(() => undefined);
      }
      const cuerpo: unknown = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(partes)),
      );
      if (!respuesta.ok) {
        if (
          (respuesta.status === 400 || respuesta.status === 404) &&
          cuerpo !== null &&
          typeof cuerpo === 'object' &&
          'code' in cuerpo &&
          cuerpo.code === cuerpoError(respuesta.status, correlationId).code
        )
          throw new HttpException(
            cuerpoError(respuesta.status, correlationId),
            respuesta.status,
          );
        throw new Error();
      }
      if (ruta === 'events')
        return validarListado(cuerpo, Number(parametros.get('limit') ?? 20));
      if (ruta.startsWith('events/')) {
        const detalle = validarDetalle(cuerpo);
        if (detalle.eventId !== ruta.slice(7)) throw new Error();
        return detalle;
      }
      return validarEstadisticas(
        cuerpo,
        estadisticas('/?' + parametros.toString()),
      );
    } catch (error) {
      if (
        error instanceof HttpException &&
        [400, 404].includes(error.getStatus())
      )
        throw error;
      throw new ServiceUnavailableException();
    }
  }
}
