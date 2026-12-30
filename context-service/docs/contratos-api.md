# Contratos HTTP, catálogo de fuentes y trazabilidad de `context-service`

Este documento especifica el contrato exacto de la API de solo lectura de `context-service`, el catálogo de las 11 fuentes externas ingeridas y la matriz de trazabilidad frente a las issues de la Fase 1 (`#237`–`#244`) y el [ADR 0010](../../docs/adr/0010-microservicio-datos-externos.md).

La documentación interactiva OpenAPI se publica en `GET /docs` (por defecto `http://127.0.0.1:3002/docs`). Para el arranque y la configuración del servicio, consulta el [README de `context-service`](../README.md) y la [guía de despliegue](../../docs/deployment.md).

---

## 1. Contratos de endpoints HTTP

### 1.1. `GET /health`

Comprueba la disponibilidad del servicio y verifica la conectividad real contra `context-db` ejecutando `SELECT 1`.

- **Parámetros:** ninguno.
- **Respuesta `200 OK`:** el servicio está operativo y `context-db` responde.

```json
{
  "status": "ok",
  "database": "up",
  "timestamp": "2026-12-06T10:00:00.000Z"
}
```

- **Respuesta `503 Service Unavailable`:** `context-db` no está accesible o la consulta de verificación falla.

```json
{
  "status": "error",
  "database": "down",
  "timestamp": "2026-12-06T10:00:00.000Z"
}
```

---

### 1.2. `GET /v1/context`

Agrega y devuelve el contexto territorial, demográfico, meteorológico, de tráfico y de activos urbanos cercanos para unas coordenadas dentro del término municipal de Málaga y un instante temporal determinado.

#### Parámetros de consulta (*query string*)

| Parámetro | Tipo | Obligatorio | Valor por defecto | Reglas de validación |
| --- | --- | --- | --- | --- |
| `lat` | `number` | Sí | — | Número finito en el rango `[-90, 90]` (latitud WGS84). |
| `lon` | `number` | Sí | — | Número finito en el rango `[-180, 180]` (longitud WGS84). |
| `at` | `string` | No | Instante actual del servidor (UTC) | Fecha/hora válida en formato ISO-8601 parseable por `Date.parse`. |
| `radius` | `number` | No | `250` | Número finito en metros dentro del rango `[10, 2000]`. |

#### Validación geográfica del término municipal de Málaga

Tras validar los parámetros sintácticos, `ContextService` verifica que el punto `(lon, lat)` pertenece al término municipal de Málaga:

1. Si la tabla `neighbourhood` contiene polígonos cargados, se evalúa `ST_Covers(geom, ST_SetSRID(ST_MakePoint(lon, lat), 4326))`. Si ningún barrio cubre el punto, se rechaza la petición con `400 Bad Request`.
2. Si la tabla `neighbourhood` aún está vacía (antes de la primera carga exitosa), se aplica una caja delimitadora de respaldo (*fallback bbox*): latitud `[36.64, 36.88]` y longitud `[-4.62, -4.25]`. Si cae dentro, la respuesta continúa con `neighbourhood.data = null` y `neighbourhood.stale = true`; si cae fuera, se responde `400 Bad Request`.

#### Errores de validación (`400 Bad Request`)

NestJS devuelve un objeto de error estándar (`statusCode: 400`, `error: "Bad Request"`) con el mensaje concreto del parámetro inválido:

- `El parametro "lat" es obligatorio.`
- `El parametro "lat" debe ser un numero finito entre -90 y 90.`
- `El parametro "lon" es obligatorio.`
- `El parametro "lon" debe ser un numero finito entre -180 y 180.`
- `El parametro "at" debe ser una fecha ISO-8601 valida.`
- `El parametro "radius" debe ser un numero finito entre 10 y 2000.`
- `Las coordenadas indicadas estan fuera del termino municipal de Malaga.`

Ejemplo de respuesta `400`:

