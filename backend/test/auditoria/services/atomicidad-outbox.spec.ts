import { ServiceUnavailableException } from '@nestjs/common';
import { OutboxAuditoriaService } from '../../../src/auditoria/services/outbox-auditoria.service.js';
import { IncidentsService } from '../../../src/incidents/incidents.service.js';
import { crearGeocodificadorInversoFalso } from '../../incidents/services/geocodificador-inverso.fake.js';
import { crearPrismaIncidenciasFake } from '../../incidents/services/prisma-incidencias.fake.js';

const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ciudadano = { id, role: 'civic', ciudadanoId: id } as const;
const operador = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  role: 'admin',
  ciudadanoId: null,
} as const;
const entrada = {
  civicId: id,
  title: 'Farola apagada',
  latitude: 0,
  longitude: 0,
};

describe('Atomicidad observable con un doble que revierte la transacción', () => {
  it('un fallo de outbox revierte alta, ubicación, historial y contador', async () => {
    const fake = crearPrismaIncidenciasFake({
      falloCrearEvento: new Error('Outbox no disponible'),
    });
    const servicio = new IncidentsService(
      fake.prisma,
      crearGeocodificadorInversoFalso(),
      new OutboxAuditoriaService(),
    );
    await expect(servicio.create(entrada, ciudadano)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(fake.incidencias).toHaveLength(0);
    expect(fake.ubicaciones).toHaveLength(0);
    expect(fake.cambiosEstado).toHaveLength(0);
    expect(fake.eventos).toHaveLength(0);
  });

  it.each(['estado', 'prioridad'] as const)(
    'un fallo de outbox revierte %s e historial sin consumir versión',
    async (operacion) => {
      const opciones: { falloCrearEvento?: Error } = {};
      const fake = crearPrismaIncidenciasFake(opciones);
      const servicio = new IncidentsService(
        fake.prisma,
        crearGeocodificadorInversoFalso(),
        new OutboxAuditoriaService(),
      );
      const creada = await servicio.create(entrada, ciudadano);
      if (operacion === 'prioridad')
        await servicio.cambiarEstado(
          creada.id,
          { status: 'validated', cause: 'Validada' },
          operador,
        );
      const anteriores = structuredClone({
        incidencias: fake.incidencias,
        eventos: fake.eventos,
        estados: fake.cambiosEstado,
        prioridades: fake.cambiosPrioridad,
      });
      opciones.falloCrearEvento = new Error('Outbox no disponible');
      await expect(
        operacion === 'estado'
          ? servicio.cambiarEstado(
              creada.id,
              { status: 'validated', cause: 'Validada' },
              operador,
            )
          : servicio.cambiarPrioridad(
              creada.id,
              { priority: 'high', cause: 'Urgente' },
              operador,
            ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(fake.incidencias).toEqual(anteriores.incidencias);
      expect(fake.eventos).toEqual(anteriores.eventos);
      expect(fake.cambiosEstado).toEqual(anteriores.estados);
      expect(fake.cambiosPrioridad).toEqual(anteriores.prioridades);
    },
  );

  it('la primera operación sobre una incidencia antigua empieza en 1 y un rechazo no consume versión', async () => {
    const fake = crearPrismaIncidenciasFake();
    const servicio = new IncidentsService(
      fake.prisma,
      crearGeocodificadorInversoFalso(),
      new OutboxAuditoriaService(),
    );
    const creada = await servicio.create(entrada, ciudadano);
    fake.eventos.splice(0);
    fake.incidencias[0].versionAuditoria = 0n;
    await expect(
      servicio.cambiarEstado(
        creada.id,
        { status: 'resolved', cause: 'Inválido' },
        operador,
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(fake.incidencias[0].versionAuditoria).toBe(0n);
    expect(fake.eventos).toHaveLength(0);
    await servicio.cambiarEstado(
      creada.id,
      { status: 'validated', cause: 'Validada' },
      operador,
    );
    expect(fake.eventos[0]).toMatchObject({
      versionIncidencia: 1n,
      evento: { action: 'incident.status_changed', incidentVersion: 1 },
    });
  });

  it('conserva un solo evento confirmado al conciliar una respuesta perdida de alta', async () => {
    const fake = crearPrismaIncidenciasFake({
      falloCommitDespuesDeGuardar: new Error('Respuesta perdida'),
    });
    const servicio = new IncidentsService(
      fake.prisma,
      crearGeocodificadorInversoFalso(),
      new OutboxAuditoriaService(),
    );
    const creada = await servicio.create(entrada, ciudadano);
    expect(fake.eventos).toHaveLength(1);
    expect(fake.eventos[0].incidenciaId).toBe(creada.id);
    expect(fake.incidencias[0].versionAuditoria).toBe(1n);
  });

  it('revierte el incremento y el historial al agotar el entero seguro', async () => {
    const fake = crearPrismaIncidenciasFake();
    const servicio = new IncidentsService(
      fake.prisma,
      crearGeocodificadorInversoFalso(),
      new OutboxAuditoriaService(),
    );
    const creada = await servicio.create(entrada, ciudadano);
    fake.incidencias[0].versionAuditoria = 9007199254740991n;
    await expect(
      servicio.cambiarEstado(
        creada.id,
        { status: 'validated', cause: 'Validada' },
        operador,
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fake.incidencias[0]).toMatchObject({
      status: 'reported',
      versionAuditoria: 9007199254740991n,
    });
    expect(fake.eventos).toHaveLength(1);
    expect(fake.cambiosEstado).toHaveLength(1);
  });

  it('rechaza un actor ajeno antes del alta sin generar escrituras', async () => {
    const fake = crearPrismaIncidenciasFake();
    const servicio = new IncidentsService(
      fake.prisma,
      crearGeocodificadorInversoFalso(),
      new OutboxAuditoriaService(),
    );
    await expect(
      servicio.create(entrada, { ...ciudadano, id: operador.id }),
    ).rejects.toMatchObject({ status: 403 });
    expect(fake.incidencias).toHaveLength(0);
    expect(fake.eventos).toHaveLength(0);
  });
});
