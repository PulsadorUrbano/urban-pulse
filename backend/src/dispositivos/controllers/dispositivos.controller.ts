import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Put,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AUTENTICACION_REAL } from '../../auth/autenticacion-real.js';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard.js';
import { UsuarioIncidenciasActual } from '../../incidents/decorators/usuario-incidencias-actual.decorator.js';
import { AccesoIncidenciasGuard } from '../../incidents/guards/acceso-incidencias.guard.js';
import type { UsuarioIncidencias } from '../../incidents/types/usuario-incidencias.js';
import { TokenPushDto } from '../dto/token-push.dto.js';
import { TokenPushPipe } from '../pipes/token-push.pipe.js';
import { DispositivosService } from '../services/dispositivos.service.js';

@ApiTags('devices')
@ApiBearerAuth()
@ApiBadRequestResponse({ description: 'El token push no es válido.' })
@ApiUnauthorizedResponse({
  description: 'JWT ausente o inválido, o cuenta inactiva.',
})
@ApiForbiddenResponse({ description: 'El usuario no es un ciudadano.' })
@Controller('devices')
@UseGuards(JwtAuthGuard, AccesoIncidenciasGuard)
@SetMetadata('rolesIncidencias', ['civic'])
export class DispositivosController {
  constructor(private readonly dispositivos: DispositivosService) {}

  @Put('push-token')
  @HttpCode(204)
  @SetMetadata(AUTENTICACION_REAL, true)
  @ApiOperation({
    summary: 'Registra el móvil del ciudadano para recibir avisos push',
    description:
      'Puede repetirse sin crear duplicados. Si el móvil era de otra persona, pasa al ciudadano autenticado.',
  })
  @ApiBody({ type: TokenPushDto })
  @ApiNoContentResponse({ description: 'Móvil registrado.' })
  registrar(
    @Body(new TokenPushPipe()) { token }: TokenPushDto,
    @UsuarioIncidenciasActual() usuario: UsuarioIncidencias,
  ): Promise<void> {
    return this.dispositivos.registrar(usuario.id, token);
  }

  @Delete('push-token')
  @HttpCode(204)
  @SetMetadata(AUTENTICACION_REAL, true)
  @ApiOperation({
    summary: 'Elimina el móvil del ciudadano al cerrar sesión',
    description:
      'Responde 204 aunque el token no exista o sea de otra persona, sin borrarlo en ese caso.',
  })
  @ApiBody({ type: TokenPushDto })
  @ApiNoContentResponse({ description: 'El móvil ya no pertenece al usuario.' })
  eliminar(
    @Body(new TokenPushPipe()) { token }: TokenPushDto,
    @UsuarioIncidenciasActual() usuario: UsuarioIncidencias,
  ): Promise<void> {
    return this.dispositivos.eliminar(usuario.id, token);
  }
}
