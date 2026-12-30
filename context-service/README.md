# Microservicio de contexto externo (`context-service`)

Microservicio independiente en NestJS y TypeScript encargado de extraer, normalizar, almacenar y exponer datos externos de contexto urbano, demográfico y meteorológico para el término municipal de Málaga.

Esta implementación cubre las Fases 1 y 2 definidas en el [ADR 0010](../docs/adr/0010-microservicio-datos-externos.md). Opera con su propia base de datos PostgreSQL/PostGIS (`context-db`) sin acceder nunca a la base del backend principal ni acoplarse a `frontend-web/` o `frontend-mobile/`. `backend/` consume su API HTTP de forma opcional y no bloqueante (`CONTEXT_SERVICE_ENABLED`), de modo que ningún fallo en las fuentes externas ni en `context-service` afecta al alta o la gestión de incidencias.

## Resumen de arquitectura

### Base de datos independiente (`context-db`)

`context-service` persiste sus datos en PostgreSQL 16 con PostGIS 3.5 (`imresamu/postgis:16-3.5-bookworm`), empleando coordenadas 2D en el sistema de referencia `EPSG:4326` (WGS84) e índices espaciales GiST sobre las columnas geométricas. El esquema definido en [`prisma/schema.prisma`](prisma/schema.prisma) consta de 9 tablas:

- `data_source`: catálogo de las 11 fuentes configuradas, con URL, atribución, licencia, frecuencia, último estado y hash SHA-256 del último contenido ingerido.
- `ingestion_run`: registro de cada ejecución de ingesta (`trigger`, estado, duración, código HTTP, intentos, registros leídos/escritos, `data_as_of` y error).
- `neighbourhood`: cartografía oficial de barrios y distritos de Málaga (`MultiPolygon`, EPSG:4326).
- `population_stat`: población agregada por barrio y año (total, hombres y mujeres), sin almacenar microdatos personales.
- `urban_feature`: activos urbanos puntuales (`Point`, EPSG:4326) clasificados por `source_key`, `feature_type` y `category` (contenedores de residuos y fuentes de agua potable).
- `traffic_restriction`: cortes y afectaciones de tráfico en vía pública (`Geometry`, EPSG:4326) con ventanas de vigencia convertidas a UTC.
- `weather_observation`: histórico de observaciones meteorológicas convencionales de la estación AEMET `6155A` (Málaga Aeropuerto).
- `weather_forecast`: histórico de predicciones horarias municipales de AEMET para Málaga (`29067`).
- `weather_warning`: histórico de avisos meteorológicos CAP 1.2 de AEMET para el área `61`, filtrados a la provincia de Málaga (`MultiPolygon`, EPSG:4326 opcional).

### Motor de ingesta y tolerancia a fallos

El módulo `src/ingestion/` centraliza la descarga, planificación y ejecución segura de todas las fuentes:

- **Descarga HTTP controlada (`HttpDownloadService`)**: aplica *timeout* por defecto de 15 segundos, límite de tamaño en *streaming* (50 MiB) y hasta 3 reintentos con *backoff* exponencial y *jitter* ante errores de red, respuestas `5xx` y `429` (respetando la cabecera `Retry-After` hasta un máximo de 60 segundos).
- **Orquestación y bloqueo por fuente (`IngestionOrchestratorService`)**: mantiene un bloqueo en memoria por `source_key` que impide ejecuciones simultáneas de la misma fuente, registra el ciclo completo en `ingestion_run` y actualiza `data_source`.
- **Planificador interno (`IngestionSchedulerService`)**: programa intervalos periódicos por fuente a partir de `refresh_interval_seconds` y ejecuta un *catch-up* inicial de fuentes vencidas tras el arranque (ambos comportamientos configurables por variables de entorno).
- **Omisión por hash SHA-256**: si el contenido descargado coincide con `last_content_hash`, la ejecución finaliza como `skipped` sin reescribir la base de datos.
- **Validación previa y reemplazo transaccional**: cada conector parsea, valida y normaliza el payload completo en memoria antes de abrir la transacción SQL. Los conjuntos de estado actual se reemplazan de forma atómica (acotada por `source_key` en `urban_feature` y por `year` en `population_stat`), rechazando respuestas truncadas, vacías o errores XML OGC (`ServiceExceptionReport`).
- **Degradación controlada (`stale`)**: si una descarga o normalización falla, no se sobrescriben `last_success_at`, `last_data_as_of` ni los datos vigentes. La fuente pasa a marcarse como `stale: true` hasta su próxima ejecución exitosa.

