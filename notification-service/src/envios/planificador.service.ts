import { setTimeout as esperar } from 'node:timers/promises';
import { Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import type { CanalAviso } from '../generated/prisma/client.js';
import type { EnviosService } from './envios.service.js';
import type { RecibosService } from './recibos.service.js';

const PAUSA_ENVIOS_MS = 5000;
const PAUSA_RECIBOS_MS = 5 * 60_000;
const TIEMPO_CIERRE_MS = 5000;

/** Los avisos pendientes están en la base, así que al reiniciar se retoman solos. */
export class PlanificadorService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PlanificadorService.name);
  private readonly parada = new AbortController();
  private ciclos: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly envios: Pick<EnviosService, 'enviarPendientes'>,
    private readonly recibos: Pick<RecibosService, 'revisar'>,
    private readonly canales: readonly CanalAviso[],
    private readonly pausaEnviosMs = PAUSA_ENVIOS_MS,
    private readonly pausaRecibosMs = PAUSA_RECIBOS_MS,
  ) {}

  onApplicationBootstrap(): void {
    if (this.canales.length === 0) return;
    const { signal } = this.parada;
    this.ciclos = Promise.all([
      // Un ciclo por canal: un servidor de correo que no responde no debe retrasar los push.
      ...this.canales.map((canal) =>
        this.repetir(`enviar los avisos por ${canal}`, this.pausaEnviosMs, () =>
          this.envios.enviarPendientes(canal, signal),
        ),
      ),
      ...(this.canales.includes('push')
        ? [this.repetir('revisar los recibos', this.pausaRecibosMs, () => this.recibos.revisar())]
        : []),
    ]);
  }

  async onModuleDestroy(): Promise<void> {
    this.parada.abort();
    // Deja terminar el envío en curso. Si no llega a anotarse, se repetirá al arrancar.
    await Promise.race([this.ciclos, esperar(TIEMPO_CIERRE_MS, undefined, { ref: false })]);
  }

  private async repetir(tarea: string, pausaMs: number, ejecutar: () => Promise<void>): Promise<void> {
    const { signal } = this.parada;
    let fallando = false;
    while (!signal.aborted) {
      try {
        await ejecutar();
        fallando = false;
      } catch {
        // El error no se registra: podría incluir datos de conexión. Solo se avisa una vez.
        if (!fallando) this.logger.warn(`No se ha podido ${tarea}. Se volverá a intentar.`);
        fallando = true;
      }
      await esperar(pausaMs, undefined, { signal }).catch(() => undefined);
    }
  }
}
