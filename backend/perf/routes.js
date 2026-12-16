import { check } from 'k6';
import http from 'k6/http';
import { BASE_URL, ENDPOINTS, TOKEN, validateEndpoint } from './lib/common.js';

const ROUTE = __ENV.ROUTE || '';
const INCIDENT_ID = __ENV.INCIDENT_ID || '';
const LOGIN_USERNAME = __ENV.LOGIN_USERNAME || '';
const LOGIN_PASSWORD = __ENV.LOGIN_PASSWORD || '';
const REGISTER_PASSWORD = __ENV.REGISTER_PASSWORD || '';
const PHOTO_PATH = __ENV.PHOTO_PATH || '';

const ROUTES = [
  ...ENDPOINTS.map((endpoint) => endpoint.id),
  ...(INCIDENT_ID ? [] : ['incident_detail', 'incident_assignments']),
  'auth_login',
  'auth_register',
  'incident_create',
  'incident_images',
  'incident_status',
  'incident_priority',
  'incident_assignment',
];
const ROUTES_MUTANTES = [
  'auth_register',
  'incident_create',
  'incident_images',
  'incident_status',
  'incident_priority',
  'incident_assignment',
];

if (!ROUTES.includes(ROUTE)) {
  throw new Error(`ROUTE debe ser uno de: ${ROUTES.join(', ')}.`);
}
if (ROUTES_MUTANTES.includes(ROUTE) && __ENV.ALLOW_MUTATIONS !== 'true') {
  throw new Error(
    `${ROUTE} modifica datos; configura ALLOW_MUTATIONS=true solo en un entorno de pruebas.`,
  );
}

const rutasPublicas = ['health', 'categories', 'auth_login', 'auth_register'];
const rutasConIncidencia = [
  'incident_detail',
  'incident_assignments',
  'incident_images',
  'incident_status',
  'incident_priority',
  'incident_assignment',
];
if (rutasConIncidencia.includes(ROUTE) && !INCIDENT_ID) {
  throw new Error(`${ROUTE} requiere INCIDENT_ID.`);
}
if (!['health', 'categories', 'auth_login', 'auth_register'].includes(ROUTE) &&
  !TOKEN) {
  throw new Error(`${ROUTE} requiere TOKEN.`);
}
if (ROUTE === 'auth_login' && (!LOGIN_USERNAME || !LOGIN_PASSWORD)) {
  throw new Error('auth_login requiere LOGIN_USERNAME y LOGIN_PASSWORD.');
}
if (ROUTE === 'auth_register' && !REGISTER_PASSWORD) {
  throw new Error('auth_register requiere REGISTER_PASSWORD.');
}
if (ROUTE === 'incident_images' && !PHOTO_PATH) {
  throw new Error('incident_images requiere PHOTO_PATH a una imagen válida.');
}
if (ROUTE === 'incident_status' &&
  !['validated', 'rejected', 'in_progress', 'resolved', 'reopened', 'closed'].includes(__ENV.STATUS)) {
  throw new Error('incident_status requiere STATUS con una transición válida.');
}
if (ROUTE === 'incident_assignment' &&
  (!__ENV.DEPARTMENT_ID || !__ENV.TEAM_ID)) {
  throw new Error('incident_assignment requiere DEPARTMENT_ID y TEAM_ID válidos.');
}

const foto = ROUTE === 'incident_images' ? open(PHOTO_PATH, 'b') : null;

export const options = {
  vus: 1,
  iterations: 1,
  thresholds: { checks: ['rate==1'] },
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
};

