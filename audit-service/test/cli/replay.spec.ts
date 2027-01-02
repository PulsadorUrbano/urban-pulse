import { describe, expect, it, vi } from 'vitest';
import type { ConsumerTransportService } from '../../src/consumer/services/consumer-transport.service.js';
import { parseArguments, replayFailed } from '../../src/cli/replay-failed.js';
import {
  fingerprint,
  transferProperties,
} from '../../src/consumer/config/metadata.js';
import { messageFixture } from '../consumer/event-fixtures.js';

function prepare() {
  const message = messageFixture();
  message.properties.headers = transferProperties(
    message,
    { attempt: 3, replays: 0, notBefore: 0 },
    'REINTENTOS_AGOTADOS',
  ).headers;
  const session = {
    main: {
      get: vi.fn().mockResolvedValueOnce(message).mockResolvedValue(false),
      ack: vi.fn(),
    },
    controller: new AbortController(),
  };
  const transport = {
    open: vi.fn().mockResolvedValue(session),
    publish: vi.fn().mockResolvedValue(undefined),
    closeGracefully: vi.fn().mockResolvedValue(undefined),
  };
  return {
    message,
    session,
    transport,
    run: (confirm = false) =>
      replayFailed(
        transport as unknown as ConsumerTransportService,
        fingerprint(message),
        confirm,
      ),
  };
}
describe('Reenvío explícito limitado', () => {
  it('inspecciona por defecto y devuelve código sin cuerpo ni ack', async () => {
    const p = prepare();
    expect(await p.run()).toEqual({
      resultado: 'INSPECCIONADO',
      failureId: fingerprint(p.message),
      codigo: 'REINTENTOS_AGOTADOS',
    });
    expect(p.transport.publish).not.toHaveBeenCalled();
    expect(p.session.main.ack).not.toHaveBeenCalled();
    expect(p.transport.closeGracefully).toHaveBeenCalledOnce();
  });
  it('confirma una entrega tras publicar y conserva su cuerpo/identidad', async () => {
    const p = prepare();
    await p.run(true);
    expect(p.transport.publish).toHaveBeenCalledWith(
      p.session,
      'incident.event',
      p.message.content,
      expect.objectContaining({
        messageId: p.message.properties.messageId,
        headers: expect.objectContaining({
          'x-audit-reenvios': 1,
          'x-audit-intento': 0,
        }),
      }),
    );
    expect(p.session.main.ack).toHaveBeenCalledWith(p.message, false);
  });
  it('no retira el seleccionado si el traslado falla', async () => {
    const p = prepare();
    p.transport.publish.mockRejectedValue(new Error('incierto'));
    await expect(p.run(true)).rejects.toThrow();
    expect(p.session.main.ack).not.toHaveBeenCalled();
    expect(p.transport.closeGracefully).toHaveBeenCalledOnce();
  });
  it('rechaza segundo ciclo y examina máximo 100 sin ack de ajenos', async () => {
    const p = prepare();
    p.message.properties.headers!['x-audit-reenvios'] = 1;
    await expect(p.run(true)).rejects.toThrow('REENVIO_AGOTADO');
    p.session.main.get.mockReset().mockResolvedValue(p.message);
    await expect(
      replayFailed(
        p.transport as unknown as ConsumerTransportService,
        'a'.repeat(64),
        true,
      ),
    ).resolves.toMatchObject({ resultado: 'NO_ENCONTRADO_EN_LOTE' });
    expect(p.session.main.get).toHaveBeenCalledTimes(100);
    expect(p.session.main.ack).not.toHaveBeenCalled();
  });
  it('exige selección y confirmación idénticas, sin modo masivo', () => {
    const id = 'a'.repeat(64);
    expect(parseArguments(['--failure-id', id])).toEqual({
      id,
      confirm: false,
    });
    expect(parseArguments(['--failure-id', id, '--confirmar', id])).toEqual({
      id,
      confirm: true,
    });
    for (const args of [
      [],
      ['--all'],
      ['--failure-id', id, '--confirmar', 'b'.repeat(64)],
      ['--failure-id', id, '--failure-id', id],
    ])
      expect(() => parseArguments(args)).toThrow('ARGUMENTOS_INVALIDOS');
  });
});
