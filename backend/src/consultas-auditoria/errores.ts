import {
  Catch,
  HttpException,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';

const ERRORES: Record<number, readonly [string, string]> = {
  400: ['AUDIT_INVALID_QUERY', 'Consulta de auditoría no válida.'],
  401: ['AUDIT_UNAUTHENTICATED', 'Autenticación de auditoría requerida.'],
  403: ['AUDIT_FORBIDDEN', 'Acceso a auditoría no permitido.'],
  404: ['AUDIT_EVENT_NOT_FOUND', 'Evento de auditoría no encontrado.'],
  503: ['AUDIT_UNAVAILABLE', 'Auditoría no disponible temporalmente.'],
};
export function cuerpoError(estado: number, correlationId: string) {
  const [code, message] = ERRORES[estado] ?? ERRORES[503];
  return {
    statusCode: estado in ERRORES ? estado : 503,
    code,
    message,
    correlationId,
  };
}
export interface PeticionConsulta {
  originalUrl: string;
  headers: Record<string, string | string[] | undefined>;
  rawHeaders: string[];
  correlationId?: string;
}
export function correlacion(peticion: PeticionConsulta): string {
  return (peticion.correlationId ??= randomUUID());
}
@Catch()
export class ErroresAuditoriaFilter implements ExceptionFilter {
  catch(error: unknown, contexto: ArgumentsHost): void {
    const http = contexto.switchToHttp();
    const peticion = http.getRequest<PeticionConsulta>();
    const respuesta = http.getResponse<{
      setHeader(nombre: string, valor: string): void;
      status(estado: number): { json(cuerpo: unknown): void };
    }>();
    const estado = error instanceof HttpException ? error.getStatus() : 503;
    const cuerpo = cuerpoError(estado, correlacion(peticion));
    respuesta.setHeader('Cache-Control', 'no-store');
    respuesta.status(cuerpo.statusCode).json(cuerpo);
  }
}