function enviar(metodo, ruta, cuerpo, estadoEsperado, cabeceras = {}) {
  const headers = { Accept: 'application/json', ...cabeceras };
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
  if (typeof cuerpo === 'string' && !cabeceras['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const respuesta = http.request(
    metodo,
    `${BASE_URL}${ruta}`,
    cuerpo === undefined ? null : cuerpo,
    { headers, tags: { endpoint: ROUTE } },
  );
  check(respuesta, {
    [`${ROUTE}: HTTP ${estadoEsperado}`]: (r) => r.status === estadoEsperado,
  });
  return respuesta;
}

function uuidIncidencia() {
  return encodeURIComponent(INCIDENT_ID);
}

function comprobarJson(respuesta, descripcion, validar) {
  check(respuesta, {
    [`${ROUTE}: ${descripcion}`]: (r) => {
      try {
        return validar(JSON.parse(r.body));
      } catch {
        return false;
      }
    },
  });
}

export default function () {
  const endpoint = ENDPOINTS.find((item) => item.id === ROUTE);
  if (endpoint) {
    validateEndpoint(endpoint);
    const respuesta = enviar(endpoint.method, endpoint.path, undefined, 200);
    if (ROUTE === 'health') {
      comprobarJson(respuesta, 'contrato de salud', (json) => json.status === 'ok');
    } else if (ROUTE === 'categories' || ROUTE === 'incidents' || ROUTE === 'incident_assignments') {
      comprobarJson(respuesta, 'respuesta de tipo array', Array.isArray);
    } else if (ROUTE === 'assignment_options') {
      comprobarJson(
        respuesta,
        'catálogos de asignación',
        (json) => Array.isArray(json.departments) && Array.isArray(json.teams) && Array.isArray(json.technicians),
      );
    } else if (ROUTE === 'incident_map') {
      comprobarJson(
        respuesta,
        'respuesta de mapa',
        (json) => typeof json.mode === 'string' && Array.isArray(json.items),
      );
    } else if (ROUTE === 'auth_me') {
      comprobarJson(
        respuesta,
        'perfil autenticado',
        (json) => typeof json.userId === 'string' && typeof json.role === 'string',
      );
    } else if (ROUTE === 'incident_detail') {
      comprobarJson(
        respuesta,
        'detalle de incidencia',
        (json) => typeof json.id === 'string' && Array.isArray(json.images),
      );
    }
    return;
  }

  if (ROUTE === 'auth_login') {
    const respuesta = enviar(
      'POST',
      '/auth/login',
      JSON.stringify({ usernameOrEmail: LOGIN_USERNAME, password: LOGIN_PASSWORD }),
      200,
    );
    comprobarJson(
      respuesta,
      'emisión de accessToken',
      (json) => typeof json.accessToken === 'string' && json.accessToken.length > 0,
    );
    return;
  }

  if (ROUTE === 'auth_register') {
    const prefijo = (__ENV.REGISTER_USERNAME_PREFIX || 'k6')
      .replace(/[^a-zA-Z0-9._-]/g, '')
      .slice(0, 16) || 'k6';
    const marca = Date.now().toString();
    const cuerpo = {
      username: `${prefijo}-${marca.slice(-10)}`,
      email: `${prefijo}.${marca}@${__ENV.REGISTER_EMAIL_DOMAIN || 'example.com'}`,
      password: REGISTER_PASSWORD,
      ...( __ENV.REGISTER_PHONE ? { phone: __ENV.REGISTER_PHONE } : {}),
    };
    const respuesta = enviar('POST', '/auth/register', JSON.stringify(cuerpo), 201);
    comprobarJson(
      respuesta,
      'alta de ciudadano',
      (json) => typeof json.userId === 'string' && json.role === 'civic',
    );
    if (respuesta.status === 201) {
      console.log(`Ciudadano creado para prueba: ${cuerpo.username} (${cuerpo.email}).`);
    }
    return;
  }

  if (ROUTE === 'incident_create') {
    const marca = Date.now().toString().slice(-10);
    const cuerpo = {
      title: `K6-${marca}`,
      description: 'Incidencia creada por comprobación k6.',
      latitude: 36.7213,
      longitude: -4.4214,
    };
    const respuesta = enviar('POST', '/incidents', JSON.stringify(cuerpo), 201);
    comprobarJson(
      respuesta,
      'alta de incidencia',
      (json) => typeof json.id === 'string',
    );
    if (respuesta.status === 201) {
      const incidencia = JSON.parse(respuesta.body);
      console.log(`INCIDENT_ID creado para pruebas posteriores: ${incidencia.id}`);
    }
    return;
  }

  if (ROUTE === 'incident_images') {
    const archivo = http.file(
      foto,
      __ENV.PHOTO_FILENAME || 'k6-test.jpg',
      __ENV.PHOTO_MIME || 'image/jpeg',
    );
    const cuerpo = { images: archivo };
    const headers = __ENV.IDEMPOTENCY_KEY
      ? { 'Idempotency-Key': __ENV.IDEMPOTENCY_KEY }
      : {};
    const respuesta = enviar('POST', `/incidents/${uuidIncidencia()}/images`, cuerpo, 201, headers);
    comprobarJson(respuesta, 'galería de fotos', Array.isArray);
    return;
  }

  if (ROUTE === 'incident_status') {
    const cuerpo = {
      status: __ENV.STATUS,
      cause: __ENV.STATUS_CAUSE || 'Comprobación de ruta k6',
    };
    const respuesta = enviar(
      'PATCH',
      `/incidents/${uuidIncidencia()}/status`,
      JSON.stringify(cuerpo),
      200,
    );
    comprobarJson(
      respuesta,
      'incidencia actualizada',
      (json) =>
        typeof json.id === 'string' &&
        json.id.toLowerCase() === INCIDENT_ID.toLowerCase(),
    );
    return;
  }

  if (ROUTE === 'incident_priority') {
    const cuerpo = {
      priority: __ENV.PRIORITY || 'high',
      cause: __ENV.PRIORITY_CAUSE || 'Comprobación de ruta k6',
    };
    const respuesta = enviar(
      'PATCH',
      `/incidents/${uuidIncidencia()}/priority`,
      JSON.stringify(cuerpo),
      200,
    );
    comprobarJson(
      respuesta,
      'prioridad actualizada',
      (json) =>
        typeof json.id === 'string' &&
        json.id.toLowerCase() === INCIDENT_ID.toLowerCase(),
    );
    return;
  }

  if (ROUTE === 'incident_assignment') {
    const cuerpo = {
      departmentId: __ENV.DEPARTMENT_ID,
      teamId: __ENV.TEAM_ID,
      ...( __ENV.TECHNICIAN_ID ? { technicianId: __ENV.TECHNICIAN_ID } : {}),
      cause: __ENV.ASSIGNMENT_CAUSE || 'Comprobación de ruta k6',
    };
    const respuesta = enviar(
      'PATCH',
      `/incidents/${uuidIncidencia()}/assignment`,
      JSON.stringify(cuerpo),
      200,
    );
    comprobarJson(
      respuesta,
      'asignación actualizada',
      (json) =>
        typeof json.id === 'string' &&
        json.id.toLowerCase() === INCIDENT_ID.toLowerCase(),
    );
  }
}