### Conectores externos

- **Portal de Datos Abiertos del Ayuntamiento de Málaga**: 8 fuentes en formatos GeoJSON (`EPSG:4326`) y CSV (cartografía de barrios, padrón agregado por barrios, cortes de tráfico, contenedores de RSU, envases, papel/cartón, vidrio y fuentes de agua potable). Las URLs corresponden al catálogo CKAN oficial del Ayuntamiento; si el GeoServer municipal devuelve un `ServiceExceptionReport` (como se ha observado en las capas `da_rsu`, `da_envases` y `da_papelCarton`) o una colección vacía (`da_medioAmbiente_fuentes`), el servicio rechaza la descarga defectuosa sin interrumpir el resto de fuentes y marca únicamente esas fuentes como `stale: true` (`RQ-1`).
- **AEMET OpenData**: 3 fuentes (observación convencional `6155A`, predicción horaria `29067` y avisos CAP 1.2 en archivo `.tar.gz` o `.tar` sin comprimir del área `61`). El cliente (`AemetClientService`) implementa el flujo en dos pasos con cabecera `api_key`, decodificación híbrida `ISO-8859-15`/`UTF-8`, reintentos ante `estado: 429` e ingesta histórica idempotente con purga según `WEATHER_RETENTION_DAYS`. Si `AEMET_API_KEY` no está configurada, el servicio continúa operativo y las fuentes AEMET quedan degradadas como `stale: true`.

## Desarrollo local y comandos

### Requisitos

- Node.js 22 o superior.
- Corepack habilitado con `pnpm@10.34.8` (`packageManager` declarado en `package.json`).
- Instancia de PostgreSQL 16 con PostGIS 3.5 accesible (puede iniciarse únicamente `context-db` con Docker Compose).

### Preparación del entorno

1. Arranca la base de datos de contexto desde la raíz del repositorio:

   ```powershell
   docker compose up -d --wait context-db
   ```

2. Entra en `context-service/`, crea `.env` a partir de [`.env.example`](.env.example) e instala dependencias:

   ```powershell
   cd context-service
   Copy-Item .env.example .env
   corepack pnpm install --frozen-lockfile
   ```

3. Aplica las migraciones de Prisma sobre `context-db`:

   ```powershell
   corepack pnpm exec prisma migrate deploy --config prisma7.config.ts
   ```

### Scripts disponibles

Desde `context-service/`:

| Comando | Descripción |
| --- | --- |
| `corepack pnpm install --frozen-lockfile` | Instala las dependencias exactas del lockfile. |
| `corepack pnpm run build` | Genera el cliente Prisma (`prisma7.config.ts`) y compila la aplicación NestJS en `dist/`. |
| `corepack pnpm run start` | Genera el cliente Prisma y arranca la API con Nest CLI. |
| `corepack pnpm run start:dev` | Genera el cliente Prisma y arranca en modo observación (`--watch`). |
| `corepack pnpm run start:debug` | Arranca la API en modo depuración con recarga. |
| `corepack pnpm run start:prod` | Ejecuta la versión compilada (`node dist/main`). |
| `corepack pnpm run ingest:source -- <args>` | Ejecuta la CLI de ingesta manual sobre el código compilado (`dist/cli/ingest.js`). |
| `corepack pnpm run perf:baseline` | Ejecuta el benchmark de línea base con k6 (`perf/baseline.js`). |
| `corepack pnpm run lint` | Ejecuta Oxlint con comprobación de tipos sobre `src/` y `test/`. |
| `corepack pnpm test` | Ejecuta la suite de pruebas unitarias con Vitest (`**/*.spec.ts`). |
| `corepack pnpm run test:watch` | Ejecuta Vitest en modo interactivo. |
| `corepack pnpm run test:cov` | Ejecuta las pruebas unitarias con informe de cobertura. |
| `corepack pnpm run test:e2e` | Ejecuta pruebas de integración/e2e definidas con `vitest.config.e2e.ts` (`**/*.e2e-spec.ts`). |
| `corepack pnpm exec prisma generate --config prisma7.config.ts` | Regenera el cliente Prisma en `src/generated/prisma`. |
| `corepack pnpm exec prisma migrate deploy --config prisma7.config.ts` | Aplica las migraciones pendientes en `context-db`. |

