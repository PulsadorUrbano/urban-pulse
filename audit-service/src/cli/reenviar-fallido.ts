import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { configurarConsumo } from '../configuracion/entorno.js';
import { COLA_FALLIDOS, huella, leerMetadatos, propiedadesTraslado } from '../consumo/configuracion/metadatos.js';
import { TransporteConsumidorService } from '../consumo/services/transporte-consumidor.service.js';

export function leerArgumentos(argumentos: string[]): { id: string; confirmar: boolean } {
  const opciones = new Map<string, string>();
  for (let indice = 0; indice < argumentos.length; indice += 2) {
    const clave = argumentos[indice]!; const valor = argumentos[indice + 1];
    if (!['--failure-id', '--confirmar'].includes(clave) || opciones.has(clave) || !valor || !/^[a-f0-9]{64}$/.test(valor)) throw new Error('ARGUMENTOS_INVALIDOS');
    opciones.set(clave, valor);
  }
  const id = opciones.get('--failure-id');
  if (!id || (opciones.has('--confirmar') && opciones.get('--confirmar') !== id)) throw new Error('ARGUMENTOS_INVALIDOS');
  return { id, confirmar: opciones.has('--confirmar') };
}

export async function reenviarFallido(transporte: TransporteConsumidorService, id: string, confirmar: boolean): Promise<{ resultado: string; failureId: string; codigo?: string }> {
  if (!/^[a-f0-9]{64}$/.test(id)) throw new Error('ARGUMENTOS_INVALIDOS');
  try {
    const sesion = await transporte.abrir();
    for (let indice = 0; indice < 100; indice++) {
      const mensaje = await sesion.principal.get(COLA_FALLIDOS, { noAck: false });
      if (!mensaje) break;
      if (huella(mensaje) !== id || mensaje.properties.headers?.['x-audit-failure-id'] !== id) continue;
      const codigo: unknown = mensaje.properties.headers?.['x-audit-codigo'];
      if (!confirmar) return { resultado: 'INSPECCIONADO', failureId: id, codigo: typeof codigo === 'string' && /^[A-Z_]{1,40}$/.test(codigo) ? codigo : 'DESCONOCIDO' };
      const metadatos = leerMetadatos(mensaje, 'fallido');
      if (metadatos.reenvios !== 0) throw new Error('REENVIO_AGOTADO');
      await transporte.publicar(sesion, 'incident.event', mensaje.content, propiedadesTraslado(mensaje, { intento: 0, reenvios: 1, noAntes: 0 }, 'REENVIADO'));
      if (sesion.controlador.signal.aborted) throw new Error('CONFIRMACION_INCIERTA');
      sesion.principal.ack(mensaje, false);
      return { resultado: 'REENVIADO', failureId: id };
    }
    return { resultado: 'NO_ENCONTRADO_EN_LOTE', failureId: id };
  } finally { await transporte.cerrarOrdenado(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const argumentos = leerArgumentos(process.argv.slice(2));
    const configuracion = configurarConsumo({ ...process.env, AUDIT_CONSUMER_ENABLED: 'true' });
    const resultado = await reenviarFallido(new TransporteConsumidorService(configuracion.url), argumentos.id, argumentos.confirmar);
    console.log(JSON.stringify(resultado));
    if (resultado.resultado === 'NO_ENCONTRADO_EN_LOTE') process.exitCode = 2;
  } catch {
    console.error('No se completó el reenvío. El original permanece recuperable; revisar argumentos, presupuesto y disponibilidad.');
    process.exitCode = 1;
  }
}