```json
{
  "message": "Las coordenadas indicadas estan fuera del termino municipal de Malaga.",
  "error": "Bad Request",
  "statusCode": 400
}
```

#### Criterios de resolución espacial y temporal

- **Barrio (`neighbourhood`)**: polígono en `neighbourhood` que cubre `(lon, lat)` mediante `ST_Covers`.
- **Población (`population`)**: registro más reciente (`ORDER BY year DESC`) en `population_stat` para el `code` del barrio resuelto.
- **Observación meteorológica (`weather.data.observation`)**: registro de la estación `6155A` más cercano al instante `at` dentro de la ventana `[at - 24h, at + 1h]`.
- **Predicción horaria (`weather.data.forecast`)**: tramo horario del municipio `29067` con `valid_from <= at < valid_to`, priorizando la emisión más reciente (`ORDER BY issued_at DESC`).
- **Avisos meteorológicos (`weather.data.warnings`)**: avisos en `weather_warning` vigentes en el instante `at` (`msg_type IN ('Alert', 'Update')`, `sent_at <= at`, `COALESCE(onset_at, effective_at, sent_at) <= at`, `expires_at >= at` y `(superseded_at IS NULL OR superseded_at > at)`) cuya geometría sea nula o cubra `(lon, lat)` mediante `ST_Covers`, ordenados por `sent_at DESC`. Esto conserva la trazabilidad histórica: un aviso sustituido (`Update`) o cancelado (`Cancel`) en un instante posterior sigue devolviéndose para consultas con `at` anterior a la transición, y una actualización no aparece antes de su emisión (`sent_at`).
- **Cortes de tráfico (`trafficRestrictions`)**: registros en `traffic_restriction` dentro de `radius` metros usando `ST_DWithin(geom::geography, punto::geography, radius)` y vigentes en `at` (`(starts_at IS NULL OR starts_at <= at) AND (ends_at IS NULL OR ends_at >= at)`), ordenados por `distanceMeters ASC` (máximo 50 resultados, distancia redondeada a 1 decimal).
- **Elementos urbanos (`urbanFeatures`)**: registros en `urban_feature` dentro de `radius` metros usando `ST_DWithin` sobre geografía WGS84, ordenados por `distanceMeters ASC` (máximo 50 resultados, distancia redondeada a 1 decimal).

#### Semántica de `dataAsOf`, `stale` y `attribution` por bloque

Cada bloque principal (`neighbourhood`, `population`, `weather`, `trafficRestrictions`, `urbanFeatures`) envuelve su contenido en la estructura uniforme `ContextBlock<T>`:

- `data`: carga útil del bloque (`null` si no hay coincidencia o datos cargados en bloques de entidad única; arreglo vacío `[]` en colecciones).
- `dataAsOf`: fecha ISO-8601 UTC más reciente entre los registros devueltos y el `last_data_as_of` de las fuentes asociadas al bloque (`null` si nunca se ha ingerido información).
- `stale`: booleano que indica si el bloque se apoya en datos desactualizados o inexistentes según las reglas de frescura detalladas en la sección 1.4.
  - En `neighbourhood`, `population` y `trafficRestrictions`: deriva directamente del estado de su fuente individual.
  - En `weather`: es `true` si cualquiera de las tres fuentes AEMET (`aemet_observation`, `aemet_forecast`, `aemet_warning`) está `stale`.
  - En `urbanFeatures`: es `true` si no hay fuentes urbanas habilitadas o si cualquiera de las fuentes habilitadas (`malaga_containers_*` y `malaga_drinking_fountains`) está `stale`.
- `attribution`: texto de atribución legal procedente del catálogo `data_source` (con respaldo a las constantes oficiales de Málaga Datos Abiertos o AEMET).

#### Ejemplo de respuesta `200 OK`

