import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackendService } from '../../src/backend/backend.service.js';
import type { CorreoService } from '../../src/correo/correo.service.js';
import { EnviosService } from '../../src/envios/envios.service.js';
import { RecibosService } from '../../src/envios/recibos.service.js';
import { MAX_INTENTOS } from '../../src/envios/reintentos.js';
import type { CanalAviso } from '../../src/generated/prisma/client.js';
import type { PrismaService } from '../../src/persistencia/prisma.service.js';
import type { PushService, Recibo } from '../../src/push/push.service.js';
import { crearBase } from './base-en-memoria.js';

const SEGUNDO = 1000;
const MINUTO = 60 * SEGUNDO;

function preparar(tokens: string[], channel: CanalAviso = 'push') {
  const base = crearBase({
    id: 'aviso-1',
    eventId: 'evento-1',
    incidentId: 'incidencia-1',
    type: 'resuelta',
    userId: 'ana',
    channel,
    status: 'pendiente',
    createdAt: new Date(),
    attempts: 0,
    nextAttemptAt: new Date(),
    sentAt: null,
    providerId: null,
    lastError: null,
  });
  const backend = {
    consultarDestinatarios: async () => ({
      title: 'Farola rota',
      recipients: [{ userId: 'ana', email: 'ana@ciudad.example', pushTokens: tokens }],
    }),
    eliminarTokenPush: vi.fn(async () => undefined),
  } as unknown as BackendService;
  const peticiones: string[] = [];
  const push = {
    duracionMs: 0,
    recibo: (_token: string): Recibo => ({ aceptado: true }),
    async enviar(token: string) {
      peticiones.push(token);
      if (this.duracionMs > 0) await new Promise((resolver) => setTimeout(resolver, this.duracionMs));
      return `${token}/${peticiones.length}`;
    },
    async consultarRecibos(ids: string[]) {
      return new Map(ids.map((id) => [id, this.recibo(id.split('/')[0]!)]));
    },
  };
  const correo = {
    async enviar(_tipo: string, _titulo: string, email: string) {
      return push.enviar(email);
    },
  } as unknown as CorreoService;
  const crearInstancia = (prisma: PrismaService = base.prisma) =>
    new EnviosService(prisma, backend, correo, push as unknown as PushService);
  const recibos = new RecibosService(base.prisma, backend, push as unknown as PushService);
  return { ...base, push, peticiones, crearInstancia, recibos };
}

