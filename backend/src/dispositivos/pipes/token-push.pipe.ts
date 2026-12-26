import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import type { TokenPushDto } from '../dto/token-push.dto.js';

const LONGITUD_MAXIMA = 255;
const FORMATO_TOKEN = /^Expo(?:nent)?PushToken\[[\w-]+\]$/;

@Injectable()
export class TokenPushPipe implements PipeTransform<unknown, TokenPushDto> {
  transform(valor: unknown): TokenPushDto {
    if (
      typeof valor !== 'object' ||
      valor === null ||
      !('token' in valor) ||
      Object.keys(valor).length !== 1
    ) {
      throw new BadRequestException(
        'El cuerpo debe contener únicamente el campo token',
      );
    }

    const { token } = valor;
    if (
      typeof token !== 'string' ||
      token.length > LONGITUD_MAXIMA ||
      !FORMATO_TOKEN.test(token)
    ) {
      throw new BadRequestException('token debe ser un token push de Expo');
    }

    return { token };
  }
}