```json
{
  "query": {
    "lat": 36.7213,
    "lon": -4.4214,
    "at": "2026-12-06T10:00:00.000Z",
    "radius": 250
  },
  "neighbourhood": {
    "data": {
      "code": "001",
      "name": "Centro Historico",
      "districtCode": "1",
      "districtName": "Centro"
    },
    "dataAsOf": "2026-12-01T00:00:00.000Z",
    "stale": false,
    "attribution": "Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0)"
  },
  "population": {
    "data": {
      "neighbourhoodCode": "001",
      "year": 2021,
      "total": 4321,
      "men": 2100,
      "women": 2221
    },
    "dataAsOf": "2021-01-01T00:00:00.000Z",
    "stale": false,
    "attribution": "Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0)"
  },
  "weather": {
    "data": {
      "observation": {
        "stationId": "6155A",
        "stationName": "MALAGA AEROPUERTO",
        "observedAt": "2026-12-06T09:00:00.000Z",
        "temperatureC": 18.4,
        "minTemperatureC": 16.2,
        "maxTemperatureC": 19.1,
        "humidityPct": 62,
        "precipitationMm": 0,
        "windSpeedKmh": 11.5,
        "windGustKmh": 22.0,
        "windDirectionDeg": 145,
        "pressureHpa": 1018.2
      },
      "forecast": {
        "municipalityCode": "29067",
        "municipalityName": "Malaga",
        "issuedAt": "2026-12-06T06:00:00.000Z",
        "validFrom": "2026-12-06T10:00:00.000Z",
        "validTo": "2026-12-06T11:00:00.000Z",
        "temperatureC": 19,
        "feelsLikeC": 19,
        "humidityPct": 58,
        "precipitationMm": 0,
        "precipitationProbPct": 10,
        "windSpeedKmh": 15,
        "windDirection": "SE",
        "skyStateCode": "12",
        "skyStateDescription": "Poco nuboso"
      },
      "warnings": [
        {
          "capIdentifier": "urn:oid:2.49.0.1.724.0.2026.12.06.001",
          "areaCode": "612902",
          "areaName": "Sol y Guadalhorce",
          "event": "Lluvias",
          "severity": "Moderate",
          "urgency": "Expected",
          "certainty": "Likely",
          "level": "amarillo",
          "headline": "Aviso amarillo por lluvias en Sol y Guadalhorce",
          "description": "Precipitacion acumulada en una hora: 15 mm.",
          "sentAt": "2026-12-06T08:00:00.000Z",
          "effectiveAt": "2026-12-06T08:00:00.000Z",
          "onsetAt": "2026-12-06T09:00:00.000Z",
          "expiresAt": "2026-12-06T18:00:00.000Z"
        }
      ]
    },
    "dataAsOf": "2026-12-06T09:00:00.000Z",
    "stale": false,
    "attribution": "Agencia Estatal de Meteorología (AEMET) - AEMET OpenData"
  },
  "trafficRestrictions": {
    "data": [
      {
        "id": "550e8400-e29b-41d4-a716-446655440000",
        "externalId": "corte-2026-001",
        "title": "Corte por obras en calzada",
        "restrictionType": "Corte total",
        "affectation": "Carril derecho ocupado",
        "street": "Alameda Principal",
        "schedule": "08:00 - 18:00",
        "startsAt": "2026-12-06T07:00:00.000Z",
        "endsAt": "2026-12-06T17:00:00.000Z",
        "distanceMeters": 42.5
      }
    ],
    "dataAsOf": "2026-12-06T08:00:00.000Z",
    "stale": false,
    "attribution": "Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0)"
  },
  "urbanFeatures": {
    "data": [
      {
        "id": "550e8400-e29b-41d4-a716-446655440001",
        "sourceKey": "malaga_containers_rsu",
        "externalId": "rsu-1042",
        "featureType": "container_rsu",
        "category": "waste_container",
        "name": "Contenedor RSU Centro",
        "address": "Calle Larios, 12",
        "latitude": 36.7215,
        "longitude": -4.4216,
        "distanceMeters": 28.3
      }
    ],
    "dataAsOf": "2026-12-06T06:00:00.000Z",
    "stale": false,
    "attribution": "Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0)"
  }
}
```

