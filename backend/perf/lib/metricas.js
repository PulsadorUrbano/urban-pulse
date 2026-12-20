/**
 * Utilidades puras de formato, analisis de metricas y generacion de payloads
 * compartidas por los scripts k6 y verificables mediante pruebas unitarias.
 */

const TITULOS_LLUVIA = [
  'Alcantarilla obstruida',
  'Inundacion en la via',
  'Problema de trafico',
  'Imbornal atascado por lluvia',
];

export function formatoNumero(valor, decimales = 1) {
  return Number.isFinite(valor) ? valor.toFixed(decimales) : '-';
}

/**
 * Extrae las metricas de la peticion de arranque en frio (warmup) desde el resumen k6.
 */
export function extraerMetricasWarmup(data, metodoPorDefecto, rutaPorDefecto, pausaPorDefecto = 2) {
  const metricas = data?.metrics || {};
  const setupWarmup = data?.setup_data?.warmup || {};

  const durationMs = Number.isFinite(metricas.warmup_duration_ms?.values?.value)
    ? metricas.warmup_duration_ms.values.value
    : Number.isFinite(setupWarmup.durationMs)
      ? setupWarmup.durationMs
      : undefined;

  const status = Number.isFinite(metricas.warmup_status?.values?.value)
    ? metricas.warmup_status.values.value
    : Number.isFinite(setupWarmup.status)
      ? setupWarmup.status
      : undefined;

  const waitSeconds = Number.isFinite(metricas.warmup_wait_s?.values?.value)
    ? metricas.warmup_wait_s.values.value
    : Number.isFinite(setupWarmup.waitSeconds)
      ? setupWarmup.waitSeconds
      : pausaPorDefecto;

  const method = setupWarmup.method || metodoPorDefecto;
  const path = setupWarmup.path || rutaPorDefecto;
  const ok = Number.isFinite(status) && status >= 200 && status < 300;

  return { method, path, status, durationMs, ok, waitSeconds };
}

/**
 * Genera la seccion Markdown dedicada al arranque en frio descartado.
 */
export function resumenWarmupMarkdown(data, metodoPorDefecto, rutaPorDefecto, pausaPorDefecto = 2) {
  const warmup = extraerMetricasWarmup(data, metodoPorDefecto, rutaPorDefecto, pausaPorDefecto);
  const estadoTexto = Number.isFinite(warmup.status)
    ? `${warmup.status} (${warmup.ok ? 'OK' : 'error'})`
    : 'sin datos';
  const latenciaTexto = Number.isFinite(warmup.durationMs)
    ? `${warmup.durationMs.toFixed(1)} ms`
    : 'sin datos';
  const pausaTexto = Number.isFinite(warmup.waitSeconds)
    ? `${warmup.waitSeconds} s`
    : `${pausaPorDefecto} s`;

  let salida = '### Arranque en frio (warmup descartado)\n\n';
  salida += `- Peticion inicial descartada: \`${warmup.method} ${warmup.path}\`\n`;
  salida += `- Codigo HTTP: ${estadoTexto}\n`;
  salida += `- Latencia en frio: ${latenciaTexto}\n`;
  salida += `- Espera posterior antes de iniciar el benchmark: ${pausaTexto}\n`;
  salida += '- Exclusiones: esta solicitud queda 100% fuera de percentiles, throughput, errores y umbrales.\n\n';
  return salida;
}

/**
 * Analiza las filas de linea base (#186), excluyendo endpoints con errores de las conclusiones.
 */
export function analizarLineaBase(filas) {
  const validas = filas.filter((fila) => fila.peticiones > 0 && fila.errores === 0);
  const conErrores = filas.filter((fila) => fila.peticiones === 0 || fila.errores > 0);

  if (validas.length === 0) {
    return {
      validas,
      conErrores,
      masLento: null,
      menorThroughput: null,
      mayorRatioCola: null,
      coinciden: false,
    };
  }

  const masLento = [...validas].sort((a, b) => (b.p95 || 0) - (a.p95 || 0))[0];
  const menorThroughput = [...validas].sort(
    (a, b) => a.peticionesPorSegundo - b.peticionesPorSegundo,
  )[0];
  const mayorRatioCola = [...validas].sort((a, b) => (b.ratio || 0) - (a.ratio || 0))[0];

  return {
    validas,
    conErrores,
    masLento,
    menorThroughput,
    mayorRatioCola,
    coinciden: masLento.id === menorThroughput.id,
  };
}