describe('Recorrido del push', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('dos instancias', () => {
    const MOVILES = Array.from({ length: 10 }, (_, i) => `token-${i}`);

    it('un envío de más de un minuto no lo retoma otra instancia', async () => {
      const { aviso, push, peticiones, crearInstancia } = preparar(MOVILES);
      push.duracionMs = 9 * SEGUNDO;
      const [primera, segunda] = [crearInstancia(), crearInstancia()];
      const envio = primera.enviarPendientes('push');
      for (let i = 0; i < 20; i++) {
        await vi.advanceTimersByTimeAsync(5 * SEGUNDO);
        await segunda.enviarPendientes('push');
      }
      await envio;
      expect(peticiones).toEqual(MOVILES);
      expect(aviso).toMatchObject({ status: 'enviado', attempts: 1, lastError: null });
    });

    it('un correo lento tampoco lo retoma otra instancia', async () => {
      const { aviso, push, peticiones, crearInstancia } = preparar([], 'correo');
      push.duracionMs = 3 * MINUTO;
      const envio = crearInstancia().enviarPendientes('correo');
      const segunda = crearInstancia();
      for (let i = 0; i < 40; i++) {
        await vi.advanceTimersByTimeAsync(5 * SEGUNDO);
        await segunda.enviarPendientes('correo');
      }
      await envio;
      expect(peticiones).toEqual(['ana@ciudad.example']);
      expect(aviso).toMatchObject({ status: 'enviado', attempts: 1 });
    });

    it('si una pierde la reserva, deja de enviar y no cambia el resultado de la otra', async () => {
      const { aviso, prisma, push, peticiones, crearInstancia } = preparar(['token-1', 'token-2']);
      let caida = false;
      // La primera no puede renovar mientras su conexión con la base está caída.
      const conCortes = {
        envioPush: prisma.envioPush,
        aviso: {
          findMany: (argumentos: Parameters<typeof prisma.aviso.findMany>[0]) =>
            prisma.aviso.findMany(argumentos),
          updateMany: (argumentos: Parameters<typeof prisma.aviso.updateMany>[0]) =>
            caida ? Promise.reject(new Error('Sin base')) : prisma.aviso.updateMany(argumentos),
        },
      } as unknown as PrismaService;
      push.duracionMs = 2 * MINUTO;
      const envio = crearInstancia(conCortes).enviarPendientes('push');
      await vi.advanceTimersByTimeAsync(SEGUNDO);
      caida = true;
      await vi.advanceTimersByTimeAsync(MINUTO);

      push.duracionMs = 0;
      await crearInstancia().enviarPendientes('push');
      expect(aviso).toMatchObject({ status: 'enviado', attempts: 2 });
      const resultado = { ...aviso };
      const enviados = [...peticiones];

      caida = false;
      await vi.advanceTimersByTimeAsync(5 * MINUTO);
      await envio;
      expect(peticiones).toEqual(enviados);
      expect(aviso).toEqual(resultado);
    });

    it('si una cae a mitad, la otra retoma el aviso al vencer la reserva', async () => {
      const { aviso, prisma, crearInstancia } = preparar(['token-1']);
      // Reservado por una instancia que ya no existe.
      await prisma.aviso.updateMany({
        where: { id: aviso.id },
        data: { attempts: 1, nextAttemptAt: new Date(Date.now() + MINUTO) },
      });
      const otra = crearInstancia();
      await otra.enviarPendientes('push');
      expect(aviso.status).toBe('pendiente');
      await vi.advanceTimersByTimeAsync(MINUTO);
      await otra.enviarPendientes('push');
      expect(aviso).toMatchObject({ status: 'enviado', attempts: 2 });
    });
  });

  describe('recibo con MessageRateExceeded', () => {
    const limitar = (token: string): Recibo =>
      token === 'token-1' ? { aceptado: false, codigo: 'MessageRateExceeded' } : { aceptado: true };

    it('reintenta solo ese móvil, con esperas, hasta que se entrega', async () => {
      const { aviso, envios, push, peticiones, crearInstancia, recibos } = preparar(['token-1', 'token-2']);
      const servicio = crearInstancia();
      push.recibo = limitar;
      await servicio.enviarPendientes('push');
      await vi.advanceTimersByTimeAsync(15 * MINUTO);
      await recibos.revisar();
      expect(aviso).toMatchObject({ status: 'pendiente', attempts: 1, lastError: 'MessageRateExceeded' });

      await servicio.enviarPendientes('push');
      expect(peticiones).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(MINUTO);
      push.recibo = () => ({ aceptado: true });
      await servicio.enviarPendientes('push');
      expect(peticiones).toEqual(['token-1', 'token-2', 'token-1']);
      await vi.advanceTimersByTimeAsync(15 * MINUTO);
      await recibos.revisar();
      expect(aviso).toMatchObject({ status: 'enviado', attempts: 2, lastError: null });
      expect(envios.map(({ id, attempt, status }) => [id, attempt, status])).toEqual([
        ['token-1/1', 1, 'fallido'],
        ['token-2/2', 1, 'aceptado'],
        ['token-1/3', 2, 'aceptado'],
      ]);
    });

    it('se da por fallido al agotar los intentos', async () => {
      const { aviso, push, peticiones, crearInstancia, recibos } = preparar(['token-1', 'token-2']);
      const servicio = crearInstancia();
      push.recibo = limitar;
      const fechas: number[] = [];
      // Un día entero, con las mismas pausas que el planificador.
      for (let minuto = 0; minuto < 24 * 60; minuto++) {
        const antes = peticiones.length;
        await servicio.enviarPendientes('push');
        if (peticiones.length > antes) fechas.push(minuto);
        if (minuto % 5 === 0) await recibos.revisar();
        await vi.advanceTimersByTimeAsync(MINUTO);
      }
      expect(peticiones.filter((token) => token === 'token-1')).toHaveLength(MAX_INTENTOS);
      expect(peticiones.filter((token) => token === 'token-2')).toHaveLength(1);
      expect(aviso).toMatchObject({
        status: 'fallido',
        attempts: MAX_INTENTOS,
        lastError: 'MessageRateExceeded',
      });
      const esperas = fechas.slice(1).map((fecha, i) => fecha - fechas[i]!);
      expect(esperas).toEqual([...esperas].sort((a, b) => a - b));
    });

    it('un error definitivo no se reintenta', async () => {
      const { aviso, push, peticiones, crearInstancia, recibos } = preparar(['token-1']);
      push.recibo = () => ({ aceptado: false, codigo: 'MessageTooBig' });
      const servicio = crearInstancia();
      await servicio.enviarPendientes('push');
      await vi.advanceTimersByTimeAsync(15 * MINUTO);
      await recibos.revisar();
      await vi.advanceTimersByTimeAsync(10 * 60 * MINUTO);
      await servicio.enviarPendientes('push');
      expect(peticiones).toHaveLength(1);
      expect(aviso.status).toBe('enviado');
    });
  });
});
