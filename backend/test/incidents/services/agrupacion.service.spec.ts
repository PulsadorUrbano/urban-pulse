import {
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboxAuditoriaService } from '../../../src/auditoria/services/outbox-auditoria.service.js';
import { IncidentsService } from '../../../src/incidents/incidents.service.js';
import { AgrupacionService } from '../../../src/incidents/services/agrupacion.service.js';
import type { PrismaService } from '../../../src/prisma/prisma.service.js';
import { crearGeocodificadorInversoFalso } from './geocodificador-inverso.fake.js';
import { crearPrismaIncidenciasFake } from './prisma-incidencias.fake.js';

const ciudadano = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const operador = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  role: 'admin',
  ciudadanoId: null,
} as const;
const entrada = { expectedChildVersion: 1, reason: 'Mismo problema' };

// Las reglas de unión y la concurrencia se comprueban con PostgreSQL real en verify:agrupacion.
describe('AgrupacionService', () => {
  it.each([undefined, 'false', '1'])(
    'no permite unir ni separar con INCIDENT_GROUPING_ENABLED=%s',
    async (valor) => {
      const transaccion = vi.fn();
      const servicio = new AgrupacionService(
        { $transaction: transaccion } as unknown as PrismaService,
        new OutboxAuditoriaService(),
        new ConfigService({ INCIDENT_GROUPING_ENABLED: valor }),
      );
      await expect(
        servicio.unir(
          ciudadano,
          { ...entrada, childId: operador.id, expectedVersion: 1 },
          operador,
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      await expect(
        servicio.separar(ciudadano, operador.id, entrada, operador),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(transaccion).not.toHaveBeenCalled();
    },
  );

  it('oculta las hijas de una principal fuera del ámbito', async () => {
    const servicio = new AgrupacionService(
      {
        incident: {
          findUnique: async () => ({ departmentId: ciudadano, teamId: null }),
        },
      } as unknown as PrismaService,
      new OutboxAuditoriaService(),
      new ConfigService(),
    );
    await expect(
      servicio.listarHijas(
        ciudadano,
        { limit: 20 },
        { ...operador, role: 'department', departamentoId: operador.id },
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('Peticiones repetidas o antiguas', () => {
  // Mismo estado y prioridad: ni unir ni separar generan eventos.
  async function preparar() {
    const fake = crearPrismaIncidenciasFake();
    const auditoria = new OutboxAuditoriaService();
    const incidencias = new IncidentsService(
      fake.prisma,
      crearGeocodificadorInversoFalso(),
      auditoria,
    );
    const agrupacion = new AgrupacionService(
      fake.prisma,
      auditoria,
      new ConfigService({ INCIDENT_GROUPING_ENABLED: 'true' }),
    );
    const crear = async () => {
      const { id } = await incidencias.create(
        {
          title: 'Farola apagada',
          civicId: ciudadano,
          latitude: 36.72,
          longitude: -4.42,
        },
        { id: ciudadano, role: 'civic', ciudadanoId: ciudadano },
      );
      return id;
    };
    const version = async (id: string) =>
      (await incidencias.findOne(id, operador)).version!;
    const principal = await crear();
    const hija = await crear();
    const prepararUnion = async (a = principal, b = hija) => {
      const peticion = {
        childId: b,
        expectedVersion: await version(a),
        expectedChildVersion: await version(b),
        reason: 'Mismo problema',
      };
      return () => agrupacion.unir(a, peticion, operador);
    };
    const prepararSeparacion = async () => {
      const peticion = {
        expectedChildVersion: await version(hija),
        reason: 'Problemas distintos',
      };
      return () => agrupacion.separar(principal, hija, peticion, operador);
    };
    const tipos = () => fake.cambiosAgrupacion.map(({ tipo }) => tipo);
    return {
      fake,
      principal,
      hija,
      version,
      prepararUnion,
      prepararSeparacion,
      tipos,
    };
  }

  it('rechaza una unión antigua después de separar', async () => {
    const { fake, principal, hija, tipos, ...preparada } = await preparar();
    const unir = await preparada.prepararUnion();
    const invertida = await preparada.prepararUnion(hija, principal);
    await unir();
    await (
      await preparada.prepararSeparacion()
    )();

    await expect(unir()).rejects.toBeInstanceOf(ConflictException);
    await expect(invertida()).rejects.toBeInstanceOf(ConflictException);
    expect(fake.incidencias[1].principalId).toBeNull();
    expect(tipos()).toEqual(['union', 'separacion']);
    // Con los datos recargados sí se puede volver a unir.
    await (
      await preparada.prepararUnion()
    )();
    expect(fake.incidencias[1].principalId).toBe(principal);
  });

  it('rechaza una separación antigua después de volver a unir', async () => {
    const { fake, principal, tipos, ...preparada } = await preparar();
    await (
      await preparada.prepararUnion()
    )();
    const separar = await preparada.prepararSeparacion();
    await separar();
    await (
      await preparada.prepararUnion()
    )();

    await expect(separar()).rejects.toBeInstanceOf(ConflictException);
    expect(fake.incidencias[1].principalId).toBe(principal);
    expect(tipos()).toEqual(['union', 'separacion', 'union']);
  });

  it('repetir una unión vigente no añade historial ni eventos', async () => {
    const { fake, hija, version, tipos, ...preparada } = await preparar();
    const unir = await preparada.prepararUnion();
    const primera = await unir();
    const eventos = fake.eventos.length;

    await expect(unir()).resolves.toEqual(primera);
    expect(primera.child.version).toBe(await version(hija));
    expect(tipos()).toEqual(['union']);
    expect(fake.eventos).toHaveLength(eventos);
  });
});

describe('Cascada a las hijas', () => {
  async function preparar(opciones = {}) {
    const fake = crearPrismaIncidenciasFake(opciones);
    const servicio = new IncidentsService(
      fake.prisma,
      crearGeocodificadorInversoFalso(),
      new OutboxAuditoriaService(),
    );
    const crear = () =>
      servicio.create(
        {
          title: 'Farola apagada',
          civicId: ciudadano,
          latitude: 36.72,
          longitude: -4.42,
        },
        { id: ciudadano, role: 'civic', ciudadanoId: ciudadano },
      );
    const principal = await crear();
    const hija = await crear();
    fake.incidencias[1].principalId = principal.id;
    return { fake, servicio, principal, hija };
  }

  it('propaga el estado y la prioridad con historial y evento propios', async () => {
    const { fake, servicio, principal, hija } = await preparar();
    await servicio.cambiarEstado(
      principal.id,
      { status: 'validated', cause: 'Revisada' },
      operador,
    );
    await servicio.cambiarPrioridad(
      principal.id,
      { priority: 'high', cause: 'Urgente' },
      operador,
    );

    expect(fake.incidencias).toMatchObject([
      { id: principal.id, status: 'validated', priority: 'high' },
      { id: hija.id, status: 'validated', priority: 'high' },
    ]);
    expect(fake.cambiosPrioridad).toHaveLength(2);
    expect(fake.eventos.slice(2).map(({ evento }) => evento)).toMatchObject([
      { incidentId: principal.id, action: 'incident.status_changed' },
      { incidentId: hija.id, action: 'incident.status_changed' },
      { incidentId: principal.id, action: 'incident.priority_changed' },
      { incidentId: hija.id, action: 'incident.priority_changed' },
    ]);
  });

  it('rechaza cambiar una hija por separado', async () => {
    const { fake, servicio, hija } = await preparar();
    await expect(
      servicio.cambiarEstado(
        hija.id,
        { status: 'validated', cause: 'Revisada' },
        operador,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(fake.incidencias[1].status).toBe('reported');
    expect(fake.eventos).toHaveLength(2);
  });

  it('solo revela el grupo en el detalle municipal', async () => {
    const { servicio, principal, hija } = await preparar();
    await expect(
      servicio.findOne(principal.id, operador),
    ).resolves.toMatchObject({ principalId: null, childrenCount: 1 });
    await expect(servicio.findOne(hija.id, operador)).resolves.toMatchObject({
      principalId: principal.id,
      childrenCount: 0,
      version: 1,
    });
    const propia = await servicio.findOne(hija.id, {
      id: ciudadano,
      role: 'civic',
      ciudadanoId: ciudadano,
    });
    for (const campo of ['principalId', 'childrenCount', 'version'])
      expect(propia).not.toHaveProperty(campo);
  });

  it('muestra una por grupo al personal y todas las suyas a su ciudadano', async () => {
    const { servicio, principal } = await preparar();
    const municipal = await servicio.listarPagina(10);
    expect(municipal.items.map(({ id }) => id)).toEqual([principal.id]);
    const propias = await servicio.listarPagina(10, undefined, ciudadano);
    expect(propias.items).toHaveLength(2);
  });
});
