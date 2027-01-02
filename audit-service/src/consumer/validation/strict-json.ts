import { TextDecoder } from 'node:util';
import { InvalidEventError } from './event-error.js';

function invalid(): never {
  throw new InvalidEventError('CUERPO_INVALIDO');
}

// V1 solo contiene números enteros. Comprobar el lexema antes de perder precisión.
function exactInteger(lexeme: string): number {
  const parts = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(lexeme);
  if (!parts) return invalid();
  let digits = (parts[2] + (parts[3] ?? '')).replace(/^0+/, '');
  if (!digits) return 0;
  const exponent = Number(parts[4] ?? '0');
  let scale = exponent - (parts[3]?.length ?? 0);
  if (!Number.isSafeInteger(scale)) return invalid();
  while (scale < 0 && digits.endsWith('0')) {
    digits = digits.slice(0, -1);
    scale++;
  }
  if (scale < 0 || digits.length + scale > 16) return invalid();
  const exact = BigInt((parts[1] || '') + digits + '0'.repeat(scale));
  if (
    exact > BigInt(Number.MAX_SAFE_INTEGER) ||
    exact < -BigInt(Number.MAX_SAFE_INTEGER)
  )
    return invalid();
  return Number(exact);
}

export function parseStrictJson(body: Buffer): unknown {
  if (body.length === 0 || body.length > 65536) return invalid();
  let textValue: string;
  try {
    textValue = new TextDecoder('utf-8', {
      fatal: true,
      ignoreBOM: true,
    }).decode(body);
  } catch {
    return invalid();
  }
  let position = 0;
  const whitespace = () => {
    while (/[ \t\r\n]/.test(textValue[position] ?? '\uffff')) position++;
  };
  const assert = (character: string) => {
    whitespace();
    if (textValue[position++] !== character) invalid();
  };
  const stringValue = (): string => {
    whitespace();
    const startTime = position;
    if (textValue[position++] !== '"') return invalid();
    while (position < textValue.length) {
      const character = textValue[position++];
      if (character === '\\') {
        position++;
        continue;
      }
      if (character !== '"') continue;
      try {
        const value: unknown = JSON.parse(textValue.slice(startTime, position));
        if (typeof value !== 'string' || value.includes('\u0000'))
          return invalid();
        for (const point of value) {
          const code = point.codePointAt(0)!;
          if (code >= 0xd800 && code <= 0xdfff) return invalid();
        }
        return value;
      } catch {
        return invalid();
      }
    }
    return invalid();
  };
  const value = (depth: number): unknown => {
    if (depth > 8) return invalid();
    whitespace();
    const character = textValue[position];
    if (character === '"') return stringValue();
    if (character === '{') {
      position++;
      const object: Record<string, unknown> = Object.create(null) as Record<
        string,
        unknown
      >;
      whitespace();
      if (textValue[position] === '}') {
        position++;
        return object;
      }
      while (true) {
        const key = stringValue();
        if (Object.hasOwn(object, key)) return invalid();
        assert(':');
        object[key] = value(depth + 1);
        whitespace();
        if (textValue[position] === '}') {
          position++;
          return object;
        }
        assert(',');
      }
    }
    if (character === '[') {
      position++;
      const elements: unknown[] = [];
      whitespace();
      if (textValue[position] === ']') {
        position++;
        return elements;
      }
      while (true) {
        elements.push(value(depth + 1));
        whitespace();
        if (textValue[position] === ']') {
          position++;
          return elements;
        }
        assert(',');
      }
    }
    for (const [literal, result] of [
      ['true', true],
      ['false', false],
      ['null', null],
    ] as const) {
      if (textValue.startsWith(literal, position)) {
        position += literal.length;
        return result;
      }
    }
    const numberValue = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(
      textValue.slice(position),
    );
    if (!numberValue) return invalid();
    position += numberValue[0].length;
    return exactInteger(numberValue[0]);
  };
  const result = value(0);
  whitespace();
  if (position !== textValue.length) return invalid();
  return result;
}
