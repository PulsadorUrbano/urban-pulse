import { TextDecoder } from 'node:util';
import { ErrorEventoInvalido } from './error-evento.js';

function invalido(): never { throw new ErrorEventoInvalido('CUERPO_INVALIDO'); }

// V1 solo contiene números enteros. Comprobar el lexema antes de perder precisión.
function enteroExacto(lexema: string): number {
  const partes = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(lexema);
  if (!partes) return invalido();
  let cifras = (partes[2] + (partes[3] ?? '')).replace(/^0+/, '');
  if (!cifras) return 0;
  const exponente = Number(partes[4] ?? '0');
  let escala = exponente - (partes[3]?.length ?? 0);
  if (!Number.isSafeInteger(escala)) return invalido();
  while (escala < 0 && cifras.endsWith('0')) { cifras = cifras.slice(0, -1); escala++; }
  if (escala < 0 || cifras.length + escala > 16) return invalido();
  const exacto = BigInt((partes[1] || '') + cifras + '0'.repeat(escala));
  if (exacto > BigInt(Number.MAX_SAFE_INTEGER) || exacto < -BigInt(Number.MAX_SAFE_INTEGER)) return invalido();
  return Number(exacto);
}

export function leerJsonEstricto(cuerpo: Buffer): unknown {
  if (cuerpo.length === 0 || cuerpo.length > 65536) return invalido();
  let texto: string;
  try { texto = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(cuerpo); }
  catch { return invalido(); }
  let posicion = 0;
  const blancos = () => { while (/[ \t\r\n]/.test(texto[posicion] ?? '\uffff')) posicion++; };
  const exigir = (caracter: string) => {
    blancos();
    if (texto[posicion++] !== caracter) invalido();
  };
  const cadena = (): string => {
    blancos();
    const inicio = posicion;
    if (texto[posicion++] !== '"') return invalido();
    while (posicion < texto.length) {
      const caracter = texto[posicion++];
      if (caracter === '\\') { posicion++; continue; }
      if (caracter !== '"') continue;
      try {
        const valor: unknown = JSON.parse(texto.slice(inicio, posicion));
        if (typeof valor !== 'string' || valor.includes('\u0000')) return invalido();
        for (const punto of valor) {
          const codigo = punto.codePointAt(0)!;
          if (codigo >= 0xd800 && codigo <= 0xdfff) return invalido();
        }
        return valor;
      } catch { return invalido(); }
    }
    return invalido();
  };
  const valor = (profundidad: number): unknown => {
    if (profundidad > 8) return invalido();
    blancos();
    const caracter = texto[posicion];
    if (caracter === '"') return cadena();
    if (caracter === '{') {
      posicion++;
      const objeto: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
      blancos();
      if (texto[posicion] === '}') { posicion++; return objeto; }
      while (true) {
        const clave = cadena();
        if (Object.hasOwn(objeto, clave)) return invalido();
        exigir(':');
        objeto[clave] = valor(profundidad + 1);
        blancos();
        if (texto[posicion] === '}') { posicion++; return objeto; }
        exigir(',');
      }
    }
    if (caracter === '[') {
      posicion++;
      const elementos: unknown[] = [];
      blancos();
      if (texto[posicion] === ']') { posicion++; return elementos; }
      while (true) {
        elementos.push(valor(profundidad + 1));
        blancos();
        if (texto[posicion] === ']') { posicion++; return elementos; }
        exigir(',');
      }
    }
    for (const [literal, resultado] of [['true', true], ['false', false], ['null', null]] as const) {
      if (texto.startsWith(literal, posicion)) { posicion += literal.length; return resultado; }
    }
    const numero = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(texto.slice(posicion));
    if (!numero) return invalido();
    posicion += numero[0].length;
    return enteroExacto(numero[0]);
  };
  const resultado = valor(0);
  blancos();
  if (posicion !== texto.length) return invalido();
  return resultado;
}
