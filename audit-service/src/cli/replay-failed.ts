import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { configureConsumer } from '../config/environment.js';
import {
  FAILED_QUEUE,
  fingerprint,
  readMetadata,
  transferProperties,
} from '../consumer/config/metadata.js';
import { ConsumerTransportService } from '../consumer/services/consumer-transport.service.js';

export function parseArguments(args: string[]): {
  id: string;
  confirm: boolean;
} {
  const options = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index]!;
    const value = args[index + 1];
    if (
      !['--failure-id', '--confirmar'].includes(key) ||
      options.has(key) ||
      !value ||
      !/^[a-f0-9]{64}$/.test(value)
    )
      throw new Error('ARGUMENTOS_INVALIDOS');
    options.set(key, value);
  }
  const id = options.get('--failure-id');
  if (!id || (options.has('--confirmar') && options.get('--confirmar') !== id))
    throw new Error('ARGUMENTOS_INVALIDOS');
  return { id, confirm: options.has('--confirmar') };
}

export async function replayFailed(
  transport: ConsumerTransportService,
  id: string,
  confirm: boolean,
): Promise<{ resultado: string; failureId: string; codigo?: string }> {
  if (!/^[a-f0-9]{64}$/.test(id)) throw new Error('ARGUMENTOS_INVALIDOS');
  try {
    const session = await transport.open();
    for (let index = 0; index < 100; index++) {
      const message = await session.main.get(FAILED_QUEUE, { noAck: false });
      if (!message) break;
      if (
        fingerprint(message) !== id ||
        message.properties.headers?.['x-audit-failure-id'] !== id
      )
        continue;
      const code: unknown = message.properties.headers?.['x-audit-codigo'];
      if (!confirm)
        return {
          resultado: 'INSPECCIONADO',
          failureId: id,
          codigo:
            typeof code === 'string' && /^[A-Z_]{1,40}$/.test(code)
              ? code
              : 'DESCONOCIDO',
        };
      const metadata = readMetadata(message, 'fallido');
      if (metadata.replays !== 0) throw new Error('REENVIO_AGOTADO');
      await transport.publish(
        session,
        'incident.event',
        message.content,
        transferProperties(
          message,
          { attempt: 0, replays: 1, notBefore: 0 },
          'REENVIADO',
        ),
      );
      if (session.controller.signal.aborted)
        throw new Error('CONFIRMACION_INCIERTA');
      session.main.ack(message, false);
      return { resultado: 'REENVIADO', failureId: id };
    }
    return { resultado: 'NO_ENCONTRADO_EN_LOTE', failureId: id };
  } finally {
    await transport.closeGracefully();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const args = parseArguments(process.argv.slice(2));
    const config = configureConsumer({
      ...process.env,
      AUDIT_CONSUMER_ENABLED: 'true',
    });
    const result = await replayFailed(
      new ConsumerTransportService(config.url),
      args.id,
      args.confirm,
    );
    console.log(JSON.stringify(result));
    if (result.resultado === 'NO_ENCONTRADO_EN_LOTE') process.exitCode = 2;
  } catch {
    console.error(
      'No se completó el reenvío. El original permanece recuperable; revisar argumentos, presupuesto y disponibilidad.',
    );
    process.exitCode = 1;
  }
}
