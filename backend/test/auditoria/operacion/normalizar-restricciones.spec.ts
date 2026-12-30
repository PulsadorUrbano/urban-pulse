import { describe, expect, it } from 'vitest';
import { normalizarRestricciones } from '../../../scripts/auditoria/normalizar-restricciones.mjs';

const roles = [
  'civic',
  'admin',
  'administrative',
  'department',
  'team',
  'technician',
  'analyst',
];
const origen = `CHECK ((actor_role)::text = ANY ((ARRAY[${roles.map((rol) => `'${rol}'::character varying`).join(', ')}])::text[]))`;
const destino = `CHECK ((actor_role)::text = ANY (ARRAY[${roles.map((rol) => `('${rol}'::character varying)::text`).join(', ')}]))`;
const normalizar = (definicion: string, conname = 'audit_events_actor_check') =>
  normalizarRestricciones([{ conname, definicion }]);

describe('comparación de restricciones restauradas', () => {
  it('reconoce únicamente las dos conversiones equivalentes observadas del array completo', () => {
    expect(normalizar(origen)).toEqual(normalizar(destino));
  });
  it.each([
    destino.replace("'analyst'", "'auditor'"),
    destino.replace("('civic'::character varying)::text, ", ''),
    destino.replace('ARRAY[', "ARRAY[('intruso'::character varying)::text, "),
    destino.replace('actor_role', 'actor_id'),
    destino.replace('character varying', 'character varying(5)'),
    destino.replace('= ANY', '<> ALL'),
  ])(
    'mantiene discrepancias que cambian roles, tipos o condiciones',
    (distinta) => {
      expect(normalizar(origen)).not.toEqual(normalizar(distinta));
    },
  );
  it('no modifica restricciones ajenas ni muta el catálogo original', () => {
    const entrada = [{ conname: 'otra_restriccion', definicion: origen }];
    expect(normalizarRestricciones(entrada)).toEqual(entrada);
    normalizarRestricciones([
      { conname: 'audit_events_actor_check', definicion: origen },
    ]);
    expect(entrada[0].definicion).toBe(origen);
  });
});
