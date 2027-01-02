import type { PrismaService } from '../../../src/prisma/prisma.service.js';

type Registro = Record<string, unknown>;

interface OpcionesFalsoPrisma {
  categoriaInexistente?: boolean;
  activoInexistente?: boolean;
  falloCrearIncidencia?: Error;
  falloCrearCambioEstado?: Error;
  falloCrearCambioPrioridad?: Error;
  falloCrearEvento?: Error;
  falloCommitDespuesDeGuardar?: Error;
  falloLecturaConciliacion?: Error;
}

function objeto(valor: unknown): Registro {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    throw new Error('Argumento inesperado para el doble Prisma');
  }
  return valor as Registro;
}

function lista(valor: unknown): Registro[] {
  return Array.isArray(valor) ? valor.map(objeto) : [];
}

function clonar<T>(valor: T): T {
  return structuredClone(valor);
}

function instante(valor: unknown): number {
  if (!(valor instanceof Date)) {
    throw new Error('Fecha inesperada para el doble Prisma');
  }
  return valor.getTime();
}

export function crearPrismaIncidenciasFake(opciones: OpcionesFalsoPrisma = {}) {
  const incidencias: Registro[] = [];
  const ubicaciones: Registro[] = [];
  const cambiosEstado: Registro[] = [];
  const cambiosPrioridad: Registro[] = [];
  const cambiosAgrupacion: Registro[] = [];
  const eventos: Registro[] = [];
  const consultasIncidencias: Registro[] = [];
  let direccionActual: Registro | null = null;
  let leyendoConciliacion = false;
  let colaTransacciones = Promise.resolve();

  const incidente = {
    create: async (argumentos: unknown) => {
      if (opciones.falloCrearIncidencia) throw opciones.falloCrearIncidencia;
      const data = objeto(objeto(argumentos).data);
      const relation = (data.location ?? {}) as Registro;
      const location = relation.create ? objeto(relation.create) : null;
      const created: Registro = {
        ...data,
        status: 'reported',
        priority: 'low',
        versionAuditoria: 0n,
        departmentId: null,
        teamId: null,
        technicianId: null,
        principalId: null,
        location: null,
      };
      delete created.location;
      const inicial = data.cambiosEstado
        ? objeto(objeto(data.cambiosEstado).create)
        : null;
      delete created.cambiosEstado;
      if (inicial) cambiosEstado.push({ ...inicial, incidenciaId: data.id });
      incidencias.push(created);
      if (location) {
        const row = {
          ...location,
          incidentId: data.id,
          address: location.addressId ? clonar(direccionActual) : null,
        };
        ubicaciones.push(row);
      }
      return obtenerAgregado(String(data.id));
    },
    findUnique: async (argumentos: unknown) => {
      if (leyendoConciliacion && opciones.falloLecturaConciliacion) {
        throw opciones.falloLecturaConciliacion;
      }
      const args = objeto(argumentos);
      const id = String(objeto(args.where).id).toLowerCase();
      const incident = incidencias.find((row) => String(row.id) === id);
      if (!incident) return null;
      if (args.include) return obtenerAgregado(id);
      return clonar(incident);
    },
    findMany: async (argumentos: unknown = {}) => {
      const args = objeto(argumentos);
      consultasIncidencias.push(clonar(args));
      const where = args.where ? objeto(args.where) : {};
      let rows = incidencias.filter(
        (row) =>
          (where.principalId === undefined ||
            row.principalId === where.principalId) &&
          (where.civicId === undefined || row.civicId === where.civicId) &&
          (where.status === undefined || row.status === where.status) &&
          (where.priority === undefined || row.priority === where.priority) &&
          (where.categoryId === undefined ||
            row.categoryId === where.categoryId),
      );
      if (where.createdAt !== undefined) {
        const rango = objeto(where.createdAt);
        rows = rows.filter((row) => {
          const fecha = instante(row.createdAt);
          return (
            (rango.gte === undefined || fecha >= instante(rango.gte)) &&
            (rango.lt === undefined || fecha < instante(rango.lt))
          );
        });
      }
      if (where.OR !== undefined) {
        const condiciones = lista(where.OR);
        rows = rows.filter((row) =>
          condiciones.some((condicion) => {
            const fecha = instante(row.createdAt);
            const valorFecha = condicion.createdAt;
            if (valorFecha instanceof Date) {
              return (
                fecha === valorFecha.getTime() &&
                String(row.id) > String(objeto(condicion.id).gt)
              );
            }
            const comparacion = objeto(valorFecha);
            return comparacion.gt !== undefined
              ? fecha > instante(comparacion.gt)
              : fecha < instante(comparacion.lt);
          }),
        );
      }
      if (Array.isArray(args.orderBy)) {
        rows = [...rows].sort((left, right) => {
          const direccion =
            objeto(lista(args.orderBy)[0]).createdAt === 'asc' ? 1 : -1;
          const fecha =
            (instante(left.createdAt) - instante(right.createdAt)) * direccion;
          return fecha || String(left.id).localeCompare(String(right.id));
        });
      }
      if (typeof args.take === 'number') rows = rows.slice(0, args.take);
      return rows.map((row) => ({
        id: row.id,
        title: row.title,
        status: row.status,
        priority: row.priority,
        departmentId: row.departmentId,
        teamId: row.teamId,
        technicianId: row.technicianId,
        createdAt: row.createdAt,
        categoryId: row.categoryId,
        urbanAssetId: row.urbanAssetId,
        categoria: obtenerAgregado(String(row.id))?.categoria,
        location: obtenerAgregado(String(row.id))?.location,
      }));
    },
    update: async (argumentos: unknown) => {
      const id = String(objeto(objeto(argumentos).where).id);
      const fila = incidencias.find((row) => row.id === id);
      if (!fila) throw new Error('Incidencia ausente');
      const { versionAuditoria, ...data } = objeto(objeto(argumentos).data);
      if (versionAuditoria)
        fila.versionAuditoria = BigInt(String(fila.versionAuditoria)) + 1n;
      Object.assign(fila, data);
      return { versionAuditoria: fila.versionAuditoria };
    },
    findUniqueOrThrow: async (argumentos: unknown) => {
      const id = String(objeto(objeto(argumentos).where).id);
      const fila = obtenerAgregado(id);
      if (!fila) throw new Error('Incidencia ausente');
      return fila;
    },
    count: async (argumentos: unknown) => {
      const { principalId } = objeto(objeto(argumentos).where);
      return incidencias.filter((row) => row.principalId === principalId)
        .length;
    },
    updateMany: async (argumentos: unknown) => {
      const args = objeto(argumentos);
      const where = objeto(args.where);
      const incident = incidencias.find(
        (row) =>
          String(row.id) === String(where.id).toLowerCase() &&
          row.status === where.status,
      );
      if (!incident) return { count: 0 };
      Object.assign(incident, objeto(args.data));
      return { count: 1 };
    },
  };

  const cambioEstado = {
    create: async (argumentos: unknown) => {
      if (opciones.falloCrearCambioEstado)
        throw opciones.falloCrearCambioEstado;
      const row = clonar(objeto(objeto(argumentos).data));
      cambiosEstado.push(row);
      return clonar(row);
    },
    findMany: async (argumentos: unknown) => {
      const args = objeto(argumentos);
      const id = String(objeto(args.where).incidenciaId).toLowerCase();
      return clonar(
        cambiosEstado.filter((row) => String(row.incidenciaId) === id),
      );
    },
  };
  const cambioPrioridad = {
    create: async (argumentos: unknown) => {
      if (opciones.falloCrearCambioPrioridad) {
        throw opciones.falloCrearCambioPrioridad;
      }
      const row = clonar(objeto(objeto(argumentos).data));
      cambiosPrioridad.push(row);
      return clonar(row);
    },
    findMany: async (argumentos: unknown) => {
      const args = objeto(argumentos);
      const id = String(objeto(args.where).incidenciaId).toLowerCase();
      return clonar(
        cambiosPrioridad.filter((row) => String(row.incidenciaId) === id),
      );
    },
  };

  function obtenerAgregado(id: string): Registro | null {
    const incident = incidencias.find((row) => String(row.id) === id);
    if (!incident) return null;
    return {
      ...clonar(incident),
      _count: {
        hijas: incidencias.filter((row) => row.principalId === id).length,
        cambiosAgrupacion: cambiosAgrupacion.filter(
          (row) => row.incidenciaId === id,
        ).length,
      },
      categoria: incident.categoryId ? { name: 'Iluminación' } : null,
      location: clonar(
        ubicaciones.find((row) => String(row.incidentId) === id) ?? null,
      ),
    };
  }

  const fake = {
    $executeRaw: async () => 0,
    $queryRaw: async (_consulta: unknown, id: string) =>
      incidencias.filter((row) => row.id === id).map((row) => ({ id: row.id })),
    eventoOutboxAuditoria: {
      create: async (argumentos: unknown) => {
        if (opciones.falloCrearEvento) throw opciones.falloCrearEvento;
        const fila = clonar(objeto(objeto(argumentos).data));
        eventos.push(fila);
        return fila;
      },
    },
    incident: incidente,
    address: {
      upsert: async (argumentos: unknown) => {
        const data = objeto(objeto(argumentos).create);
        direccionActual = {
          id: '10000000-0000-4000-8000-000000000099',
          ...data,
        };
        return clonar(direccionActual);
      },
    },
    category: {
      findUnique: async () =>
        opciones.categoriaInexistente
          ? null
          : {
              id: '10000000-0000-4000-8000-000000000001',
              name: 'Iluminación',
              isActive: true,
            },
      upsert: async () => ({
        id: '10000000-0000-4000-8000-000000000001',
        name: 'Iluminación',
      }),
    },
    urbanAsset: {
      findUnique: async () =>
        opciones.activoInexistente ? null : { id: 'activo' },
    },
    cambioEstado,
    cambioPrioridad,
    cambioAgrupacion: {
      create: async (argumentos: unknown) => {
        const fila = clonar(objeto(objeto(argumentos).data));
        cambiosAgrupacion.push(fila);
        return fila;
      },
    },
    $transaction: async <T>(callback: (tx: PrismaService) => Promise<T>) => {
      const anterior = colaTransacciones;
      let liberar = () => {};
      colaTransacciones = new Promise<void>((resolve) => {
        liberar = resolve;
      });
      await anterior;
      const snapshot = clonar({
        incidencias,
        ubicaciones,
        cambiosEstado,
        cambiosPrioridad,
        cambiosAgrupacion,
        eventos,
      });
      try {
        const result = await callback(fake as unknown as PrismaService);
        if (opciones.falloCommitDespuesDeGuardar) {
          throw opciones.falloCommitDespuesDeGuardar;
        }
        return result;
      } catch (error) {
        if (opciones.falloCommitDespuesDeGuardar !== error) {
          reemplazar(incidencias, snapshot.incidencias);
          reemplazar(ubicaciones, snapshot.ubicaciones);
          reemplazar(cambiosEstado, snapshot.cambiosEstado);
          reemplazar(cambiosPrioridad, snapshot.cambiosPrioridad);
          reemplazar(cambiosAgrupacion, snapshot.cambiosAgrupacion);
          reemplazar(eventos, snapshot.eventos);
        } else {
          leyendoConciliacion = true;
        }
        throw error;
      } finally {
        liberar();
      }
    },
  };

  function reemplazar(destino: Registro[], origen: Registro[]): void {
    destino.splice(0, destino.length, ...clonar(origen));
  }

  return {
    prisma: fake as unknown as PrismaService,
    incidencias,
    ubicaciones,
    cambiosEstado,
    cambiosPrioridad,
    cambiosAgrupacion,
    eventos,
    consultasIncidencias,
  };
}
