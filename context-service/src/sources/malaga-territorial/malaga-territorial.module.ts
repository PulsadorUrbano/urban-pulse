import { Module } from '@nestjs/common';
import { MalagaNeighbourhoodsHandler } from './malaga-neighbourhoods.handler.js';
import { MalagaPopulationHandler } from './malaga-population.handler.js';

@Module({
  providers: [MalagaNeighbourhoodsHandler, MalagaPopulationHandler],
  exports: [MalagaNeighbourhoodsHandler, MalagaPopulationHandler],
})
export class MalagaTerritorialModule {}
