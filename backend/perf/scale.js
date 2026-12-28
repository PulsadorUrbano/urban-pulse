import exec from 'k6/execution';
import { ENDPOINTS, call, validateEndpoint } from './lib/common.js';

const DATASET_SIZE = Number(__ENV.DATASET_SIZE);
const INDEX_VARIANT = __ENV.INDEX_VARIANT || 'actual';
const FILTER_CIVIC_ID = __ENV.FILTER_CIVIC_ID || '';
const ORDER = __ENV.ORDER || 'newest';
const PAGE_SIZE = Number(__ENV.PAGE_SIZE || 100);
const VUS = Number(__ENV.VUS || 10);
const DURATION_S = Number(__ENV.DURATION_S || 60);
const GAP_S = Number(__ENV.GAP_S || 5);
const BENCHMARK_HOST = __ENV.BENCHMARK_HOST || 'sin-especificar';
const REVISION = __ENV.REVISION || 'sin-especificar';

if (!Number.isSafeInteger(DATASET_SIZE) || DATASET_SIZE < 1) {
  throw new Error('DATASET_SIZE debe indicar el número de incidencias preparadas.');
}
if (!/^[a-zA-Z0-9_-]+$/.test(INDEX_VARIANT)) {
  throw new Error('INDEX_VARIANT solo puede contener letras, números, guiones y _.');
}
if (!['newest', 'oldest'].includes(ORDER)) {
  throw new Error('ORDER debe ser newest u oldest.');
}
if (
  !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    FILTER_CIVIC_ID,
  )
) {
  throw new Error('FILTER_CIVIC_ID debe ser el UUID de un ciudadano con incidencias.');
}
if (!Number.isInteger(PAGE_SIZE) || PAGE_SIZE < 1 || PAGE_SIZE > 100) {
  throw new Error('PAGE_SIZE debe estar entre 1 y 100.');
}
if (!Number.isInteger(VUS) || VUS < 1) {
  throw new Error('VUS debe ser un entero mayor que cero.');
}
if (!Number.isInteger(DURATION_S) || DURATION_S < 1) {
  throw new Error('DURATION_S debe ser un entero mayor que cero.');
}
if (!Number.isInteger(GAP_S) || GAP_S < 0) {
  throw new Error('GAP_S debe ser un entero igual o mayor que cero.');
}

const endpointIncidencias = ENDPOINTS.find((endpoint) => endpoint.id === 'incidents');
if (!endpointIncidencias) {
  throw new Error('No se encuentra GET /incidents en el catálogo de pruebas.');
}
validateEndpoint(endpointIncidencias);

const operaciones = [
  { id: 'pagina_inicial', descripcion: 'Primera página global' },
  { id: 'filtrado', descripcion: 'Primera página filtrada por ciudadano' },
  { id: 'paginacion', descripcion: 'Página siguiente mediante cursor' },
];

function construirRuta(civicId, cursor) {
  const parametros = [`limit=${PAGE_SIZE}`, `order=${ORDER}`];
  if (civicId) parametros.push(`civicId=${encodeURIComponent(civicId)}`);
  if (cursor) parametros.push(`cursor=${encodeURIComponent(cursor)}`);
  return `/incidents?${parametros.join('&')}`;
}

function etiquetas(operacion) {
  return {
    operation: operacion,
    dataset_size: String(DATASET_SIZE),
    index_variant: INDEX_VARIANT,
    order: ORDER,
  };
}

function obtenerCursor(respuesta, descripcion) {
  if (respuesta.status !== 200) {
    throw new Error(`No se pudo preparar el cursor para ${descripcion}; HTTP ${respuesta.status}.`);
  }
  const cursor =
    respuesta.headers['X-Next-Cursor'] || respuesta.headers['x-next-cursor'];
  if (!cursor) {
    throw new Error(
      `No hay X-Next-Cursor para ${descripcion}; comprueba que existan más de ${PAGE_SIZE} incidencias.`,
    );
  }
  return cursor;
}

export function setup() {
  const respuesta = call(
    { ...endpointIncidencias, path: construirRuta(undefined, undefined) },
    etiquetas('preparacion_cursor'),
  );
  return {
    cursor: obtenerCursor(respuesta, 'la paginación global'),
  };
}

