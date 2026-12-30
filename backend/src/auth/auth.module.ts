import { Module } from '@nestjs/common';
import { AutenticacionJwtModule } from './autenticacion-jwt.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';

@Module({
  imports: [AutenticacionJwtModule],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService, AutenticacionJwtModule],
})
export class AuthModule {}
