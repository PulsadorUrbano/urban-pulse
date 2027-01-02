import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboxAuditoriaService } from '../../auditoria/services/outbox-auditoria.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { IncidentModel } from '../../generated/prisma/models.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { tieneAmbitoMunicipal } from '../ambito-municipal.js';
import {
  aplicarAsignacion,
  aplicarEstado,
  aplicarPrioridad,
  calcularVersion,
  exigirSinPrincipal,
  type ContextoCambio,
} from '../cambios-incidencia.js';
import type {
  ConsultaHijas,
  IncidenciaAgrupada,
  PaginaHijas,
  ResultadoAgrupacion,
  SepararIncidenciaInput,
  UnirIncidenciasInput,
} from '../types/agrupacion.js';
import type { UsuarioIncidencias } from '../types/usuario-incidencias.js';

// De menos a más avanzada. Solo con estos estados se puede ser la principal al unir.
const ESTADOS_PRINCIPAL = ['reported', 'validated', 'assigned', 'in_progress'];
const PRIORIDADES = ['low', 'medium', 'high'];

const CONTAR_CAMBIOS = {
  _count: { select: { cambiosAgrupacion: true } },
} as const;

type IncidenciaVersionada = IncidentModel & {
  _count: { cambiosAgrupacion: number };
};

const CAMPOS_RESUMEN = {
  id: true,
  title: true,
  status: true,
  priority: true,
  categoryId: true,
  principalId: true,
  createdAt: true,
  versionAuditoria: true,
  ...CONTAR_CAMBIOS,
} as const;

const CAMPOS_CONTEXTO = {
  weather: true,
  traffic: true,
  mobility: true,
  environment: true,
  demography: true,
} as const;