---

### 1.3. `GET /v1/sources`

Devuelve el estado operativo, la frescura, los metadatos legales y el resumen de la última ejecución de ingesta de todas las fuentes registradas en `data_source`, ordenadas alfabéticamente por `sourceKey`.

- **Parámetros:** ninguno.
- **Respuesta `200 OK`:**

```json
{
  "generatedAt": "2026-12-06T10:00:00.000Z",
  "sources": [
    {
      "sourceKey": "aemet_observation",
      "provider": "aemet",
      "name": "Observacion meteorologica convencional AEMET (estacion 6155A)",
      "enabled": true,
      "refreshIntervalSeconds": 3600,
      "attribution": "Agencia Estatal de Meteorología (AEMET) - AEMET OpenData",
      "license": "Nota legal AEMET OpenData",
      "lastStatus": "success",
      "lastSuccessAt": "2026-12-06T09:00:02.150Z",
      "dataAsOf": "2026-12-06T09:00:00.000Z",
      "stale": false,
      "lastError": null,
      "lastRun": {
        "id": "550e8400-e29b-41d4-a716-446655440010",
        "trigger": "schedule",
        "status": "success",
        "startedAt": "2026-12-06T09:00:00.000Z",
        "finishedAt": "2026-12-06T09:00:02.150Z",
        "durationMs": 2150,
        "httpStatus": 200,
        "attempts": 2,
        "recordsRead": 24,
        "recordsWritten": 24,
        "dataAsOf": "2026-12-06T09:00:00.000Z",
        "errorMessage": null
      }
    }
  ]
}
```

---

### 1.4. Reglas de cálculo de frescura (`stale`)

La función [`computeSourceStaleness`](../src/contracts/ingestion.contracts.ts) evalúa la frescura de cada fuente de forma determinista con los siguientes criterios en orden de precedencia:

1. **Sin ejecución exitosa previa** (`lastSuccessAt === null`): `stale = true`.
2. **Última ejecución fallida** (`lastStatus === 'failed'`): `stale = true` (se preservan los datos previos de la última carga válida, marcados como desactualizados).
3. **Fuente de carga manual** (`refreshIntervalSeconds === null` o `<= 0`) con al menos un éxito previo y sin fallo posterior: `stale = false`.
4. **Fuente periódica** (`refreshIntervalSeconds > 0`): `stale = true` cuando ha transcurrido más del doble del intervalo configurado desde el último éxito (`now - lastSuccessAt > 2 * refreshIntervalSeconds`); en caso contrario, `stale = false`.

---

## 2. Catálogo de las 11 fuentes externas

Todas las fuentes se inicializan en la tabla `data_source` mediante las migraciones de `context-db`.

