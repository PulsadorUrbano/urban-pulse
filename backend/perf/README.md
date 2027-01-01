# Pruebas de rendimiento k6 (arquitectura monolito)

Suite de benchmarks k6 alineada con las issues #186, #187, #207 y #208 sobre el backend monolito de UrbanPulse. No incluye rutas de microservicios ni realiza escrituras o subidas a S3 (`POST /incidents/:id/images` queda excluido de todos los benchmarks).

## Uso rapido

Requisitos: `k6` y `curl` disponibles en `PATH` y el backend monolito en ejecucion.

Desde `backend/`:

```sh
./perf/k6.sh
```

El lanzador:
- Muestra un aviso inicial recordando que esta pensado para un entorno controlado (VM/snapshot), modifica PostgreSQL y no sube nada a S3.
- Pide solo la suite (`1`, `2`, `3`, `4` o `all`), `BASE_URL` y el perfil (`estandar` o `rapido`), mas un selector minimo cuando se elige `#187`, `#207` o `#208` por separado.
- Aplica automaticamente `perf/sql/bootstrap-k6.sql` (si detecta `psql` + `DATABASE_URL` o el contenedor Docker `urbanpulse_db`) para crear o reparar de forma idempotente las cuentas fijas `k6_admin` (`admin`), `k6_citizen` (`civic`) y 25 incidencias fijas en Malaga.
- Obtiene automaticamente ambos JWT (`ADMIN_TOKEN` y `CITIZEN_TOKEN`) mediante `POST /auth/login`. No solicita UUIDs ni pegar tokens.
- Guarda todos los resultados en `perf/resultados/<YYYYMMDD-HHMMSS>/` (ignorado por Git), conservando `.md`, `.json`, logs de consola y `metadata.txt` (commit, host, cardinalidad inicial e indices activos).

## Arranque en frio (warmup descartado)

Los 4 scripts (`baseline.js`, `saturacion.js`, `stress.js`, `scale.js`) ejecutan en `setup()` exactamente **1 peticion inicial de arranque en frio**, etiquetada con `k6_role:warmup` y `benchmark:false` para quedar 100% excluida de percentiles, throughput, errores y umbrales. Su codigo HTTP y latencia se muestran en una seccion propia del informe Markdown (`Arranque en frio (warmup descartado)`), seguida de una espera de `2 s` (`WARMUP_WAIT_S=2`) antes de iniciar el benchmark.

## Suites y scripts

### 1. Linea base - Issue #186 (`perf/baseline.js`)

Mide latencia (p50, p95, p99), throughput (req/s), errores y ratio `p99/p50` de las operaciones del monolito usando el token adecuado para cada rol (`ADMIN_TOKEN` o `CITIZEN_TOKEN`):
- Lecturas: `GET /health`, `GET /categories`, `GET /auth/me`, `GET /incidents?limit=10`, `GET /incidents/assignment-options`, `GET /incidents/map`, `GET /incidents/:id` y `GET /incidents/:id/assignments`.
- Autenticacion y escritura (sin S3): `POST /auth/login`, `POST /auth/register` y `POST /incidents`.

Por defecto usa `VUS=10`, `DURATION_S=120`, `GAP_S=10`. Excluye de las conclusiones automaticas cualquier endpoint con errores y genera `baseline_resultados.md` y `baseline_raw.json`.

### 2. Saturacion y capacidad - Issue #187 (`perf/saturacion.js`)

Evalua limites de capacidad y degradacion progresiva en tres modos configurables sobre cualquier endpoint del catalogo (incluidos `auth_login`, `auth_register` e `incident_create`):
- `MODE=steps`: `constant-vus` con escalones `VUS_STEPS` (por defecto `10,25,50,100`).
- `MODE=constant`: `constant-arrival-rate` con una tasa (`RATE=50`) o lista de tasas (`RATES=25,50,100,150`).
- `MODE=ramping`: `ramping-arrival-rate` con `START_RATE=10` y etapas `RAMP_STAGES=25,50,100,150,200,300,400,500` (etiquetando cada tramo para generar tabla por etapa).

Detecta inicio de degradacion, primer incumplimiento de SLO (`SLO_P95=500`, `SLO_ERR=0.01`) y capacidad maxima bajo SLO. Genera `saturacion_<modo>_<endpoint>.md` y `.json`.

### 3. Simulacion de pico - Issue #207 (`perf/stress.js`)

Simula un episodio de lluvias intensas en Malaga con fases diferenciadas `normal`, `subida`, `pico` (sostenido), `bajada` y `recuperacion`:
- `MODE=mixed` (defecto): `POST /incidents` + `GET /incidents/map` concurrentes.
- `MODE=create` o `MODE=map`: ejecucion aislada para comparativa arquitectonica.

Verifica recuperacion mediante `perf/lib/evaluar-recuperacion.js` (normal y recuperacion bajo SLO y `p95` de recuperacion <= `1.2x` el normal). Genera `spike_<modo>.md` y `.json`.

### 4. Escalabilidad lectura y escritura - Issue #208 (`perf/scale.js`)

Mide secuencialmente (lecturas primero, escritura al final para no alterar la cardinalidad durante las lecturas):
1. `orden_newest`: `GET /incidents?limit=100&order=newest`
2. `orden_oldest`: `GET /incidents?limit=100&order=oldest`
3. `paginacion_cursor`: pagina siguiente mediante `X-Next-Cursor`
4. `filtro_ciudadano`: filtro por `civicId` (`k6_citizen`)
5. `filtro_estado_fecha`: filtro por `status` y rango `from`/`to` (ultimos 90 dias)
6. `filtro_prioridad_categoria`: filtro por `priority` y `categoryId` activa
7. `agregacion_mapa`: agregacion geoespacial `GET /incidents/map` (`zoom=12`, clusters `GROUP BY` + `count(*)` + `avg()`)
8. `escritura_incidencia`: `POST /incidents` al final de la corrida

Genera `scale_<tamano>_<variante>.md` y `.json`.

## Scripts SQL auxiliares (`perf/sql/`)

- `bootstrap-k6.sql`: idempotente; crea o repara `k6_admin`, `k6_citizen`, su fila en `citizens` y 25 incidencias fijas con ubicacion e historial.
- `preparar-dataset.sql`: relleno incremental en lotes de 10.000 filas hasta `k6.target_size` (p. ej. 10.000, 100.000 o 1.000.000) respetando los triggers del monolito y sin tocar S3. Para probar un tamano menor (p. ej. 1.000), restaura una snapshot anterior porque las incidencias no se borran por trigger.
- `indices-experimento-crear.sql`: crea los 5 indices compuestos `idx_k6_*` alineados con las ordenaciones y filtros de `GET /incidents`.
- `indices-experimento-eliminar.sql`: elimina solo los indices `idx_k6_*` dejando intactos los de Prisma.

## Ejecucion directa (sin k6.sh)

Todos los scripts aceptan variables de entorno y admiten auto-login contra `k6_admin` / `k6_citizen` si no se pasan tokens:

```sh
BASE_URL=http://localhost:3000 pnpm run perf:baseline
BASE_URL=http://localhost:3000 ENDPOINT=incidents MODE=steps pnpm run perf:saturacion
BASE_URL=http://localhost:3000 MODE=mixed pnpm run perf:stress
BASE_URL=http://localhost:3000 DATASET_SIZE=10000 INDEX_VARIANT=sin_indices pnpm run perf:scale
```

`perf/routes.js` (`pnpm run perf:routes`) se mantiene compatible para comprobaciones puntuales de 1 peticion fuera del lanzador interactivo.
