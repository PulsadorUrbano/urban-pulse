import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { AUTENTICACION_REAL } from '../../../src/auth/autenticacion-real.js';
import { JwtAuthGuard } from '../../../src/auth/jwt-auth.guard.js';
import { AgrupacionController } from '../../../src/incidents/controllers/agrupacion.controller.js';
import { AccesoIncidenciasGuard } from '../../../src/incidents/guards/acceso-incidencias.guard.js';

const leer = (clave: string, metodo: keyof AgrupacionController): unknown =>
  Reflect.getMetadata(
    clave,
    Object.getOwnPropertyDescriptor(AgrupacionController.prototype, metodo)!
      .value as object,
  );

describe('Permisos de la agrupación', () => {
  it('exige autenticación en todas las rutas', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, AgrupacionController)).toEqual([
      JwtAuthGuard,
      AccesoIncidenciasGuard,
    ]);
  });

  it.each(['unir', 'separar'] as const)(
    '%s exige admin o administrative, también en DEV_MODE',
    (metodo) => {
      expect(leer('rolesIncidencias', metodo)).toEqual([
        'admin',
        'administrative',
      ]);
      expect(leer(AUTENTICACION_REAL, metodo)).toBe(true);
    },
  );

  it('no permite a la ciudadanía consultar las hijas', () => {
    expect(leer('rolesIncidencias', 'listarHijas')).not.toContain('civic');
  });
});