| `source_key` | Proveedor | Frecuencia (`refresh_interval_seconds`) | Estrategia de persistencia y retención | Tabla destino | Atribución y licencia |
| --- | --- | --- | --- | --- | --- |
| `malaga_neighbourhoods` | `malaga_open_data` | Semanal (`604800` s) | Reemplazo atómico total en transacción (omisión por SHA-256 sin cambios). | `neighbourhood` | Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0) |
| `malaga_population` | `malaga_open_data` | Semanal (`604800` s) | Reemplazo atómico acotado por `year` en transacción; datos agregados sin microdatos (omisión por SHA-256). | `population_stat` | Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0) |
| `malaga_traffic_restrictions` | `malaga_open_data` | Diaria (`86400` s) | Reemplazo atómico total en transacción (omisión por SHA-256; rechaza XML OGC y colecciones inválidas). | `traffic_restriction` | Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0) |
| `malaga_containers_rsu` | `malaga_open_data` | Diaria (`86400` s) | Reemplazo atómico acotado por `source_key` en transacción (omisión por SHA-256). | `urban_feature` | Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0) |
| `malaga_containers_packaging` | `malaga_open_data` | Diaria (`86400` s) | Reemplazo atómico acotado por `source_key` en transacción (omisión por SHA-256). | `urban_feature` | Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0) |
| `malaga_containers_paper` | `malaga_open_data` | Diaria (`86400` s) | Reemplazo atómico acotado por `source_key` en transacción (omisión por SHA-256). | `urban_feature` | Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0) |
| `malaga_containers_glass` | `malaga_open_data` | Diaria (`86400` s) | Reemplazo atómico acotado por `source_key` en transacción (omisión por SHA-256). | `urban_feature` | Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0) |
| `malaga_drinking_fountains` | `malaga_open_data` | Semanal (`604800` s) | Reemplazo atómico acotado por `source_key` en transacción (omisión por SHA-256). | `urban_feature` | Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0) |
| `aemet_observation` | `aemet` | Horaria (`3600` s) | Histórico idempotente (*upsert* por `station_id, observed_at`) con purga por `WEATHER_RETENTION_DAYS` (90 días por defecto). | `weather_observation` | Agencia Estatal de Meteorología (AEMET) - AEMET OpenData (Nota legal AEMET OpenData) |
| `aemet_forecast` | `aemet` | Cada 6 horas (`21600` s) | Histórico idempotente (*upsert* por `municipality_code, issued_at, valid_from`) con purga por `WEATHER_RETENTION_DAYS` (90 días por defecto). | `weather_forecast` | Agencia Estatal de Meteorología (AEMET) - AEMET OpenData (Nota legal AEMET OpenData) |
| `aemet_warning` | `aemet` | Cada 30 minutos (`1800` s) | Histórico idempotente (*upsert* por `cap_identifier, area_code`; admite `.tar.gz`, `.tar` sin comprimir y XML; `404` tratado como ausencia de avisos) con purga por `WEATHER_RETENTION_DAYS` (90 días por defecto). | `weather_warning` | Agencia Estatal de Meteorología (AEMET) - AEMET OpenData (Nota legal AEMET OpenData) |

> Nota operativa sobre fuentes externas de Málaga: las 8 URLs coinciden con el catálogo CKAN oficial de `datosabiertos.malaga.eu`. Cuando el GeoServer municipal presenta incidencias en origen (`ServiceExceptionReport` en `da_rsu`, `da_envases` o `da_papelCarton`, o 0 entidades en `da_medioAmbiente_fuentes`), el motor de ingesta descarta esas respuestas sin sobrescribir datos previos y mantiene el bloque `urbanFeatures` marcado como `stale: true` mientras sigue sirviendo las capas operativas (`RQ-1`).

---

## 3. Operación manual y línea base de rendimiento

### 3.1. CLI de ingesta manual

Para disparar ingestas bajo demanda (por ejemplo, forzar la recarga de `malaga_population` o cualquier otra fuente) sin iniciar el servidor HTTP ni el planificador periódico (`INGESTION_SCHEDULER_ENABLED=false`), utiliza la CLI compilada en `dist/cli/ingest.js`:

```powershell
corepack pnpm run build
corepack pnpm run ingest:source -- --list
corepack pnpm run ingest:source -- malaga_population
corepack pnpm run ingest:source -- --source malaga_population
corepack pnpm run ingest:source -- --all
corepack pnpm run ingest:source -- --overdue
```

- `--list`: imprime las 11 claves canónicas definidas en `ALL_SOURCE_KEYS`.
- `<sourceKey>` o `--source <sourceKey>`: ejecuta la fuente indicada con `trigger = 'manual'`.
- `--all`: ejecuta secuencialmente las 11 fuentes (incluida `malaga_population`) con `trigger = 'manual'`.
- `--overdue`: delega en `IngestionOrchestratorService.runOverdueSources()` para ponerse al día con las fuentes periódicas vencidas.
- Código de salida: `0` cuando todas las ejecuciones finalizan como `success` o `skipped`; `1` si alguna fuente falla o la invocación es inválida.

