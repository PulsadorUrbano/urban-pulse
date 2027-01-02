import {
  Catch,
  HttpException,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';

const ERRORS: Record<number, readonly [string, string]> = {
  400: ['AUDIT_INVALID_QUERY', 'Consulta de auditoría no válida.'],
  401: ['AUDIT_UNAUTHENTICATED', 'Autenticación de auditoría requerida.'],
  403: ['AUDIT_FORBIDDEN', 'Acceso a auditoría no permitido.'],
  404: ['AUDIT_EVENT_NOT_FOUND', 'Evento de auditoría no encontrado.'],
  503: ['AUDIT_UNAVAILABLE', 'Auditoría no disponible temporalmente.'],
};
export function errorBody(statusValue: number, correlationId: string) {
  const [code, message] = ERRORS[statusValue] ?? ERRORS[503];
  return {
    statusCode: statusValue in ERRORS ? statusValue : 503,
    code,
    message,
    correlationId,
  };
}
export interface QueryRequest {
  originalUrl: string;
  headers: Record<string, string | string[] | undefined>;
  rawHeaders: string[];
  correlationId?: string;
}
export function correlation(request: QueryRequest): string {
  return (request.correlationId ??= randomUUID());
}
@Catch()
export class AuditErrorsFilter implements ExceptionFilter {
  catch(error: unknown, context: ArgumentsHost): void {
    const http = context.switchToHttp();
    const request = http.getRequest<QueryRequest>();
    const response = http.getResponse<{
      setHeader(nameValue: string, value: string): void;
      status(statusValue: number): { json(body: unknown): void };
    }>();
    const statusValue =
      error instanceof HttpException ? error.getStatus() : 503;
    const body = errorBody(statusValue, correlation(request));
    response.setHeader('Cache-Control', 'no-store');
    response.status(body.statusCode).json(body);
  }
}
