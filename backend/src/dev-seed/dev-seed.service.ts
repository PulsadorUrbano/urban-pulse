import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { hash } from 'bcryptjs';
import { profile_role } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { esModoDesarrollo } from '../configuracion/modo-desarrollo.js';

/** Id fijo del administrador de desarrollo (el del ejemplo de Swagger). */
export const DEV_ADMIN_ID = '3f9c1b2a-5d4e-4f6a-8b7c-9d0e1f2a3b4c';
/** Credenciales del administrador de desarrollo (password hasheado con bcrypt). */
export const DEV_ADMIN_USERNAME = 'admin';
export const DEV_ADMIN_PASSWORD = 'admin';

/** Id fijo del ciudadano de desarrollo. */
export const DEV_CITIZEN_ID = '8d2f6a4e-1b3c-4d5e-9f70-a1b2c3d4e5f6';
/** Credenciales del ciudadano de desarrollo (solo NODE_ENV=development). */
export const DEV_CITIZEN_USERNAME = 'ciudadano';
export const DEV_CITIZEN_PASSWORD = 'ciudadano';

export const DEV_AUDITOR_ID = 'e740dd54-d3b8-48a5-baca-9aa4f310d183';

function contrasenaAuditor(config: ConfigService): string | null {
  const activacion = config.get<string>('DEV_AUDITOR_ENABLED');
  if (activacion === undefined || activacion === 'false') return null;
  if (activacion !== 'true')
    throw new Error('DEV_AUDITOR_ENABLED debe ser true o false.');
  const password = config.get<string>('DEV_AUDITOR_PASSWORD');
  if (
    typeof password !== 'string' ||
    password.trim().length < 12 ||
    Buffer.byteLength(password, 'utf8') > 72
  ) {
    throw new Error(
      'DEV_AUDITOR_PASSWORD requiere entre 12 caracteres y 72 bytes UTF-8.',
    );
  }
  return password;
}

/** Garantiza usuarios de prueba (admin y ciudadano) al arrancar en modo development.
 *  Por defecto (sin NODE_ENV) la app se considera producción y no se ejecuta. */
@Injectable()
export class DevSeedService implements OnModuleInit {
  private readonly logger = new Logger(DevSeedService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.config.get('NODE_ENV') !== 'development') return;

    const passwordAuditor = contrasenaAuditor(this.config);

    try {
      await this.sembrarAdmin();
      await this.sembrarCiudadano();
      if (passwordAuditor !== null) await this.sembrarAuditor(passwordAuditor);
      if (esModoDesarrollo()) {
        const [admin, ciudadano] = await Promise.all(
          [DEV_ADMIN_ID, DEV_CITIZEN_ID].map((id) =>
            this.prisma.user.findUnique({
              where: { id },
              select: {
                isActive: true,
                citizen: { select: { user_id: true } },
              },
            }),
          ),
        );
        if (!admin?.isActive || !ciudadano?.isActive || !ciudadano.citizen) {
          throw new Error(
            'DEV_MODE requiere usuarios de desarrollo activos y un perfil ciudadano.',
          );
        }
        this.logger.warn(
          'DEV_MODE activo: acceso HTTP sin JWT ni restricciones de autorización.',
        );
      }
    } catch (error) {
      if (esModoDesarrollo()) throw error;
      this.logger.warn('No se pudieron crear los usuarios de desarrollo.');
    }
  }

  private async sembrarAuditor(passwordOriginal: string): Promise<void> {
    const password = await hash(passwordOriginal, 10);
    await this.prisma.user.upsert({
      where: { id: DEV_AUDITOR_ID },
      update: { role: profile_role.auditor, password },
      create: {
        id: DEV_AUDITOR_ID,
        username: 'auditor',
        email: 'auditor@urbanpulse.dev',
        password,
        role: profile_role.auditor,
      },
    });
    this.logger.log('Cuenta auditor de desarrollo preparada.');
  }

  private async sembrarAdmin(): Promise<void> {
    const password = await hash(DEV_ADMIN_PASSWORD, 10);

    await this.prisma.user.upsert({
      where: { id: DEV_ADMIN_ID },
      update: { role: profile_role.admin, password },
      create: {
        id: DEV_ADMIN_ID,
        username: DEV_ADMIN_USERNAME,
        email: 'admin@urbanpulse.dev',
        password,
        role: profile_role.admin,
      },
    });
    this.logger.log(
      `Admin de desarrollo disponible (${DEV_ADMIN_ID} / ${DEV_ADMIN_USERNAME})`,
    );
  }

  private async sembrarCiudadano(): Promise<void> {
    const password = await hash(DEV_CITIZEN_PASSWORD, 10);

    await this.prisma.user.upsert({
      where: { id: DEV_CITIZEN_ID },
      update: { role: profile_role.civic, password },
      create: {
        id: DEV_CITIZEN_ID,
        username: DEV_CITIZEN_USERNAME,
        email: 'ciudadano@urbanpulse.dev',
        password,
        role: profile_role.civic,
        citizen: { create: { phone: null } },
      },
    });
    this.logger.log(
      `Ciudadano de desarrollo disponible (${DEV_CITIZEN_ID} / ${DEV_CITIZEN_USERNAME})`,
    );
  }
}