### 3.2. Línea base de rendimiento con k6 (RQ-4 / Q-2)

El script [`perf/baseline.js`](../perf/baseline.js) ejecuta escenarios secuenciales `constant-vus` contra `GET /health`, `GET /v1/sources` y `GET /v1/context?lat=...&lon=...&radius=...` validando el código HTTP `200` y la estructura JSON de cada respuesta:

```powershell
corepack pnpm run perf:baseline
```

- **Variables configurables:** `BASE_URL` (`http://127.0.0.1:3002`), `VUS` (`10`), `DURATION_S` (`30`), `GAP_S` (`5`), `LAT` (`36.7213`), `LON` (`-4.4214`), `RADIUS` (`250`).
- **Umbrales objetivo (RQ-4 / Q-2):** `http_req_duration{endpoint:context}` con `p(95) < 200 ms` y `p(99) < 500 ms`; `http_req_failed` con `rate < 0.01`.
- **Artefactos generados:** resumen en tabla Markdown por salida estándar, `perf_baseline_resultados.md` y volcado completo en `perf_baseline_raw.json`.

---

## 4. Matriz de trazabilidad (Issues `#237`–`#244` y ADR 0010)

En el ámbito de la épica `#237` y el [ADR 0010](../../docs/adr/0010-microservicio-datos-externos.md) (derivados de `RF-4` y `RC-1` del [documento de diseño global](../../docs/disenyo/disenyo.md)), los requisitos del microservicio se estructuran en:

- **RF-1**: Ingesta periódica, validación y normalización de fuentes abiertas de Málaga y AEMET OpenData.
- **RF-2**: Consulta de contexto urbano y meteorológico por coordenadas y momento temporal (`GET /v1/context`).
- **RF-3**: Observabilidad operativa y consulta del catálogo de frescura y estado de fuentes (`GET /v1/sources` y `GET /health`).
- **RQ-1**: Tolerancia a fallos, reintentos con *backoff*, bloqueo por fuente, reemplazo atómico y degradación controlada (`stale`).
- **RQ-2**: Consultas espaciales y temporales eficientes en PostGIS (`EPSG:4326`, índices GiST y temporales, omisión por hash SHA-256).
- **RQ-3**: Trazabilidad de ejecuciones (`ingestion_run`), privacidad demográfica (sin microdatos personales), retención configurable y atribución legal.
- **RQ-4 / Q-2**: Latencia acotada en consultas de contexto (`p(95) < 200 ms`, `p(99) < 500 ms`) y tasa de error `< 1%`, verificable mediante línea base reproducible con k6.
- **RC-2**: Independencia total de microservicio y base de datos (`context-service` y `context-db`), sin acoplamiento con `backend/` ni frontends.

