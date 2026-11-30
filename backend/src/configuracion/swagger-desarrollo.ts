import type { OpenAPIObject } from '@nestjs/swagger';
import { esModoDesarrollo } from './modo-desarrollo.js';

export function configurarSwaggerDesarrollo(documento: OpenAPIObject): void {
  if (!esModoDesarrollo()) return;
  documento.info.description = `${documento.info.description ?? ''}\n\nDEV_MODE activo: acceso sin JWT, rol ni propiedad. Se utiliza el administrador de desarrollo para auditoría y el ciudadano de desarrollo para crear incidencias. Las escrituras son reales.`;
  documento.security = [];
  if (documento.components) delete documento.components.securitySchemes;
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
      if (operacion) operacion.security = [];
    }
  }
}
