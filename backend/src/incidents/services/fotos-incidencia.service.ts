import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { OutboxAuditoriaService } from '../../auditoria/services/outbox-auditoria.service.js';
import type { UsuarioIncidencias } from '../types/usuario-incidencias.js';
import type { IncidentImageModel } from '../../generated/prisma/models.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { ImagenIncidencia, Incident } from '../incident.js';
import type { FotoValidada } from '../validar-fotos-incidencia.js';
import { AlmacenamientoFotosS3Service } from './almacenamiento-fotos-s3.service.js';

const LIMITE_FOTOS = 8;

@Injectable()
export class FotosIncidenciaService {
  private readonly logger = new Logger(FotosIncidenciaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly almacenamiento: AlmacenamientoFotosS3Service,
    private readonly auditoria: OutboxAuditoriaService,
  ) {}

  async subir(
    idIncidencia: string,
    usuario: UsuarioIncidencias,
    fotos: FotoValidada[],
    claveIdempotencia?: string,
  ): Promise<ImagenIncidencia[]> {
    const id = idIncidencia.toLowerCase();
    if (
      usuario.role !== 'civic' ||
      !usuario.ciudadanoId ||
      usuario.id.toLowerCase() !== usuario.ciudadanoId.toLowerCase()
    )
      throw new ForbiddenException('Se requiere el ciudadano autenticado');
    const ciudadano = usuario.ciudadanoId.toLowerCase();
    let existente: { civicId: string } | null;
    let cantidad: number;
    let repetida = false;
    const lote = claveIdempotencia
      ? { incidentId: id, idempotencyKey: claveIdempotencia }
      : undefined;
    try {
      [existente, cantidad] = await Promise.all([
        this.prisma.incident.findUnique({
          where: { id },
          select: { civicId: true },
        }),
        this.prisma.incidentImage.count({ where: { incidentId: id } }),
      ]);
      // Consultar la clave después del recuento por si otra petición acaba de confirmar el lote.
      if (existente && existente.civicId === ciudadano && lote) {
        repetida = Boolean(
          await this.prisma.incidentImage.findFirst({
            where: lote,
            select: { id: true },
          }),
        );
      }
    } catch {
      throw new ServiceUnavailableException(
        'El almacenamiento de incidencias no está disponible.',
      );
    }
    if (!existente || existente.civicId !== ciudadano)
      throw new NotFoundException('La incidencia no existe');
    if (repetida) return this.listar(id);
    if (cantidad + fotos.length > LIMITE_FOTOS)
      throw new ConflictException('La incidencia ya tiene el máximo de fotos.');

    this.almacenamiento.comprobarConfiguracion();
    const fecha = new Date();
    const filas = fotos.map((foto) => {
      const idFoto = randomUUID();
      return {
        id: idFoto,
        incidentId: id,
        objectKey: `incidents/${id}/${idFoto}.${foto.extension}`,
        mimeType: foto.mimeType,
        idempotencyKey: claveIdempotencia ?? null,
        createdAt: fecha,
      };
    });
    const intentadas: string[] = [];
    try {
      for (const [indice, fila] of filas.entries()) {
        intentadas.push(fila.objectKey);
        await this.almacenamiento.subir(
          fila.objectKey,
          fotos[indice].contenido,
          fila.mimeType,
        );
      }
    } catch (error) {
      await this.limpiar(intentadas);
      throw error;
    }

    try {
      const insertadas = await this.prisma.$transaction(async (tx) => {
        await this.auditoria.bloquear(tx, id);
        const actual = await tx.incident.findUnique({
          where: { id },
          select: { civicId: true },
        });
        if (!actual || actual.civicId !== ciudadano)
          throw new NotFoundException('La incidencia no existe');
        if (
          lote &&
          (await tx.incidentImage.findFirst({
            where: lote,
            select: { id: true },
          }))
        ) {
          return false;
        }
        const total = await tx.incidentImage.count({
          where: { incidentId: id },
        });
        if (total + filas.length > LIMITE_FOTOS)
          throw new ConflictException(
            'La incidencia ya tiene el máximo de fotos.',
          );
        const anteriores = await tx.incidentImage.findMany({
          where: { incidentId: id },
          select: { id: true },
        });
        await tx.incidentImage.createMany({ data: filas });
        await this.auditoria.registrar(
          tx,
          id,
          this.auditoria.actorUsuario(usuario),
          {
            action: 'incident.images_added',
            changes: {
              imageIds: {
                before: anteriores.map((fila) => fila.id).sort(),
                after: [
                  ...anteriores.map((fila) => fila.id),
                  ...filas.map((fila) => fila.id),
                ].sort(),
              },
            },
          },
        );
        return true;
      });
      if (!insertadas) await this.limpiar(intentadas);
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof ConflictException
      ) {
        await this.limpiar(intentadas);
        throw error;
      }
      let confirmadas: { id: string }[];
      try {
        confirmadas = await this.prisma.incidentImage.findMany({
          where: { id: { in: filas.map((fila) => fila.id) } },
          select: { id: true },
        });
      } catch {
        this.logger.error(
          `Resultado SQL incierto para fotos de incidencia ${id}; conciliación pendiente.`,
        );
        throw new ServiceUnavailableException(
          'No se pudo confirmar el registro de fotos.',
        );
      }
      if (confirmadas.length !== filas.length) {
        if (confirmadas.length === 0) await this.limpiar(intentadas);
        else
          this.logger.error(
            `Registro parcial inesperado de fotos de incidencia ${id}; conciliación pendiente.`,
          );
        throw new ServiceUnavailableException(
          'No se pudo registrar las fotos.',
        );
      }
    }
    return this.listar(id);
  }

  async listar(idIncidencia: string): Promise<ImagenIncidencia[]> {
    let filas: IncidentImageModel[];
    try {
      filas = await this.prisma.incidentImage.findMany({
        where: { incidentId: idIncidencia.toLowerCase() },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
    } catch {
      throw new ServiceUnavailableException(
        'No se pudieron consultar las fotos.',
      );
    }
    return Promise.all(
      filas.map(async (fila) => ({
        id: fila.id,
        url: await this.almacenamiento.firmarLectura(fila.objectKey),
        mimeType: fila.mimeType,
        createdAt: fila.createdAt.toISOString(),
      })),
    );
  }

  async agregarA(incidencia: Incident): Promise<Incident> {
    return { ...incidencia, images: await this.listar(incidencia.id) };
  }

  private async limpiar(claves: string[]): Promise<void> {
    for (const clave of claves) {
      try {
        await this.almacenamiento.borrar(clave);
      } catch {
        this.logger.error(
          `No se pudo limpiar el objeto ${clave}; conciliación pendiente.`,
        );
      }
    }
  }
}