| Issue | Requisitos ADR 0010 | Alcance implementado | Módulos y ficheros clave | Pruebas unitarias asociadas |
| --- | --- | --- | --- | --- |
| `#237` | RF-1..RF-3, RQ-1..RQ-4, RC-2 | Épica Fase 1: microservicio independiente de contexto urbano y meteorológico con base propia y API de lectura. | Integración completa de `context-service/`, `docker-compose.yml` y documentación. | Toda la suite en `context-service/test/**/*.spec.ts`. |
| `#238` | RF-3, RC-2 | Inicialización de `context-service` (NestJS, Prisma 7, Swagger, Dockerfile), contratos compartidos, Compose y `GET /health`. | `src/main.ts`, `src/app.module.ts`, `src/contracts/`, `src/prisma/`, `src/health/`, `Dockerfile`, `docker-compose.yml`. | `test/contracts/contracts.spec.ts`, `test/health/health.controller.spec.ts`. |
| `#239` | RQ-2, RQ-3, RC-2 | Esquema PostGIS `EPSG:4326` de 9 tablas, índices GiST y temporales, y semilla de las 11 fuentes en `data_source`. | `prisma/schema.prisma`, `prisma/migrations/20261206000000_init_postgis_context/migration.sql`. | Validado mediante generación del cliente Prisma y pruebas de handlers/consultas. |
| `#240` | RF-1, RQ-1, RQ-3 | Motor de ingesta reutilizable: descarga HTTP con reintentos, orquestador con bloqueo y registro en `ingestion_run`, planificador interno, *catch-up* y CLI manual. | `src/ingestion/http-download.service.ts`, `src/ingestion/ingestion-orchestrator.service.ts`, `src/ingestion/ingestion-scheduler.service.ts`, `src/ingestion/ingestion.module.ts`, `src/cli/ingest-cli.ts`, `src/cli/ingest.ts`. | `test/ingestion/http-download.service.spec.ts`, `test/ingestion/ingestion-orchestrator.service.spec.ts`, `test/ingestion/ingestion-scheduler.service.spec.ts`, `test/cli/ingest-cli.spec.ts`. |
| `#241` | RF-1, RQ-1, RQ-2, RQ-3 | Ingesta territorial de Málaga: cartografía de barrios (`MultiPolygon` 2D) y padrón municipal agregado por barrio sin microdatos personales. | `src/sources/malaga-territorial/malaga-neighbourhoods.{handler,normalizer}.ts`, `src/sources/malaga-territorial/malaga-population.{handler,normalizer}.ts`, `src/sources/malaga-territorial/malaga-territorial.module.ts`. | `test/sources/malaga-territorial/malaga-neighbourhoods.spec.ts`, `test/sources/malaga-territorial/malaga-population.spec.ts`. |
| `#242` | RF-1, RQ-1, RQ-2 | Ingesta urbana y de tráfico de Málaga: cortes de tráfico (fechas locales a UTC) y 5 fuentes de activos urbanos con reemplazo acotado por `source_key`. | `src/sources/malaga-urban/malaga-traffic.{handler,normalizer}.ts`, `src/sources/malaga-urban/malaga-urban-feature.{handlers,normalizer}.ts`, `src/sources/malaga-urban/malaga-geojson.utils.ts`, `src/sources/malaga-urban/malaga-urban.module.ts`. | `test/sources/malaga-urban/malaga-traffic.spec.ts`, `test/sources/malaga-urban/malaga-urban-features.spec.ts`. |
| `#243` | RF-1, RQ-1, RQ-3 | Integración AEMET OpenData en dos pasos (`api_key`, ISO-8859-15/UTF-8, backoff 429): observación `6155A`, predicción `29067`, avisos CAP 1.2 `.tar.gz` área `61` y retención configurable. | `src/sources/aemet/aemet-client.service.ts`, `src/sources/aemet/aemet-observation.{handler,normalizer}.ts`, `src/sources/aemet/aemet-forecast.{handler,normalizer}.ts`, `src/sources/aemet/aemet-warning.{handler,normalizer}.ts`, `src/sources/aemet/aemet-tar.utils.ts`, `src/sources/aemet/aemet-retention.utils.ts`, `src/sources/aemet/aemet.module.ts`. | `test/sources/aemet/aemet-client.spec.ts`, `test/sources/aemet/aemet-observation.spec.ts`, `test/sources/aemet/aemet-forecast.spec.ts`, `test/sources/aemet/aemet-warning.spec.ts`. |
| `#244` | RF-2, RF-3, RQ-2, RQ-3, RQ-4, RC-2 | API HTTP de solo lectura (`GET /v1/context` y `GET /v1/sources`), validación de parámetros y límites de Málaga, DTOs OpenAPI/Swagger, línea base k6, documentación técnica y de despliegue. | `src/context/context.controller.ts`, `src/context/context.service.ts`, `src/context/context-query.validator.ts`, `src/context/dto/context-response.dto.ts`, `src/context/context.module.ts`, `perf/baseline.js`, `README.md`, `docs/contratos-api.md`, `docs/deployment.md`. | `test/context/context-query.validator.spec.ts`, `test/context/context.service.spec.ts`. |
