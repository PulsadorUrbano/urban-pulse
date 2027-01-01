import { OutboxAuditoriaService } from '../../../src/auditoria/services/outbox-auditoria.service.js';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { IncidentsService } from '../../../src/incidents/incidents.service.js';
import { GeocodificacionInversaService } from '../../../src/incidents/services/geocodificacion-inversa.service.js';
import { PrismaService } from '../../../src/prisma/prisma.service.js';
import { crearGeocodificadorInversoFalso } from './geocodificador-inverso.fake.js';
import { crearPrismaIncidenciasFake } from './prisma-incidencias.fake.js';

const propietario = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const actor = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const operador = { id: actor, role: 'admin', ciudadanoId: null } as const;

describe('Asignación manual de prioridad', () => {
  it('encadena prioridad manual y automática conservando before y operaciones con igual valor', async () => {
    const fake = crearPrismaIncidenciasFake();
    const servicioLocal = new IncidentsService(
      fake.prisma,
      crearGeocodificadorInversoFalso(),
      new OutboxAuditoriaService(),
    );
    const creada = await servicioLocal.create(
      {
        title: 'Farola apagada',
        civicId: propietario,
        latitude: 0,
        longitude: 0,
      },
      { id: propietario, role: 'civic', ciudadanoId: propietario },
    );
    await servicioLocal.cambiarEstado(
      creada.id,
      { status: 'validated', cause: 'Validada' },
      operador,
    );
    await servicioLocal.cambiarPrioridad(
      creada.id,
      { priority: 'medium', cause: 'Manual' },
      operador,
    );
    await servicioLocal.cambiarPrioridadAutomatica(creada.id, {
      priority: 'medium',
      cause: 'Automática',
    });
    expect(fake.eventos.map((fila) => fila.versionIncidencia)).toEqual([
      1n,
      2n,
      3n,
      4n,
    ]);
    expect(fake.eventos[2].evento).toMatchObject({
      action: 'incident.priority_changed',
      actor: { type: 'user', id: actor, role: 'admin' },
      changes: { priority: { before: 'low', after: 'medium' } },
    });
    expect(fake.eventos[3].evento).toMatchObject({
      actor: { type: 'service', id: 'backend.priority' },
      changes: { priority: { before: 'medium', after: 'medium' } },
    });
    expect(fake.cambiosPrioridad).toHaveLength(2);
  });
  let modulo: TestingModule;
  let servicio: IncidentsService;

  beforeEach(async () => {
    const prisma = crearPrismaIncidenciasFake();
    modulo = await Test.createTestingModule({
      providers: [
        IncidentsService,
        OutboxAuditoriaService,
        { provide: PrismaService, useValue: prisma.prisma },
        {
          provide: GeocodificacionInversaService,
          useValue: crearGeocodificadorInversoFalso(),
        },
      ],
    }).compile();
    servicio = modulo.get(IncidentsService);
  });

  afterEach(async () => {
    await modulo.close();
  });

  async function crearValidada() {
    const creada = await servicio.create(
      {
        category: 'Iluminación',
        latitude: 36.72,
        longitude: -4.42,
        title: 'Farola apagada',
        civicId: propietario,
      },
      { id: propietario, role: 'civic', ciudadanoId: propietario },
    );
    return servicio.cambiarEstado(
      creada.id,
      { status: 'validated', cause: 'Reporte confirmado' },
      { id: actor, role: 'admin', ciudadanoId: null },
    );
  }

  it('inicia low y persiste cada asignación con su historial', async () => {
    const validada = await crearValidada();
    for (const priority of ['low', 'medium', 'high'] as const) {
      await servicio.cambiarPrioridad(
        validada.id,
        { priority, cause: `Motivo ${priority}` },
        operador,
      );
    }
    await expect(
      servicio.findOne(validada.id, operador),
    ).resolves.toMatchObject({
      status: 'validated',
      priority: 'high',
    });
    await expect(
      servicio.consultarCambiosPrioridad(validada.id),
    ).resolves.toMatchObject([
      {
        nuevaPrioridad: 'low',
        motivo: 'Motivo low',
        actorId: actor,
        esManual: true,
      },
      {
        nuevaPrioridad: 'medium',
        motivo: 'Motivo medium',
        actorId: actor,
        esManual: true,
      },
      {
        nuevaPrioridad: 'high',
        motivo: 'Motivo high',
        actorId: actor,
        esManual: true,
      },
    ]);
  });

  it('registra una decisión automática sin usuario y sin marcarla como manual', async () => {
    const validada = await crearValidada();
    await servicio.cambiarPrioridadAutomatica(validada.id, {
      priority: 'high',
      cause: 'Clasificación automática',
    });

    await expect(
      servicio.consultarCambiosPrioridad(validada.id),
    ).resolves.toMatchObject([
      {
        nuevaPrioridad: 'high',
        actorId: null,
        esManual: false,
      },
    ]);
  });

  it.each(['reported', 'rejected'] as const)(
    'bloquea una incidencia en estado %s',
    async (status) => {
      const creada = await servicio.create(
        {
          category: 'Iluminación',
          latitude: 36.72,
          longitude: -4.42,
          title: 'Banco roto',
          civicId: propietario,
        },
        { id: propietario, role: 'civic', ciudadanoId: propietario },
      );
      if (status === 'rejected') {
        await servicio.cambiarEstado(
          creada.id,
          { status, cause: 'Duplicada' },
          { id: actor, role: 'admin', ciudadanoId: null },
        );
      }
      await expect(
        servicio.cambiarPrioridad(
          creada.id,
          { priority: 'high', cause: 'Revisada' },
          operador,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(
        servicio.consultarCambiosPrioridad(creada.id),
      ).resolves.toEqual([]);
    },
  );

  it('devuelve 404 si la incidencia no existe', async () => {
    await expect(
      servicio.cambiarPrioridad(
        propietario,
        { priority: 'high', cause: 'Revisada' },
        operador,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rechaza un motivo vacío sin escribir prioridad ni historial', async () => {
    const creada = await crearValidada();
    await expect(
      servicio.cambiarPrioridad(
        creada.id,
        { priority: 'high', cause: '   ' },
        operador,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(servicio.findOne(creada.id, operador)).resolves.toMatchObject(
      creada,
    );
    await expect(
      servicio.consultarCambiosPrioridad(creada.id),
    ).resolves.toEqual([]);
  });

  it('no pierde dos decisiones de prioridad sobre una incidencia validada', async () => {
    const creada = await crearValidada();
    await Promise.all(
      (['medium', 'high'] as const).map((priority) =>
        servicio.cambiarPrioridad(
          creada.id,
          { priority, cause: 'Revisada' },
          operador,
        ),
      ),
    );
    await expect(
      servicio.consultarCambiosPrioridad(creada.id),
    ).resolves.toHaveLength(2);
  });
});
