/** El acceso libre requiere activación explícita y solo existe en development. */
export function esModoDesarrollo(
  entorno: NodeJS.ProcessEnv = process.env,
): boolean {
  const valor = entorno.DEV_MODE;
  if (valor === undefined || valor === '' || valor === 'false') return false;
  if (valor !== 'true') throw new Error('DEV_MODE debe ser true o false.');
  if (entorno.NODE_ENV !== 'development') {
    throw new Error('DEV_MODE=true requiere NODE_ENV=development.');
  }
  return true;
}

export function validarModoDesarrollo(
  entorno: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv {
  esModoDesarrollo(entorno);
  return entorno;
}
