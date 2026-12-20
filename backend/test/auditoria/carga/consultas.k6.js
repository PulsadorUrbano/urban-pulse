import http from 'k6/http';
import { sleep } from 'k6';
import { Trend, Counter } from 'k6/metrics';

// Archivo privado temporal: nunca se copia su contenido a los resultados.
const config = JSON.parse(open(__ENV.AUDIT_CARGA_CONFIG));
const nombres = ['global', 'filtrado', 'cursor', 'detalle', 'indicadores'];
const metricas = Object.fromEntries(
  nombres.map((nombre) => [
    nombre,
    {
      duracion: new Trend('audit_' + nombre + '_ms', true),
      exito: new Trend('audit_' + nombre + '_exito_ms', true),
      peticiones: new Counter('audit_' + nombre + '_peticiones'),
      errores: new Counter('audit_' + nombre + '_errores'),
    },
  ]),
);
const thresholds = {};
for (const nombre of nombres) {
  thresholds['audit_' + nombre + '_ms'] = ['p(95)<500'];
  thresholds['audit_' + nombre + '_errores'] = ['count==0'];
  thresholds['audit_' + nombre + '_peticiones'] = ['count>0'];
}
export const options = {
  scenarios: {
    lecturas: {
      executor: 'constant-vus',
      vus: 5,
      duration: config.calentamientoS + config.duracionS + 's',
      gracefulStop: '5s',
    },
  },
  thresholds,
  summaryTrendStats: ['avg', 'min', 'max', 'p(50)', 'p(95)', 'p(99)', 'count'],
  systemTags: ['status', 'method', 'name', 'scenario'],
};

export function setup() {
  const espera = config.inicioEpochMs - Date.now();
  if (espera < -500) throw new Error('INICIO_TARDIO_K6');
  if (espera > 0) sleep(espera / 1000);
}

export default function () {
  const indice = (__ITER + __VU - 1) % nombres.length;
  const nombre = nombres[indice];
  const ruta = [
    '/audit/events?limit=20',
    '/audit/events?action=incident.priority_changed&actorType=service&limit=20',
    '/audit/events?limit=20&cursor=' + encodeURIComponent(config.cursor),
    '/audit/events/' +
      config.detalles[(__ITER + __VU) % config.detalles.length],
    '/audit/statistics',
  ][indice];
  const inicio = Date.now();
  const respuesta = http.get(config.url + ruta, {
    headers: { Authorization: 'Bearer ' + config.token },
    timeout: '3s',
    redirects: 0,
    tags: { name: nombre },
  });
  const duracion = Date.now() - inicio;
  let correcta =
    respuesta.status === 200 &&
    respuesta.headers['Cache-Control'] === 'no-store';
  try {
    const cuerpo = respuesta.json();
    correcta =
      correcta &&
      (nombre === 'detalle'
        ? cuerpo.eventId ===
          config.detalles[(__ITER + __VU) % config.detalles.length]
        : nombre === 'indicadores'
          ? cuerpo.total >= 10000 && Array.isArray(cuerpo.byAction)
          : Array.isArray(cuerpo.items) && cuerpo.items.length > 0);
  } catch {
    correcta = false;
  }
  const medidaDesde = config.inicioEpochMs + config.calentamientoS * 1000;
  if (inicio >= medidaDesde && inicio < medidaDesde + config.duracionS * 1000) {
    const m = metricas[nombre];
    m.peticiones.add(1);
    m.errores.add(correcta ? 0 : 1);
    m.duracion.add(duracion);
    if (correcta) m.exito.add(duracion);
  }
  sleep(0.1);
}

export function handleSummary(data) {
  const rutas = {};
  for (const nombre of nombres) {
    const valores = (sufijo) =>
      data.metrics['audit_' + nombre + sufijo]?.values ?? {};
    rutas[nombre] = {
      peticiones: valores('_peticiones').count ?? 0,
      errores: valores('_errores').count ?? 0,
      p95: valores('_ms')['p(95)'] ?? null,
      p50: valores('_ms')['p(50)'] ?? null,
      p99: valores('_ms')['p(99)'] ?? null,
      max: valores('_ms').max ?? null,
      p95Exitos: valores('_exito_ms')['p(95)'] ?? null,
    };
  }
  return {
    [__ENV.AUDIT_CARGA_RESUMEN]: JSON.stringify({
      rutas,
      duracionRealMs: data.state.testRunDurationMs,
    }),
  };
}