### Ingesta manual desde CLI

La CLI `src/cli/ingest.ts` permite lanzar ingestas bajo demanda sin levantar el servidor HTTP y desactivando automáticamente el planificador interno (`INGESTION_SCHEDULER_ENABLED=false`). Aunque las 11 fuentes (incluido el padrón `malaga_population`, semanal con `604800` s) se cargan en el *catch-up* inicial, la CLI resulta útil para forzar una recarga puntual o depurar una fuente concreta.

Compila el proyecto antes de ejecutar la CLI:

```powershell
corepack pnpm run build
```

Modos de ejecución desde `context-service/`:

```powershell
# Listar las 11 claves canonicas de fuentes
corepack pnpm run ingest:source -- --list

# Ingerir una fuente concreta (posicional o con --source)
corepack pnpm run ingest:source -- malaga_population
corepack pnpm run ingest:source -- --source malaga_population

# Ingerir secuencialmente las 11 fuentes (incluida malaga_population)
corepack pnpm run ingest:source -- --all

# Ingerir unicamente las fuentes periodicas vencidas o sin carga previa
corepack pnpm run ingest:source -- --overdue
```

La CLI devuelve código de salida `0` si todas las fuentes finalizan como `success` o `skipped` (o si no hay fuentes vencidas), y código `1` si alguna fuente falla o si los argumentos no son válidos.

### Línea base de rendimiento con k6

El script [`perf/baseline.js`](perf/baseline.js) mide la latencia y el *throughput* de `GET /health`, `GET /v1/sources` y `GET /v1/context` con k6, generando un informe Markdown en consola, `perf_baseline_resultados.md` y `perf_baseline_raw.json`.

Ejecución con valores por defecto (`BASE_URL=http://127.0.0.1:3002`, `VUS=10`, `DURATION_S=30`, `GAP_S=5`, `LAT=36.7213`, `LON=-4.4214`, `RADIUS=250`):

```powershell
corepack pnpm run perf:baseline
```

Ejemplo personalizando parámetros desde PowerShell:

```powershell
$env:BASE_URL = "http://127.0.0.1:3002"
$env:VUS = "10"
$env:DURATION_S = "30"
corepack pnpm run perf:baseline
```

Umbrales objetivo de calidad (RQ-4 / Q-2) aplicados por defecto en el script:

- `GET /v1/context`: `p(95) < 200 ms` y `p(99) < 500 ms`.
- Tasa global de peticiones fallidas (`http_req_failed`): `< 1%` (`rate < 0.01`).

## Variables de entorno

Las variables locales del microservicio se documentan en [`context-service/.env.example`](.env.example). Para el despliegue con Docker Compose desde la raíz se utilizan las variables `CONTEXT_*` del `.env.example` raíz, detalladas en la [guía de despliegue](../docs/deployment.md). No versiones archivos `.env` ni claves reales en Git.