@Injectable()
export class AgrupacionService {
  private readonly logger = new Logger(AgrupacionService.name);
  private readonly activa: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: OutboxAuditoriaService,
    config: ConfigService,
  ) {
    this.activa =
      config.get<string>('INCIDENT_GROUPING_ENABLED')?.trim() === 'true';
  }

  /** La hija se pone al día con la principal y desde entonces sigue sus cambios. */
  unir(
    idPrincipal: string,
    entrada: UnirIncidenciasInput,
    usuario: UsuarioIncidencias,
  ): Promise<ResultadoAgrupacion> {
    const principalId = idPrincipal.toLowerCase();
    const { childId, reason } = entrada;
    return this.modificar('unir las incidencias', async (tx) => {
      if (principalId === childId)
        throw new BadRequestException(
          'Una incidencia no se puede unir consigo misma',
        );
      // Evita que A->B y B->A se esperen mutuamente. Solo serializa las uniones.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('urbanpulse.agrupacion'))`;
      const principal = await this.bloquear(tx, principalId);
      exigirSinPrincipal(principal);
      const hija = await this.bloquear(tx, childId);
      // Repetir una unión ya hecha no cambia nada.
      if (hija.principalId === principalId)
        return this.resumir(tx, principalId, childId);

      exigirVersion(principal, entrada.expectedVersion);
      exigirVersion(hija, entrada.expectedChildVersion);
      await this.comprobarUnion(tx, principal, hija);

      const contexto = {
        tx,
        auditoria: this.auditoria,
        actor: this.auditoria.actorUsuario(usuario),
      };
      await ponerAlDia(contexto, principal, hija, reason);
      await tx.incident.update({
        where: { id: childId },
        data: { principalId },
      });
      await tx.cambioAgrupacion.create({
        data: {
          incidenciaId: childId,
          principalId,
          actorId: usuario.id,
          tipo: 'union',
          motivo: reason,
        },
      });
      return this.resumir(tx, principalId, childId);
    });
  }

  /** La hija conserva el estado, la prioridad y la asignación que tenga. */
  separar(
    idPrincipal: string,
    idHija: string,
    { expectedChildVersion, reason }: SepararIncidenciaInput,
    usuario: UsuarioIncidencias,
  ): Promise<ResultadoAgrupacion> {
    const principalId = idPrincipal.toLowerCase();
    const childId = idHija.toLowerCase();
    return this.modificar('separar la incidencia', async (tx) => {
      // Siempre primero la principal, como en la cascada, para no bloquearse entre sí.
      await this.bloquear(tx, principalId);
      const hija = await this.bloquear(tx, childId);
      if (hija.principalId !== principalId)
        throw new ConflictException(
          'La incidencia ya no pertenece a esta principal; recarga los datos',
        );
      exigirVersion(hija, expectedChildVersion);
      await tx.incident.update({
        where: { id: childId },
        data: { principalId: null },
      });
      await tx.cambioAgrupacion.create({
        data: {
          incidenciaId: childId,
          principalId,
          actorId: usuario.id,
          tipo: 'separacion',
          motivo: reason,
        },
      });
      return this.resumir(tx, principalId, childId);
    });
  }

  async listarHijas(
    idPrincipal: string,
    { limit, cursor }: ConsultaHijas,
    usuario: UsuarioIncidencias,
  ): Promise<PaginaHijas> {
    const principalId = idPrincipal.toLowerCase();
    return this.ejecutar('consultar las hijas', async () => {
      const principal = await this.prisma.incident.findUnique({
        where: { id: principalId },
        select: { departmentId: true, teamId: true },
      });
      if (!principal || !tieneAmbitoMunicipal(usuario, principal))
        throw new NotFoundException('La incidencia no existe');
      const filas = await this.prisma.incident.findMany({
        where: { principalId, ...(cursor ? { id: { gt: cursor } } : {}) },
        orderBy: { id: 'asc' },
        take: limit + 1,
        select: {
          ...CAMPOS_RESUMEN,
          location: { select: { urbanContext: { select: CAMPOS_CONTEXTO } } },
        },
      });
      const items = filas.slice(0, limit).map(({ location, ...fila }) => ({
        ...serializar(fila),
        urbanContext: location?.urbanContext ?? null,
      }));
      return {
        items,
        limit,
        nextCursor: filas.length > limit ? (items.at(-1)?.id ?? null) : null,
      };
    });
  }

  private async comprobarUnion(
    tx: Prisma.TransactionClient,
    principal: IncidentModel,
    hija: IncidentModel,
  ): Promise<void> {
    exigirSinPrincipal(hija);
    if (await tx.incident.count({ where: { principalId: hija.id } }))
      throw new ConflictException('La hija ya agrupa otras incidencias');
    if (
      !['reported', 'validated'].includes(hija.status) ||
      hija.departmentId ||
      hija.teamId ||
      hija.technicianId
    )
      throw new ConflictException(
        'Solo se puede unir una incidencia reportada o validada y sin asignar',
      );
    if (!ESTADOS_PRINCIPAL.includes(principal.status))
      throw new ConflictException(
        'El estado de la principal no admite nuevas incidencias',
      );
    if (
      ESTADOS_PRINCIPAL.indexOf(hija.status) >
      ESTADOS_PRINCIPAL.indexOf(principal.status)
    )
      throw new ConflictException(
        'La hija está más avanzada: elígela como principal',
      );
    if (
      PRIORIDADES.indexOf(hija.priority) >
      PRIORIDADES.indexOf(principal.priority)
    )
      throw new ConflictException(
        'La hija tiene más prioridad: eleva antes la de la principal',
      );
    if (
      hija.urbanAssetId &&
      principal.urbanAssetId &&
      hija.urbanAssetId !== principal.urbanAssetId
    )
      throw new ConflictException(
        'Las incidencias corresponden a activos urbanos distintos',
      );
  }

  private async bloquear(
    tx: Prisma.TransactionClient,
    id: string,
  ): Promise<IncidenciaVersionada> {
    await this.auditoria.bloquear(tx, id);
    return tx.incident.findUniqueOrThrow({
      where: { id },
      include: CONTAR_CAMBIOS,
    });
  }

  private async resumir(
    tx: Prisma.TransactionClient,
    principalId: string,
    childId: string,
  ): Promise<ResultadoAgrupacion> {
    const leer = async (id: string) =>
      serializar(
        await tx.incident.findUniqueOrThrow({
          where: { id },
          select: CAMPOS_RESUMEN,
        }),
      );
    return { principal: await leer(principalId), child: await leer(childId) };
  }

  private async modificar<T>(
    operacion: string,
    cambio: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    if (!this.activa)
      throw new ServiceUnavailableException(
        'La agrupación de incidencias no está activada',
      );
    return this.ejecutar(operacion, () => this.prisma.$transaction(cambio));
  }

  private async ejecutar<T>(
    operacion: string,
    accion: () => Promise<T>,
  ): Promise<T> {
    try {
      return await accion();
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.error(`No se pudo ${operacion} en PostgreSQL.`);
      throw new ServiceUnavailableException(
        'El almacenamiento de incidencias no está disponible.',
      );
    }
  }
}

/** La base de datos no permite saltar estados, así que la hija recorre los intermedios. */
async function ponerAlDia(
  contexto: ContextoCambio,
  principal: IncidentModel,
  hija: IncidentModel,
  motivo: string,
): Promise<void> {
  let actual: Parameters<typeof aplicarEstado>[1] = hija;
  if (actual.status === 'reported' && principal.status !== 'reported')
    actual = await aplicarEstado(contexto, actual, 'validated', motivo);
  if (actual.priority !== principal.priority)
    actual = await aplicarPrioridad(
      contexto,
      actual,
      principal.priority,
      motivo,
    );
  if (['assigned', 'in_progress'].includes(principal.status))
    actual = await aplicarAsignacion(contexto, actual, principal, motivo);
  if (principal.status === 'in_progress')
    await aplicarEstado(contexto, actual, 'in_progress', motivo);
}

function exigirVersion(
  incidencia: IncidenciaVersionada,
  esperada: number,
): void {
  if (calcularVersion(incidencia) !== esperada)
    throw new ConflictException(
      'Alguna incidencia ha cambiado; recarga los datos',
    );
}

function serializar({
  versionAuditoria,
  _count,
  createdAt,
  ...incidencia
}: Pick<
  IncidenciaVersionada,
  keyof typeof CAMPOS_RESUMEN
>): IncidenciaAgrupada {
  return {
    ...incidencia,
    createdAt: createdAt.toISOString(),
    version: calcularVersion({ versionAuditoria, _count }),
  };
}
