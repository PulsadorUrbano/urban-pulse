import type { OpenAPIObject } from '@nestjs/swagger';
import { esModoDesarrollo } from './modo-desarrollo.js';

export function configurarSwaggerDesarrollo(documento: OpenAPIObject): void {
  if (!esModoDesarrollo()) return;
  documento.info.description = `${documento.info.description ?? ''}\n\nDEV_MODE activo: las consultas conservan el acceso de desarrollo. Las escrituras de incidencias, fotos y consultas de auditoría requieren JWT real y permisos vigentes. Usa Authorize con el token del usuario que realiza el cambio.`;
  documento.security = [];
  for (const ruta of Object.values(documento.paths)) {
    if (!ruta) continue;
    for (const metodo of [
      'get',
      'post',
      'put',
      'patch',
      'delete',
      'options',
      'head',
      'trace',
    ] as const) {
      const operacion = ruta[metodo];
      if (
        operacion &&
        !(
          'x-autenticacion-real' in operacion &&
          operacion['x-autenticacion-real'] === true
        )
      )
        operacion.security = [];
    }
  }
}
