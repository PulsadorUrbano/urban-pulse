import type { IncidentModel } from '../generated/prisma/models.js';
import type { UsuarioIncidencias } from './types/usuario-incidencias.js';

/** Indica si el personal municipal puede consultar la incidencia por su ámbito actual. */
export function tieneAmbitoMunicipal(
  usuario: UsuarioIncidencias,
  incidencia: Pick<IncidentModel, 'departmentId' | 'teamId'>,
): boolean {
  switch (usuario.role) {
    case 'admin':
    case 'administrative':
      return true;
    case 'department':
      return (
        !!usuario.departamentoId &&
        incidencia.departmentId === usuario.departamentoId
      );
    case 'team':
    case 'technician':
      return !!incidencia.teamId && incidencia.teamId === usuario.equipoId;
    default:
      return false;
  }
}
