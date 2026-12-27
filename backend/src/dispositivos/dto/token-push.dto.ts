import { ApiProperty } from '@nestjs/swagger';

export class TokenPushDto {
  @ApiProperty({
    description: 'Token push de Expo del móvil',
    example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]',
    maxLength: 255,
  })
  token!: string;
}
