import { Module } from '@nestjs/common';
import { AemetClientService } from './aemet-client.service.js';
import { AemetForecastHandler } from './aemet-forecast.handler.js';
import { AemetObservationHandler } from './aemet-observation.handler.js';
import { AemetWarningHandler } from './aemet-warning.handler.js';

@Module({
  providers: [
    AemetClientService,
    AemetObservationHandler,
    AemetForecastHandler,
    AemetWarningHandler,
  ],
  exports: [
    AemetClientService,
    AemetObservationHandler,
    AemetForecastHandler,
    AemetWarningHandler,
  ],
})
export class AemetModule {}
