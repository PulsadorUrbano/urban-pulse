const ROLES = [
  'civic',
  'admin',
  'administrative',
  'department',
  'team',
  'technician',
  'analyst',
];
const ARRAY_VARCHAR = `((ARRAY[${ROLES.map((rol) => `'${rol}'::character varying`).join(', ')}])::text[])`;
const ARRAY_TEXT = `(ARRAY[${ROLES.map((rol) => `('${rol}'::character varying)::text`).join(', ')}])`;
const CANONICO = `(ARRAY[${ROLES.map((rol) => `'${rol}'::text`).join(', ')}])`;

/** Solo reconoce las dos representaciones observadas del mismo array de roles.
 * No elimina casts generales ni modifica otras condiciones, roles o restricciones.
 */
export function normalizarRestricciones(restricciones) {
  return restricciones.map((restriccion) =>
    restriccion.conname === 'audit_events_actor_check'
      ? {
          ...restriccion,
          definicion: restriccion.definicion
            .replace(ARRAY_VARCHAR, CANONICO)
            .replace(ARRAY_TEXT, CANONICO),
        }
      : restriccion,
  );
}
