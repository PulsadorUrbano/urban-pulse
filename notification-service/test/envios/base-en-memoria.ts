import type { Aviso, EnvioPush } from '../../src/generated/prisma/client.js';
import type { PrismaService } from '../../src/persistencia/prisma.service.js';

type Fila = Record<string, unknown>;

function cumple(fila: Fila, condicion: Fila): boolean {
  return Object.entries(condicion).every(([campo, esperado]) => {
    const valor = fila[campo];
    if (typeof esperado !== 'object' || esperado === null) return valor === esperado;
    if ('lte' in esperado) return (valor as Date) <= (esperado.lte as Date);
    if ('not' in esperado) return valor !== esperado.not;
    return cumple(valor as Fila, esperado as Fila);
  });
}

/** Lo justo de Prisma para que varias instancias compartan los mismos avisos y envíos. */
export function crearBase(aviso: Aviso) {
  const envios: EnvioPush[] = [];
  const conAviso = (envio: EnvioPush) => ({ ...envio, aviso: { ...aviso } });
  const cliente = {
    aviso: {
      findMany: async ({ where }: { where: Fila }) => (cumple(aviso, where) ? [{ ...aviso }] : []),
      updateMany: async ({ where, data }: { where: Fila; data: Partial<Aviso> }) => {
        if (!cumple(aviso, where)) return { count: 0 };
        Object.assign(aviso, data);
        return { count: 1 };
      },
    },
    envioPush: {
      findMany: async ({ where }: { where: Fila }) =>
        envios.map(conAviso).filter((envio) => cumple(envio, where)),
      create: async ({ data }: { data: Pick<EnvioPush, 'id' | 'avisoId' | 'deviceHash' | 'attempt'> }) => {
        envios.push({ status: 'pendiente', lastError: null, createdAt: new Date(), ...data });
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<EnvioPush> }) => {
        Object.assign(envios.find(({ id }) => id === where.id)!, data);
      },
    },
    $transaction: async (operacion: (transaccion: unknown) => Promise<unknown>) => operacion(cliente),
  };
  return { aviso, envios, prisma: cliente as unknown as PrismaService };
}
