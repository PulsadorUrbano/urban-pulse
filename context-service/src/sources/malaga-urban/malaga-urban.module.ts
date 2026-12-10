import { Module } from '@nestjs/common';
import { MalagaTrafficHandler } from './malaga-traffic.handler.js';
import {
  MalagaContainersGlassHandler,
  MalagaContainersPackagingHandler,
  MalagaContainersPaperHandler,
  MalagaContainersRsuHandler,
  MalagaDrinkingFountainsHandler,
} from './malaga-urban-feature.handlers.js';

export const MALAGA_URBAN_HANDLER_CLASSES = [
  MalagaTrafficHandler,
  MalagaContainersRsuHandler,
  MalagaContainersPackagingHandler,
  MalagaContainersPaperHandler,
  MalagaContainersGlassHandler,
  MalagaDrinkingFountainsHandler,
] as const;

@Module({
  providers: [...MALAGA_URBAN_HANDLER_CLASSES],
  exports: [...MALAGA_URBAN_HANDLER_CLASSES],
})
export class MalagaUrbanModule {}
