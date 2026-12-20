import { Logger, Module, OnModuleInit } from '@nestjs/common';
import type { SourceIngestionHandler } from '../contracts/index.js';
import {
  IngestionModule,
  IngestionOrchestratorService,
} from '../ingestion/index.js';
import {
  AemetForecastHandler,
  AemetModule,
  AemetObservationHandler,
  AemetWarningHandler,
} from './aemet/index.js';
import {
  MalagaNeighbourhoodsHandler,
  MalagaPopulationHandler,
  MalagaTerritorialModule,
} from './malaga-territorial/index.js';
import {
  MalagaContainersGlassHandler,
  MalagaContainersPackagingHandler,
  MalagaContainersPaperHandler,
  MalagaContainersRsuHandler,
  MalagaDrinkingFountainsHandler,
  MalagaTrafficHandler,
  MalagaUrbanModule,
} from './malaga-urban/index.js';

/**
 * Modulo registrador que conecta los 11 handlers canonicos de fuentes externas
 * con `IngestionOrchestratorService` antes de que se ejecute cualquier hook `onModuleInit`.
 */
@Module({
  imports: [
    IngestionModule,
    MalagaTerritorialModule,
    MalagaUrbanModule,
    AemetModule,
  ],
  exports: [MalagaTerritorialModule, MalagaUrbanModule, AemetModule],
})
export class SourcesRegistryModule implements OnModuleInit {
  private readonly logger = new Logger(SourcesRegistryModule.name);
  private readonly handlers: readonly SourceIngestionHandler[];

  constructor(
    private readonly orchestrator: IngestionOrchestratorService,
    malagaNeighbourhoodsHandler: MalagaNeighbourhoodsHandler,
    malagaPopulationHandler: MalagaPopulationHandler,
    malagaTrafficHandler: MalagaTrafficHandler,
    malagaContainersRsuHandler: MalagaContainersRsuHandler,
    malagaContainersPackagingHandler: MalagaContainersPackagingHandler,
    malagaContainersPaperHandler: MalagaContainersPaperHandler,
    malagaContainersGlassHandler: MalagaContainersGlassHandler,
    malagaDrinkingFountainsHandler: MalagaDrinkingFountainsHandler,
    aemetObservationHandler: AemetObservationHandler,
    aemetForecastHandler: AemetForecastHandler,
    aemetWarningHandler: AemetWarningHandler,
  ) {
    this.handlers = [
      malagaNeighbourhoodsHandler,
      malagaPopulationHandler,
      malagaTrafficHandler,
      malagaContainersRsuHandler,
      malagaContainersPackagingHandler,
      malagaContainersPaperHandler,
      malagaContainersGlassHandler,
      malagaDrinkingFountainsHandler,
      aemetObservationHandler,
      aemetForecastHandler,
      aemetWarningHandler,
    ];

    // Registrar en el constructor garantiza que todos los handlers existan
    // antes de que IngestionSchedulerService.onModuleInit() inicie el catch-up.
    this.ensureHandlersRegistered();
  }

  onModuleInit(): void {
    this.ensureHandlersRegistered();
    this.logger.log(
      `Registro de fuentes completado: ${this.handlers.length} handlers disponibles en el orquestador.`,
    );
  }

  private ensureHandlersRegistered(): void {
    for (const handler of this.handlers) {
      if (!this.orchestrator.hasHandler(handler.sourceKey)) {
        this.orchestrator.registerHandler(handler);
      }
    }
  }
}