/**
 * Evalua progresion de carga (#187) para localizar degradacion, incumplimiento de SLO y capacidad.
 */
export function evaluarSaturacion(filas, sloP95, sloErr) {
  let referenciaP95 = null;
  let puntoDegradacion = null;
  let puntoIncumplimientoSlo = null;
  let capacidadBajoSlo = null;

  const filasEvaluadas = filas.map((fila, indice) => {
    const descartadas = fila.descartadas || 0;
    const tieneMuestras = fila.peticiones > 0 && Number.isFinite(fila.p95);
    const tasaErroresValida = Number.isFinite(fila.tasaErrores);
    const cumpleSlo =
      tieneMuestras &&
      fila.p95 < sloP95 &&
      tasaErroresValida &&
      fila.tasaErrores < sloErr &&
      descartadas === 0;

    if (referenciaP95 === null && tieneMuestras && fila.p95 > 0) {
      referenciaP95 = fila.p95;
    }

    const anterior = indice > 0 ? filas[indice - 1] : null;
    const estancamientoThroughput =
      tieneMuestras &&
      anterior &&
      anterior.peticiones > 0 &&
      Number.isFinite(fila.carga) &&
      Number.isFinite(anterior.carga) &&
      fila.carga > anterior.carga &&
      fila.reqPerSec <= anterior.reqPerSec * 1.05;

    const degradada =
      tieneMuestras &&
      ((referenciaP95 !== null && fila.p95 > referenciaP95 * 1.5) ||
        descartadas > 0 ||
        estancamientoThroughput);

    const evaluada = {
      ...fila,
      descartadas,
      cumpleSlo,
      degradada: Boolean(degradada),
    };

    if (puntoDegradacion === null && evaluada.degradada) {
      puntoDegradacion = evaluada;
    }
    if (puntoIncumplimientoSlo === null && tieneMuestras && !cumpleSlo) {
      puntoIncumplimientoSlo = evaluada;
    }
    if (
      cumpleSlo &&
      (capacidadBajoSlo === null || evaluada.reqPerSec > capacidadBajoSlo.reqPerSec)
    ) {
      capacidadBajoSlo = evaluada;
    }

    return evaluada;
  });

  return {
    filasEvaluadas,
    referenciaP95,
    puntoDegradacion,
    puntoIncumplimientoSlo,
    capacidadBajoSlo,
  };
}

/**
 * Construye un payload valido para POST /auth/register del monolito (sin colisiones de username/email).
 */
export function construirPayloadRegistro(prefijo, runTag, vu, iter, password, dominio = 'perf.local') {
  const prefijoLimpio =
    String(prefijo || 'k6')
      .replace(/[^a-zA-Z0-9._-]/g, '')
      .slice(0, 6) || 'k6';
  const etiqueta =
    String(runTag || 'run')
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(-6) || 'run';
  const sufijo = `${etiqueta}_${vu}_${iter}`;
  const maxPrefijo = Math.max(1, 30 - sufijo.length - 1);
  const username = `${prefijoLimpio.slice(0, maxPrefijo)}_${sufijo}`.slice(0, 30);
  const email = `${username.toLowerCase()}@${dominio}`;

  return {
    username,
    email,
    password,
  };
}

/**
 * Construye un payload valido para POST /incidents en el monolito (titulo 4-35 chars, Malaga bbox).
 * No envia address para evitar contencion artificial de upsert ni dependencias posteriores al monolito.
 */
export function construirPayloadIncidencia(indice = 0, categoryIds = [], aleatorio = Math.random) {
  const listaTitulos = TITULOS_LLUVIA;
  const idxTitulo = Math.abs(Math.trunc(indice)) % listaTitulos.length;
  const latitude = Number((36.68 + aleatorio() * 0.08).toFixed(6));
  const longitude = Number((-4.48 + aleatorio() * 0.12).toFixed(6));

  const body = {
    title: listaTitulos[idxTitulo],
    description: 'Incidencia generada por prueba de rendimiento k6.',
    latitude,
    longitude,
  };

  if (Array.isArray(categoryIds) && categoryIds.length > 0) {
    body.categoryId = categoryIds[Math.abs(Math.trunc(indice)) % categoryIds.length];
  }

  return body;
}
