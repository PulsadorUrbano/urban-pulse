import { check, sleep } from 'k6';
import http from 'k6/http';
import { Gauge } from 'k6/metrics';
import {
  construirPayloadIncidencia,
  construirPayloadRegistro,
} from './metricas.js';

export const BASE_URL = (__ENV.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');

// Compatibilidad dual: ADMIN_TOKEN / CITIZEN_TOKEN (preferido) o TOKEN unico legado.
export const ADMIN_TOKEN = __ENV.ADMIN_TOKEN || __ENV.TOKEN || '';
export const CITIZEN_TOKEN = __ENV.CITIZEN_TOKEN || __ENV.TOKEN || '';
export const TOKEN = __ENV.TOKEN || ADMIN_TOKEN || CITIZEN_TOKEN || '';

export const K6_ADMIN_USER = __ENV.K6_ADMIN_USER || 'k6_admin';
export const K6_ADMIN_PASS = __ENV.K6_ADMIN_PASS || 'K6PerfPass123!';
export const K6_CITIZEN_USER = __ENV.K6_CITIZEN_USER || 'k6_citizen';
export const K6_CITIZEN_PASS = __ENV.K6_CITIZEN_PASS || 'K6PerfPass123!';
export const K6_FIXED_ADMIN_ID = 'a6000000-0000-4000-8000-000000000001';
export const K6_FIXED_CITIZEN_ID = 'a6000000-0000-4000-8000-000000000002';
export const K6_FIXED_INCIDENT_ID = 'a6000000-0000-4000-8000-000000000101';
export const AUTO_LOGIN = __ENV.AUTO_LOGIN !== 'false';

const WARMUP_WAIT_RAW = __ENV.WARMUP_WAIT_S === undefined ? 2 : Number(__ENV.WARMUP_WAIT_S);
if (!Number.isFinite(WARMUP_WAIT_RAW) || WARMUP_WAIT_RAW < 0) {
  throw new Error('WARMUP_WAIT_S debe ser un numero mayor o igual que cero.');
}
export const WARMUP_WAIT_S = WARMUP_WAIT_RAW;

const CIVIC_ID = __ENV.CIVIC_ID || '';
const INCIDENT_ID = __ENV.INCIDENT_ID || '';
const RUN_TAG = (__ENV.K6_RUN_TAG || Date.now().toString(36)).slice(-6);

// Metricas dedicadas al arranque en frio (siempre separadas de las metricas de benchmark).
export const warmupDurationGauge = new Gauge('warmup_duration_ms');
export const warmupStatusGauge = new Gauge('warmup_status');
export const warmupWaitGauge = new Gauge('warmup_wait_s');

// Catalogo GET compatible con routes.js (contratos del monolito).
export const ENDPOINTS = [
  { id: 'health', method: 'GET', path: '/health', rolToken: 'none' },
  { id: 'categories', method: 'GET', path: '/categories', rolToken: 'none' },
  {
    id: 'incidents',
    method: 'GET',
    path: CIVIC_ID
      ? `/incidents?limit=10&civicId=${encodeURIComponent(CIVIC_ID)}`
      : '/incidents?limit=10',
    requiereToken: true,
    rolToken: CIVIC_ID && !__ENV.ADMIN_TOKEN ? 'citizen' : 'admin',
  },
  {
    id: 'assignment_options',
    method: 'GET',
    path: '/incidents/assignment-options',
    requiereToken: true,
    rolToken: 'admin',
  },
  {
    id: 'incident_map',
    method: 'GET',
    path: '/incidents/map?bbox=-4.5,36.6,-4.3,36.8&zoom=12&limit=100',
    requiereToken: true,
    rolToken: 'citizen',
  },
  {
    id: 'auth_me',
    method: 'GET',
    path: '/auth/me',
    requiereToken: true,
    rolToken: 'admin',
  },
  ...(INCIDENT_ID
    ? [
        {
          id: 'incident_detail',
          method: 'GET',
          path: `/incidents/${encodeURIComponent(INCIDENT_ID)}`,
          requiereToken: true,
          rolToken: 'admin',
        },
        {
          id: 'incident_assignments',
          method: 'GET',
          path: `/incidents/${encodeURIComponent(INCIDENT_ID)}/assignments`,
          requiereToken: true,
          rolToken: 'admin',
        },
      ]
    : []),
];

// Catalogo completo de benchmarks del monolito (lecturas + auth costoso + alta de incidencia).
// Excluye deliberadamente POST /incidents/:id/images (sin escrituras en S3) y rutas de microservicios.
export const BENCHMARK_ENDPOINTS = [
  { id: 'health', method: 'GET', path: '/health', rolToken: 'none' },
  { id: 'categories', method: 'GET', path: '/categories', rolToken: 'none' },
  { id: 'auth_me', method: 'GET', path: '/auth/me', requiereToken: true, rolToken: 'admin' },
  {
    id: 'incidents',
    method: 'GET',
    path: CIVIC_ID && !__ENV.ADMIN_TOKEN
      ? `/incidents?limit=10&civicId=${encodeURIComponent(CIVIC_ID)}`
      : '/incidents?limit=10',
    requiereToken: true,
    rolToken: CIVIC_ID && !__ENV.ADMIN_TOKEN ? 'citizen' : 'admin',
  },
  {
    id: 'assignment_options',
    method: 'GET',
    path: '/incidents/assignment-options',
    requiereToken: true,
    rolToken: 'admin',
  },
  {
    id: 'incident_map',
    method: 'GET',
    path: '/incidents/map?bbox=-4.5,36.6,-4.3,36.8&zoom=12&limit=100',
    requiereToken: true,
    rolToken: 'citizen',
  },
  {
    id: 'incident_detail',
    method: 'GET',
    path: '/incidents/:id',
    requiereToken: true,
    requiereIncidencia: true,
    rolToken: 'admin',
  },
  {
    id: 'incident_assignments',
    method: 'GET',
    path: '/incidents/:id/assignments',
    requiereToken: true,
    requiereIncidencia: true,
    rolToken: 'admin',
  },
  {
    id: 'auth_login',
    method: 'POST',
    path: '/auth/login',
    rolToken: 'none',
    esAuthCostosa: true,
  },
  {
    id: 'auth_register',
    method: 'POST',
    path: '/auth/register',
    rolToken: 'none',
    esAuthCostosa: true,
    esEscritura: true,
  },
  {
    id: 'incident_create',
    method: 'POST',
    path: '/incidents',
    requiereToken: true,
    rolToken: 'citizen',
    esEscritura: true,
  },
];

export function resolverToken(endpoint, contexto = {}) {
  const rol = endpoint.rolToken || (endpoint.requiereToken ? 'admin' : 'none');
  if (rol === 'none') return '';
  if (rol === 'admin') {
    return contexto.adminToken || ADMIN_TOKEN || TOKEN || '';
  }
  if (rol === 'citizen') {
    if (endpoint.id === 'incident_map') {
      return contexto.citizenToken || CITIZEN_TOKEN || contexto.adminToken || ADMIN_TOKEN || TOKEN || '';
    }
    return contexto.citizenToken || CITIZEN_TOKEN || TOKEN || '';
  }
  return TOKEN || '';
}

export function validateEndpoint(endpoint, opciones = {}) {
  if (!endpoint.requiereToken) return;
  const permitirAutoLogin = opciones.permitirAutoLogin === true && AUTO_LOGIN;
  if (permitirAutoLogin) return;
  const token = resolverToken(endpoint);
  if (!token) {
    const variable = endpoint.rolToken === 'citizen' ? 'CITIZEN_TOKEN o TOKEN' : 'ADMIN_TOKEN o TOKEN';
    throw new Error(`El endpoint ${endpoint.id} requiere configurar ${variable}.`);
  }
}

export function peticionSetup(method, path, body = null, token = '', extraTags = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== null && body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  return http.request(
    method,
    `${BASE_URL}${path}`,
    body === null || body === undefined ? null : JSON.stringify(body),
    {
      headers,
      tags: { k6_role: 'setup', benchmark: 'false', ...extraTags },
    },
  );
}

/**
 * Ejecuta exactamente UNA peticion inicial de arranque en frio y la descarta del benchmark.
 */
export function ejecutarWarmup(endpoint, opciones = {}) {
  const method = endpoint.method || 'GET';
  const path = endpoint.path || '/categories';
  const token = opciones.token !== undefined ? opciones.token : resolverToken(endpoint, opciones.contexto);

  const respuesta = peticionSetup(method, path, opciones.body ?? null, token, {
    k6_role: 'warmup',
    benchmark: 'false',
    endpoint: endpoint.id || 'warmup',
  });

  const durationMs = respuesta.timings?.duration ?? 0;
  const status = respuesta.status ?? 0;
  const ok = status >= 200 && status < 300;
  const waitSeconds = opciones.waitSeconds !== undefined ? opciones.waitSeconds : WARMUP_WAIT_S;

  warmupDurationGauge.add(durationMs);
  warmupStatusGauge.add(status);
  warmupWaitGauge.add(waitSeconds);

  console.log(
    `[warmup] ${method} ${path} -> HTTP ${status} en ${durationMs.toFixed(1)} ms (descartada; espera previa: ${waitSeconds}s)`,
  );

  return {
    method,
    path,
    status,
    durationMs,
    ok,
    waitSeconds,
    response: respuesta,
  };
}

export function esperarTrasWarmup(waitSeconds = WARMUP_WAIT_S) {
  if (waitSeconds > 0) {
    sleep(waitSeconds);
  }
}

export function iniciarSesionSetup(usernameOrEmail, password) {
  const respuesta = peticionSetup('POST', '/auth/login', { usernameOrEmail, password });
  if (respuesta.status !== 200) {
    throw new Error(
      `Auto-login fallido para ${usernameOrEmail} (HTTP ${respuesta.status}). Ejecuta bootstrap-k6.sql o pasa ADMIN_TOKEN/CITIZEN_TOKEN.`,
    );
  }
  const cuerpo = JSON.parse(respuesta.body);
  if (!cuerpo?.accessToken) {
    throw new Error(`POST /auth/login no devolvio accessToken para ${usernameOrEmail}.`);
  }
  return cuerpo.accessToken;
}

export function asegurarTokensSetup({ necesitaAdmin = false, necesitaCitizen = false } = {}) {
  let adminToken = ADMIN_TOKEN;
  let citizenToken = CITIZEN_TOKEN;

  if (necesitaAdmin && !adminToken && AUTO_LOGIN) {
    adminToken = iniciarSesionSetup(K6_ADMIN_USER, K6_ADMIN_PASS);
  }
  if (necesitaCitizen && !citizenToken && AUTO_LOGIN) {
    citizenToken = iniciarSesionSetup(K6_CITIZEN_USER, K6_CITIZEN_PASS);
  }
  if (necesitaAdmin && !adminToken) {
    throw new Error('Falta ADMIN_TOKEN (o TOKEN) para operaciones de administracion.');
  }
  if (necesitaCitizen && !citizenToken) {
    throw new Error('Falta CITIZEN_TOKEN (o TOKEN) para operaciones de ciudadano.');
  }
  return { adminToken, citizenToken };
}

export function descubrirCategoriasSetup(respuestaExistente = null) {
  let respuesta = respuestaExistente;
  if (!respuesta || respuesta.status !== 200) {
    respuesta = peticionSetup('GET', '/categories');
  }
  if (respuesta.status !== 200) return [];
  try {
    const categorias = JSON.parse(respuesta.body);
    if (!Array.isArray(categorias)) return [];
    return categorias
      .map((cat) => cat?.id)
      .filter((id) => typeof id === 'string' && id.length > 0);
  } catch {
    return [];
  }
}

export function descubrirCiudadanoSetup(citizenToken) {
  if (__ENV.FILTER_CIVIC_ID) return __ENV.FILTER_CIVIC_ID;
  if (__ENV.CIVIC_ID) return __ENV.CIVIC_ID;
  if (citizenToken) {
    const respuesta = peticionSetup('GET', '/auth/me', null, citizenToken);
    if (respuesta.status === 200) {
      try {
        const perfil = JSON.parse(respuesta.body);
        if (typeof perfil?.userId === 'string' && perfil.userId.length > 0) {
          return perfil.userId;
        }
      } catch {
        // continuar con valor fijo
      }
    }
  }
  return K6_FIXED_CITIZEN_ID;
}

export function descubrirIncidenciaSetup(adminToken) {
  if (__ENV.INCIDENT_ID) return __ENV.INCIDENT_ID;
  if (!adminToken) return K6_FIXED_INCIDENT_ID;

  const fija = peticionSetup('GET', `/incidents/${K6_FIXED_INCIDENT_ID}`, null, adminToken);
  if (fija.status === 200) return K6_FIXED_INCIDENT_ID;

  const listado = peticionSetup('GET', '/incidents?limit=1', null, adminToken);
  if (listado.status === 200) {
    try {
      const items = JSON.parse(listado.body);
      if (Array.isArray(items) && items.length > 0 && typeof items[0]?.id === 'string') {
        return items[0].id;
      }
    } catch {
      // continuar
    }
  }
  throw new Error(
    'No se encontro ninguna incidencia existente en la BD para probar GET /incidents/:id. Ejecuta bootstrap-k6.sql o define INCIDENT_ID.',
  );
}

export function call(endpoint, tags = {}, body = endpoint.body, opciones = {}) {
  const headers = { Accept: 'application/json' };
  const token =
    opciones.token !== undefined
      ? opciones.token
      : resolverToken(endpoint, opciones.contexto);

  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined && body !== null) {
    headers['Content-Type'] = 'application/json';
  }

  const ruta = opciones.path || endpoint.path;
  const respuesta = http.request(
    endpoint.method,
    `${BASE_URL}${ruta}`,
    body === undefined || body === null ? null : JSON.stringify(body),
    {
      headers,
      tags: { benchmark: 'true', endpoint: endpoint.id, ...tags },
    },
  );
  check(respuesta, {
    'respuesta 2xx': (r) => r.status >= 200 && r.status < 300,
  });
  return respuesta;
}

export function callBenchmarkEndpoint(endpoint, contexto = {}, extraTags = {}, vu = 1, iter = 0) {
  let ruta = endpoint.path;
  let body;

  if (endpoint.requiereIncidencia) {
    const incidentId = contexto.incidentId || K6_FIXED_INCIDENT_ID;
    ruta = endpoint.path.replace(':id', encodeURIComponent(incidentId));
  }

  if (endpoint.id === 'auth_login') {
    body = {
      usernameOrEmail: __ENV.LOGIN_USERNAME || K6_CITIZEN_USER,
      password: __ENV.LOGIN_PASSWORD || K6_CITIZEN_PASS,
    };
  } else if (endpoint.id === 'auth_register') {
    body = construirPayloadRegistro('k6reg', RUN_TAG, vu, iter, K6_CITIZEN_PASS);
  } else if (endpoint.id === 'incident_create') {
    body = construirPayloadIncidencia(vu * 100000 + iter, contexto.categoryIds || []);
  }

  return call(endpoint, extraTags, body, { path: ruta, contexto });
}
