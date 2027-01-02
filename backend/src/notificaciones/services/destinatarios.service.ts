import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  IncidentStatus,
  profile_role,
} from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type {
  ConsultaDestinatarios,
  RespuestaDestinatarios,
} from '../types/destinatarios.js';

const ROLES_PERSONAL: profile_role[] = [
  'admin',
  'administrative',
  'department',
  'team',
  'technician',
];

const ESTADOS_RESUELTA: IncidentStatus[] = ['resolved', 'closed'];

const CAMPOS_USUARIO = { id: true, email: true, isActive: true } as const;

interface Usuario {
  id: string;
  email: string;
  isActive: boolean;
  pushTokens?: string[];
}

@Injectable()
export class DestinatariosService {
  constructor(private readonly prisma: PrismaService) {}

  async consultar(
    incidenciaId: string,
    consulta: ConsultaDestinatarios,
  ): Promise<RespuestaDestinatarios> {
    const incidencia = await this.prisma.incident.findUnique({
      where: { id: incidenciaId },
      select: {
        title: true,
        principalId: true,
        status: true,
        civic: {
          select: {
            user: { select: CAMPOS_USUARIO },
            dispositivosPush: { select: { token: true } },
          },
        },
        technician: { select: { user: { select: CAMPOS_USUARIO } } },
      },
    });
    if (!incidencia) throw new NotFoundException('La incidencia no existe');

    let usuarios: Usuario[];
    if (consulta.notice === 'assigned') {
      // Si se ha reasignado, el técnico anterior ya no debe recibir el aviso.
      // Una hija se asigna junto a su principal: el técnico solo recibe el aviso de esta.
      const tecnico = incidencia.principalId
        ? undefined
        : incidencia.technician?.user;
      usuarios = tecnico?.id === consulta.technicianId ? [tecnico] : [];
    } else if (consulta.notice === 'resolved') {
      const { user, dispositivosPush } = incidencia.civic;
      // Si se ha reabierto, el aviso de que está resuelta ya no es cierto.
      // Solo la ciudadanía recibe push, y solo cuando se resuelve su incidencia.
      usuarios = ESTADOS_RESUELTA.includes(incidencia.status)
        ? [{ ...user, pushTokens: dispositivosPush.map(({ token }) => token) }]
        : [];
    } else {
      usuarios = await this.prisma.user.findMany({
        where: { role: { in: ROLES_PERSONAL }, isActive: true },
        select: CAMPOS_USUARIO,
      });
    }

    return {
      title: incidencia.title,
      recipients: usuarios
        .filter(({ isActive }) => isActive)
        .map(({ id, email, pushTokens = [] }) => ({
          userId: id,
          email,
          pushTokens,
        })),
    };
  }
}
