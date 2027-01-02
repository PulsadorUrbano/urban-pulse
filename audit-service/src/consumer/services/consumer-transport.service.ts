import { connect } from 'amqplib';
import type { Channel, ChannelModel, ConfirmChannel, Options } from 'amqplib';
import {
  EVENTS_QUEUE,
  FAILED_QUEUE,
  RETRY_QUEUE,
  EXCHANGE,
} from '../config/metadata.js';

export interface ConsumerSession {
  connection: ChannelModel;
  main: Channel;
  retries: Channel;
  publication: ConfirmChannel;
  controller: AbortController;
  closing?: boolean;
}

export function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, Math.max(0, ms));
    signal.addEventListener('abort', finish, { once: true });
    if (signal.aborted) finish();
  });
}

export class ConsumerTransportService {
  private opening?: AbortController;
  private session?: ConsumerSession;
  private closed = false;
  private turn: Promise<void> = Promise.resolve();
  constructor(readonly url: string) {}

  async open(): Promise<ConsumerSession> {
    if (this.closed) throw new Error('CERRADO');
    const controller = new AbortController();
    this.opening = controller;
    const cancelOpening = new Promise<never>((_, rejectValue) =>
      controller.signal.addEventListener(
        'abort',
        () => rejectValue(new Error('CONEXION')),
        { once: true },
      ),
    );
    const timer = setTimeout(() => controller.abort(), 5000);
    let connection: ChannelModel | undefined;
    let createdSession: ConsumerSession | undefined;
    const establish = async (): Promise<ConsumerSession> => {
      connection = await connect(this.url, {
        timeout: 5000,
        signal: controller.signal,
      });
      const failure = () => controller.abort();
      const onClose = () => {
        if (!createdSession?.closing) failure();
      };
      connection.on('error', failure);
      connection.on('close', onClose);
      if (controller.signal.aborted || this.closed) {
        void connection.close().catch(() => undefined);
        throw new Error('CERRADO');
      }
      const main = await connection.createChannel();
      main.on('error', failure);
      main.on('close', onClose);
      const retries = await connection.createChannel();
      retries.on('error', failure);
      retries.on('close', onClose);
      const publication = await connection.createConfirmChannel();
      publication.on('error', failure);
      publication.on('close', onClose);
      await main.assertExchange(EXCHANGE, 'direct', {
        durable: true,
        autoDelete: false,
      });
      for (const [queue, key] of [
        [EVENTS_QUEUE, 'incident.event'],
        [RETRY_QUEUE, 'incident.retry'],
        [FAILED_QUEUE, 'incident.failed'],
      ]) {
        await main.assertQueue(queue!, {
          durable: true,
          exclusive: false,
          autoDelete: false,
          arguments: { 'x-queue-type': 'classic' },
        });
        await main.bindQueue(queue!, EXCHANGE, key!);
      }
      await main.prefetch(1);
      await retries.prefetch(1);
      if (controller.signal.aborted || this.closed) throw new Error('CERRADO');
      const session = { connection, main, retries, publication, controller };
      createdSession = session;
      this.session = session;
      return session;
    };
    try {
      return await Promise.race([establish(), cancelOpening]);
    } catch {
      controller.abort();
      if (connection) void connection.close().catch(() => undefined);
      throw new Error('CONEXION');
    } finally {
      clearTimeout(timer);
      if (this.opening === controller) this.opening = undefined;
    }
  }

  async publish(
    session: ConsumerSession,
    key: string,
    body: Buffer,
    properties: Options.Publish,
  ): Promise<void> {
    const previous = this.turn;
    let release!: () => void;
    this.turn = new Promise((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      await this.confirm(session, key, body, properties);
    } finally {
      release();
    }
  }

  private confirm(
    session: ConsumerSession,
    key: string,
    body: Buffer,
    properties: Options.Publish,
  ): Promise<void> {
    const { publication: channel, controller } = session;
    return new Promise((resolve, reject) => {
      let finished = false;
      let published = false;
      let confirmed = false;
      let drained = true;
      const finish = (error?: string) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        channel.off('return', returned);
        channel.off('drain', drain);
        controller.signal.removeEventListener('abort', interrupted);
        if (error) {
          controller.abort();
          reject(new Error(error));
        } else resolve();
      };
      const check = () => {
        if (published && confirmed && drained) finish();
      };
      const returned = () => finish('SIN_DESTINO');
      const interrupted = () => finish('CONFIRMACION_INCIERTA');
      const drain = () => {
        drained = true;
        check();
      };
      const timer = setTimeout(interrupted, 5000);
      channel.on('return', returned);
      channel.on('drain', drain);
      controller.signal.addEventListener('abort', interrupted, { once: true });
      if (controller.signal.aborted) {
        interrupted();
        return;
      }
      try {
        drained = channel.publish(
          EXCHANGE,
          key,
          body,
          { ...properties, mandatory: true, persistent: true },
          (error: unknown) => {
            if (error) finish('NACK');
            else {
              confirmed = true;
              check();
            }
          },
        );
        published = true;
        check();
      } catch {
        interrupted();
      }
    });
  }

  invalidate(session: ConsumerSession): void {
    session.controller.abort();
    void session.connection.close().catch(() => undefined);
    if (this.session === session) this.session = undefined;
  }
  close(): void {
    this.closed = true;
    this.opening?.abort();
    if (this.session) this.invalidate(this.session);
  }

  async closeGracefully(): Promise<void> {
    this.closed = true;
    this.opening?.abort();
    const session = this.session;
    if (!session || session.controller.signal.aborted) {
      this.close();
      return;
    }
    session.closing = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finalize = async () => {
      // close-ok del canal confirma que el broker procesó los ack anteriores.
      await session.main.close();
      await session.retries.close();
      await session.publication.close();
      await session.connection.close();
    };
    try {
      await Promise.race([
        finalize(),
        new Promise<void>((resolve) => {
          timer = setTimeout(() => {
            session.controller.abort();
            resolve();
          }, 5000);
        }),
      ]);
    } catch {
      /* Resultado de cierre incierto: puede haber reentrega, nunca descartar. */
    } finally {
      clearTimeout(timer);
      this.invalidate(session);
    }
  }
}
