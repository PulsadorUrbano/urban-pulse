import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { JwtAuthGuard } from '../../../src/auth/jwt-auth.guard.js';
import { CandidatosDuplicadosController } from '../../../src/incidents/controllers/candidatos-duplicados.controller.js';
import { AccesoIncidenciasGuard } from '../../../src/incidents/guards/acceso-incidencias.guard.js';
import { IncidentsController } from '../../../src/incidents/incidents.controller.js';
import { IncidentsModule } from '../../../src/incidents/incidents.module.js';

describe('CandidatosDuplicadosController', () => {
  const manejador = Object.getOwnPropertyDescriptor(
    CandidatosDuplicadosController.prototype,
    'consultar',
  )!.value as object;

  it('solo permite admin y administrative autenticados', () => {
    expect(Reflect.getMetadata('rolesIncidencias', manejador)).toEqual([
      'admin',
      'administrative',
    ]);
    expect(Reflect.getMetadata(GUARDS_METADATA, manejador)).toEqual([
      JwtAuthGuard,
      AccesoIncidenciasGuard,
    ]);
  });

  it('se registra antes que GET /incidents/:id para que no capture su ruta', () => {
    const controladores = Reflect.getMetadata(
      'controllers',
      IncidentsModule,
    ) as unknown[];
    expect(controladores.indexOf(CandidatosDuplicadosController)).toBeLessThan(
      controladores.indexOf(IncidentsController),
    );
  });
});
