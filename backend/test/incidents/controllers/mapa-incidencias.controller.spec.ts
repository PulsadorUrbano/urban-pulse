import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { MapaIncidenciasController } from '../../../src/incidents/controllers/mapa-incidencias.controller.js';
import { JwtAuthGuard } from '../../../src/auth/jwt-auth.guard.js';
import { AccesoIncidenciasGuard } from '../../../src/incidents/guards/acceso-incidencias.guard.js';

describe('Ruta y protección del mapa municipal', () => {
  it('declara la ruta estática incidents/map', () => {
    expect(Reflect.getMetadata(PATH_METADATA, MapaIncidenciasController)).toBe(
      'incidents',
    );
    expect(
      Reflect.getMetadata(
        PATH_METADATA,
        Object.getOwnPropertyDescriptor(
          MapaIncidenciasController.prototype,
          'consultar',
        )?.value,
      ),
    ).toBe('map');
  });

  it('exige JWT y autorización municipal o ciudadana vinculada', () => {
    const ruta = Object.getOwnPropertyDescriptor(
      MapaIncidenciasController.prototype,
      'consultar',
    )?.value;
    expect(Reflect.getMetadata(GUARDS_METADATA, ruta)).toEqual([
      JwtAuthGuard,
      AccesoIncidenciasGuard,
    ]);
    expect(Reflect.getMetadata('rolesIncidencias', ruta)).toEqual([
      'admin',
      'administrative',
      'analyst',
      'department',
      'team',
      'technician',
      'civic',
    ]);
  });
});