| Variable | Ámbito | Valor por defecto | Descripción |
| --- | --- | --- | --- |
| `PORT` | `context-service/.env` | `3002` | Puerto HTTP de escucha del microservicio. En Compose se inyecta desde `CONTEXT_PORT`. |
| `DATABASE_URL` | `context-service/.env` | `postgresql://context_user:change-me-context@127.0.0.1:5434/urbanpulse_context?schema=public` | Cadena de conexión PostgreSQL/PostGIS para Prisma. En Compose se construye a partir de `CONTEXT_DB_*`. |
| `DB_SYNC` | `context-service/.env` | Vacío (`deploy` en Compose vía `CONTEXT_DB_SYNC`) | Vacío: gestión manual con CLI. `deploy`: ejecuta `prisma migrate deploy` al arrancar. `dbpush`: ejecuta `prisma db push`. |
| `AEMET_API_KEY` | Raíz y `context-service/.env` | Vacío | Clave opcional de AEMET OpenData (cabecera `api_key`). Si se omite, el servicio arranca con normalidad y las fuentes AEMET quedan marcadas como `stale`. |
| `INGESTION_SCHEDULER_ENABLED` | `context-service/.env` | `true` | Activa (`true`) o desactiva (`false`) el planificador interno de ingesta periódica. |
| `INGESTION_STARTUP_CATCHUP` | `context-service/.env` | `true` | Ejecuta al arrancar las fuentes periódicas vencidas o sin carga previa. |
| `WEATHER_RETENTION_DAYS` | Raíz y `context-service/.env` | `90` | Días de retención del histórico meteorológico en `weather_observation`, `weather_forecast` y `weather_warning`. |
| `CONTEXT_DB_NAME` | `.env` raíz (Compose) | `urbanpulse_context` | Nombre de la base de datos del contenedor `context-db`. |
| `CONTEXT_DB_USER` | `.env` raíz (Compose) | `context_user` | Usuario PostgreSQL del contenedor `context-db`. |
| `CONTEXT_DB_PASSWORD` | `.env` raíz (Compose) | `change-me-context` | Contraseña PostgreSQL del contenedor `context-db` (sustituir en local y producción). |
| `CONTEXT_DB_PORT` | `.env` raíz (Compose) | `5434` | Puerto publicado en `127.0.0.1` para acceso local a `context-db`. |
| `CONTEXT_PORT` | `.env` raíz (Compose) | `3002` | Puerto publicado en `127.0.0.1` para `context-service`. |
| `CONTEXT_DB_SYNC` | `.env` raíz (Compose) | `deploy` | Valor pasado como `DB_SYNC` al contenedor `context-service`. |

## Resumen de endpoints HTTP

La especificación completa de contratos, parámetros, errores, semántica de frescura y catálogo de fuentes se encuentra en [`docs/contratos-api.md`](docs/contratos-api.md).

| Método y ruta | Descripción |
| --- | --- |
| `GET /health` | Comprueba el estado del proceso y la conectividad con `context-db` (`200` si responde, `503` en caso contrario). |
| `GET /v1/context` | Devuelve el contexto urbano y meteorológico (barrio, población, AEMET, cortes de tráfico y activos urbanos cercanos) para `lat`, `lon`, `at` (opcional) y `radius` (opcional). |
| `GET /v1/sources` | Devuelve el catálogo operativo de las 11 fuentes con su estado de frescura (`stale`), fecha de vigencia (`dataAsOf`), atribución, licencia y resumen de la última ejecución. |
| `GET /docs` | Documentación interactiva OpenAPI/Swagger generada automáticamente. |

## Licencias y atribución de datos

El microservicio propaga los textos de atribución y licencia correspondientes en cada bloque de `GET /v1/context` y en cada entrada de `GET /v1/sources`:

- **Ayuntamiento de Málaga — Portal de Datos Abiertos**: reutilización bajo licencia **CC BY 4.0**. Atribución: `Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0)`.
- **Agencia Estatal de Meteorología (AEMET) — AEMET OpenData**: reutilización sujeta a la **Nota legal AEMET OpenData**. Atribución: `Agencia Estatal de Meteorología (AEMET) - AEMET OpenData`.

## Referencias

- [Contratos HTTP, catálogo de fuentes y matriz de trazabilidad](docs/contratos-api.md)
- [ADR 0010: Microservicio independiente para los datos externos de contexto](../docs/adr/0010-microservicio-datos-externos.md)
- [Despliegue y operación con Compose](../docs/deployment.md)
