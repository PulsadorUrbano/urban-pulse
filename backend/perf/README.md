# Pruebas de rendimiento

`baseline.js` mide rutas individuales. `stress.js` compara creación de incidencias con consultas concurrentes y muestra las fases normal, pico y recuperación.

## Requisitos y ejecución

Se necesita k6 instalado y disponible en `PATH`. Desde `backend/`, ejecutar:

```sh
pnpm run perf:baseline
```

Por defecto apunta a `http://localhost:3000`, usa 10 VUs durante 120 segundos por endpoint y deja 10 segundos entre escenarios. La prueba completa tarda varios minutos. Los informes se escriben en el directorio de ejecución como `baseline_resultados.md` y `baseline_raw.json`.

## Endpoints

El catálogo compartido por ambos scripts incluye:

| Identificador | Ruta | Requisitos |
|---|---|---|
| `health` | `GET /health` | Público. |
| `categories` | `GET /categories` | PostgreSQL disponible. |
| `incidents` | `GET /incidents?limit=10` | JWT de `admin`/`administrative`; para un ciudadano, configura su `CIVIC_ID` propio. |
| `assignment_options` | `GET /incidents/assignment-options` | JWT de `admin`, `administrative` o `department`. |
| `auth_me` | `GET /auth/me` | JWT vigente de un usuario existente. |
| `incident_detail` | `GET /incidents/:id` | JWT y `INCIDENT_ID` accesible para ese usuario. |
| `incident_assignments` | `GET /incidents/:id/assignments` | JWT, `INCIDENT_ID` accesible y rol operador. |

Los dos últimos se incluyen únicamente al definir `INCIDENT_ID`. Los endpoints que consultan datos requieren PostgreSQL disponible.

Se pueden seleccionar uno o varios identificadores separados por comas con `ENDPOINTS`. Por ejemplo, para una comprobación breve solo de salud:

```sh
BASE_URL=http://localhost:3000 ENDPOINTS=health VUS=1 DURATION_S=2 GAP_S=0 pnpm run perf:baseline
```

Para el resto de escenarios, configura `TOKEN` y, si seleccionas `incident_detail`, `INCIDENT_ID`. Puedes ajustar `BASE_URL`, `VUS`, `DURATION_S` y `GAP_S` para apuntar a un entorno autorizado y controlar la duración. La prueba comprueba respuestas 2xx y resume latencia, errores y throughput por endpoint.

Los endpoints protegidos requieren `TOKEN`. Para el escenario específico de creación concurrente y lectura, consulta la siguiente sección.

## Pico concurrente de creación y consultas

`stress.js` admite `MODE=create`, `MODE=map` o `MODE=mixed` (predeterminado). Usa `POST /incidents` para las altas con un cuerpo válido para el backend actual. El JWT debe pertenecer a un ciudadano activo; en modo mixto, configura también `CIVIC_ID` con el ID propio de ese ciudadano para autorizar la consulta.

El backend actual no implementa `GET /incidents/map` ni devuelve coordenadas en el listado. Por eso `map` consulta `GET /incidents?limit=100` como aproximación de lectura, no como benchmark de un mapa geoespacial. `MAP_PATH` permite sustituir esa ruta cuando exista un endpoint de mapa real. El listado exige JWT y, si el token es de ciudadano, `CIVIC_ID` propio.

```sh
BASE_URL=http://localhost:3000 TOKEN='<jwt-ciudadano>' CIVIC_ID='<uuid-propio>' MODE=mixed pnpm run perf:stress
```

Por defecto las tasas base son 4 altas/s y 20 lecturas/s; el pico multiplica ambas por 10. Las fases duran 120 s normal, 10 s de subida, 120 s de pico, 10 s de bajada y 180 s de recuperación. La carga mixta completa dura 440 s. Se puede ajustar con `BASE_CREATE`, `BASE_MAP`, `FACTOR`, `NORMAL_S`, `SURGE_S`, `PEAK_S`, `FALL_S`, `RECOVERY_S`, `PREALLOCATED_VUS`, `MAX_VUS`, `MAP_LIMIT` y `SLO_P95`/`SLO_ERR`.

La tasa configurada puede generar miles de incidencias persistidas (aproximadamente 6.400 altas con los valores predeterminados). Ejecuta el benchmark solo en un entorno de pruebas aislado, con autorización y una base de datos cuyos datos se puedan conservar o limpiar de forma controlada. El script no borra incidencias. El informe `spike_<modo>.md` incluye fases, latencias, errores, peticiones descartadas y recuperación; también guarda el JSON crudo.

Para comparar resultados entre issues de benchmark, ejecutad los mismos parámetros en el mismo equipo y entorno, y registrad la revisión del código, recursos asignados al backend y PostgreSQL, configuración de base de datos y estado/cantidad de datos iniciales. El informe registra los parámetros de carga, pero no puede verificar por sí solo que el hardware o los datos sean idénticos.

El informe mide resultados HTTP y peticiones descartadas; no atribuye por sí solo la degradación a CPU, conexiones o consultas PostgreSQL. Para esa conclusión, correlacionadlo con las métricas del backend y de la base de datos recogidas durante la misma ejecución.

Ejemplo corto para comprobar la configuración sin lanzar un pico grande:

```sh
BASE_URL=http://localhost:3000 TOKEN='<jwt-ciudadano>' CIVIC_ID='<uuid-propio>' MODE=mixed BASE_CREATE=1 BASE_MAP=2 FACTOR=2 NORMAL_S=2 SURGE_S=1 PEAK_S=2 FALL_S=1 RECOVERY_S=2 PREALLOCATED_VUS=10 MAX_VUS=20 pnpm run perf:stress
```