const escenarios = {};
const umbrales = {};

operaciones.forEach((operacion, indice) => {
  escenarios[operacion.id] = {
    executor: 'constant-vus',
    vus: VUS,
    duration: `${DURATION_S}s`,
    startTime: `${indice * (DURATION_S + GAP_S)}s`,
    tags: {
      operation: operacion.id,
      dataset_size: String(DATASET_SIZE),
      index_variant: INDEX_VARIANT,
    },
  };
  umbrales[`http_req_duration{operation:${operacion.id}}`] = ['max>=0'];
  umbrales[`http_reqs{operation:${operacion.id}}`] = ['count>=0'];
  umbrales[`http_req_failed{operation:${operacion.id}}`] = ['rate>=0'];
});

export const options = {
  scenarios: escenarios,
  thresholds: umbrales,
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
};

export default function (datosPreparacion) {
  const operacion = exec.scenario.name;
  let civicId;
  let cursor;

  if (operacion === 'filtrado') civicId = FILTER_CIVIC_ID;
  if (operacion === 'paginacion') cursor = datosPreparacion.cursor;

  call(
    {
      ...endpointIncidencias,
      path: construirRuta(civicId, cursor),
    },
    etiquetas(operacion),
  );
}

const formato = (valor) =>
  Number.isFinite(valor) ? valor.toFixed(1) : '-';

export function handleSummary(data) {
  let salida = `\n## Escalabilidad de consultas: ${DATASET_SIZE} incidencias\n\n`;
  salida += `Variante de índice: ${INDEX_VARIANT}. Orden: ${ORDER}. Equipo: ${BENCHMARK_HOST}. Revisión: ${REVISION}.\n`;
  salida += `Configuración: ${VUS} VUs, ${DURATION_S}s por operación, pausa ${GAP_S}s, página ${PAGE_SIZE}.\n\n`;
  salida += 'El tamaño es el valor indicado por quien ejecuta la prueba; el endpoint no expone un total y el script no cuenta ni modifica filas.\n\n';
  salida += '| operación | consulta | req/s | p50 (ms) | p95 (ms) | p99 (ms) | peticiones | errores | error % |\n';
  salida += '|---|---|---:|---:|---:|---:|---:|---:|---:|\n';

  operaciones.forEach((operacion) => {
    const filtro = `{operation:${operacion.id}}`;
    const duracion = data.metrics[`http_req_duration${filtro}`]?.values || {};
    const peticiones = data.metrics[`http_reqs${filtro}`]?.values.count || 0;
    const tasaErrores = data.metrics[`http_req_failed${filtro}`]?.values.rate || 0;
    salida += `| ${operacion.id} | ${operacion.descripcion} | `;
    salida += `${(peticiones / DURATION_S).toFixed(1)} | ${formato(duracion.med)} | `;
    salida += `${formato(duracion['p(95)'])} | ${formato(duracion['p(99)'])} | `;
    salida += `${peticiones} | ${Math.round(tasaErrores * peticiones)} | `;
    salida += `${(tasaErrores * 100).toFixed(2)}% |\n`;
  });

  salida += '\n### Alcance del contrato actual\n\n';
  salida += `- Todas las consultas envían \`order=${ORDER}\`: fecha de creación ${ORDER === 'newest' ? 'descendente' : 'ascendente'} e ID ascendente para desempates.\n`;
  salida += '- No existe un endpoint de estadísticas agregadas; esa operación no se ejecuta ni se simula.\n';
  salida += '- El cursor se obtiene antes de iniciar los escenarios y no forma parte de las latencias medidas.\n';
  salida += '- `INDEX_VARIANT` es una etiqueta declarada, no una comprobación del índice instalado en PostgreSQL.\n';

  const nombre = `scale_${DATASET_SIZE}_${INDEX_VARIANT}_${ORDER}`;
  return {
    stdout: salida,
    [`${nombre}.md`]: salida,
    [`${nombre}.json`]: JSON.stringify(data, null, 2),
  };
}
