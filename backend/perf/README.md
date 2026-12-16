# Pruebas de rendimiento

`baseline.js` mide rutas individuales. `saturacion.js` conserva los experimentos de carga `steps`, `constant` y `ramping` de la issue #187. `stress.js` compara creación de incidencias con consultas del mapa durante las fases normal, pico y recuperación.

## Requisitos y ejecución

Se necesita k6 instalado y disponible en `PATH`. Desde `backend/`, ejecutar:

```sh
pnpm run perf:baseline
```

Para elegir interactivamente entre línea base, pico, escalabilidad y comprobación puntual de rutas, ejecutar `./perf/k6.sh`. La opción `all` ejecuta las tres pruebas de carga con `MODE=map` en estrés, evitando escrituras y permitiendo compartir el JWT administrativo con la prueba de escala. Los escenarios clásicos de saturación se ejecutan directamente con `pnpm run perf:saturacion`. El backend debe estar ya iniciado; el lanzador no lo arranca. Revisa las variables necesarias en `backend/.env`, avisa si faltan y solicita confirmación antes de seguir. Si una prueba requiere JWT, indica la URL de Swagger (`POST /auth/login`, campo `accessToken`) y recibe el token sin mostrarlo. El JWT debe tener el rol adecuado para la prueba. Si se decide guardar los resultados, quedan en `perf/resultados/`, ignorado por Git; cada archivo lleva fecha, nombre y extensión `.txt` (los informes JSON conservan su contenido bajo esa extensión).

Por defecto apunta a `http://localhost:3000`, usa 10 VUs durante 120 segundos por endpoint y deja 10 segundos entre escenarios. La prueba completa tarda varios minutos. Los informes se escriben en el directorio de ejecución como `baseline_resultados.md` y `baseline_raw.json`.

## Endpoints

El catálogo de rutas de lectura compartido por `baseline.js` y `routes.js` incluye:

| Identificador | Ruta | Requisitos |
|---|---|---|
| `health` | `GET /health` | Público. |
| `categories` | `GET /categories` | PostgreSQL disponible. |
| `incidents` | `GET /incidents?limit=10` | JWT de `admin`/`administrative`; para un ciudadano, configura su `CIVIC_ID` propio. |
| `assignment_options` | `GET /incidents/assignment-options` | JWT de `admin`, `administrative` o `department`. |
| `incident_map` | `GET /incidents/map?bbox=...&zoom=12&limit=100` | JWT con ámbito activo; `civic` requiere perfil vinculado; PostgreSQL/PostGIS disponibles. |
| `auth_me` | `GET /auth/me` | JWT vigente de un usuario existente. |
| `incident_detail` | `GET /incidents/:id` | JWT y `INCIDENT_ID` accesible para ese usuario. |
| `incident_assignments` | `GET /incidents/:id/assignments` | JWT, `INCIDENT_ID` accesible y rol operador. |

`incident_detail` e `incident_assignments` se incluyen únicamente al definir `INCIDENT_ID`. La línea base cubre los GET de lectura; `routes.js` añade una comprobación puntual de cada ruta activa, incluidos POST y PATCH.

Se pueden seleccionar uno o varios identificadores separados por comas con `ENDPOINTS`. Por ejemplo, para una comprobación breve solo de salud:

```sh
BASE_URL=http://localhost:3000 ENDPOINTS=health VUS=1 DURATION_S=2 GAP_S=0 pnpm run perf:baseline
```

Para el resto de escenarios, configura `TOKEN` y, si seleccionas `incident_detail`, `INCIDENT_ID`. Puedes ajustar `BASE_URL`, `VUS`, `DURATION_S` y `GAP_S` para apuntar a un entorno autorizado y controlar la duración. La prueba comprueba respuestas 2xx y resume latencia, errores y throughput por endpoint.

Los endpoints protegidos requieren `TOKEN`. Para el escenario específico de creación concurrente y lectura, consulta la siguiente sección.

## Escenarios clásicos de saturación

`saturacion.js` mantiene los tres experimentos anteriores de la issue #187, separados de la prueba de pico de `stress.js`. Solo consulta un endpoint GET del catálogo:

```sh
BASE_URL=http://localhost:3000 ENDPOINT=categories MODE=steps pnpm run perf:saturacion
BASE_URL=http://localhost:3000 ENDPOINT=categories MODE=constant RATE=50 pnpm run perf:saturacion
BASE_URL=http://localhost:3000 ENDPOINT=categories MODE=ramping pnpm run perf:saturacion
```

- `steps`: niveles de 10, 25, 50 y 100 VUs, 120 s por nivel y 10 s entre niveles.
- `constant`: 50 peticiones/s durante 120 s por defecto; `RATE` y `DURATION_S` permiten ajustar la tasa y la duración.
- `ramping`: empieza en 10 peticiones/s y sube por etapas de 60 s a 25, 50, 100, 150, 200 y 300 peticiones/s; aborta si incumple el SLO tras el periodo de evaluación.

`SLO_P95` (500 ms) y `SLO_ERR` (1 %) configuran los umbrales. Los endpoints protegidos requieren `TOKEN`; si se usa `ENDPOINT=incidents` con un JWT ciudadano, configura su `CIVIC_ID` propio. `incident_map` consulta el mapa con `bbox` y `zoom` y, para ciudadanía, requiere un perfil vinculado, no `CIVIC_ID`. El informe se guarda como `saturacion_<modo>_<endpoint>.md`.

## Comprobación puntual de rutas

`routes.js` realiza exactamente una petición por ejecución. Usa `ROUTE` con cualquiera de los identificadores del catálogo de lectura o estos identificadores de escritura:

| Ruta | Identificador | Configuración adicional |
|---|---|---|
| `POST /auth/register` | `auth_register` | `REGISTER_PASSWORD`; genera usuario/email únicos y deja la cuenta creada. |
| `POST /auth/login` | `auth_login` | `LOGIN_USERNAME`, `LOGIN_PASSWORD`. |
| `POST /incidents` | `incident_create` | JWT de ciudadano; la incidencia queda persistida. También está en `stress.js`. |
| `POST /incidents/:id/images` | `incident_images` | `INCIDENT_ID`, `PHOTO_PATH`, ciudadano propietario y S3. |
| `PATCH /incidents/:id/status` | `incident_status` | `INCIDENT_ID`, `STATUS`, transición permitida y rol correspondiente. |
| `PATCH /incidents/:id/priority` | `incident_priority` | `INCIDENT_ID`, admin/administrative e incidencia `validated`. |
| `PATCH /incidents/:id/assignment` | `incident_assignment` | `INCIDENT_ID`, `DEPARTMENT_ID`, `TEAM_ID` válidos y rol autorizado. |

Ejemplo no mutante: `ROUTE=incident_map TOKEN='<jwt>' pnpm run perf:routes`. Para usar el menú, `./perf/k6.sh` ofrece la opción 4, pide los datos necesarios y solicita confirmación antes de POST/PATCH que persisten cambios. Si se ejecutan directamente, las rutas mutantes requieren `ALLOW_MUTATIONS=true`. Las mutaciones no se revierten automáticamente. `POST /auth/token` está retirado y no forma parte del catálogo activo.

## Pico concurrente de creación y consultas

`stress.js` admite `MODE=create`, `MODE=map` o `MODE=mixed` (predeterminado). Usa `POST /incidents` para las altas con un cuerpo válido para el backend actual. El JWT debe pertenecer a un ciudadano activo; en modo mixto, el mismo JWT ciudadano sirve para crear y consultar el mapa.

`MODE=map` mide `GET /incidents/map?bbox=-4.5,36.6,-4.3,36.8&zoom=12&limit=100` por defecto. `MAP_LIMIT` cambia el límite de respuesta (de 1 a 1000); la prueba consulta el endpoint geoespacial real, no el listado.

```sh
BASE_URL=http://localhost:3000 TOKEN='<jwt-ciudadano>' MODE=mixed pnpm run perf:stress
```

Por defecto las tasas base son 4 altas/s y 20 consultas de mapa/s; el pico multiplica ambas por 10. Las fases duran 120 s normal, 10 s de subida, 120 s de pico, 10 s de bajada y 180 s de recuperación. La carga mixta completa dura 440 s. Se puede ajustar con `BASE_CREATE`, `BASE_MAP`, `FACTOR`, `NORMAL_S`, `SURGE_S`, `PEAK_S`, `FALL_S`, `RECOVERY_S`, `PREALLOCATED_VUS`, `MAX_VUS`, `MAP_LIMIT` y `SLO_P95`/`SLO_ERR`.

La tasa configurada puede generar miles de incidencias persistidas (aproximadamente 6.400 altas con los valores predeterminados). Ejecuta el benchmark solo en un entorno de pruebas aislado, con autorización y una base de datos cuyos datos se puedan conservar o limpiar de forma controlada. El script no borra incidencias. El informe `spike_<modo>.md` incluye fases, latencias, errores, peticiones descartadas y recuperación; también guarda el JSON crudo. La recuperación solo se declara si la referencia normal y la fase de recuperación cumplen los SLO de latencia y errores, y el p95 de recuperación no supera 1,2 veces el p95 normal.

Para comparar resultados entre issues de benchmark, ejecutad los mismos parámetros en el mismo equipo y entorno, y registrad la revisión del código, recursos asignados al backend y PostgreSQL, configuración de base de datos y estado/cantidad de datos iniciales. El informe registra los parámetros de carga, pero no puede verificar por sí solo que el hardware o los datos sean idénticos.

El informe mide resultados HTTP y peticiones descartadas; no atribuye por sí solo la degradación a CPU, conexiones o consultas PostgreSQL. Para esa conclusión, correlacionadlo con las métricas del backend y de la base de datos recogidas durante la misma ejecución.

Ejemplo corto para comprobar la configuración sin lanzar un pico grande:

```sh
BASE_URL=http://localhost:3000 TOKEN='<jwt-ciudadano>' MODE=mixed BASE_CREATE=1 BASE_MAP=2 FACTOR=2 NORMAL_S=2 SURGE_S=1 PEAK_S=2 FALL_S=1 RECOVERY_S=2 PREALLOCATED_VUS=10 MAX_VUS=20 pnpm run perf:stress
```

## Escalabilidad con distintos tamaños de base de datos

`scale.js` compara secuencialmente la primera página global, la consulta filtrada por ciudadano y una página posterior mediante cursor. Ejecuta una vez por cada tamaño, después de preparar la base de datos correspondiente:

```sh
BASE_URL=http://localhost:3000 TOKEN='<jwt-admin>' FILTER_CIVIC_ID='<uuid-con-incidencias>' DATASET_SIZE=1000 INDEX_VARIANT=actual ORDER=newest BENCHMARK_HOST='equipo-benchmark' REVISION='<commit>' pnpm run perf:scale
```

Repite cambiando `DATASET_SIZE` a `10000`, `100000` y `1000000`, manteniendo el mismo equipo, configuración y parámetros. `DATASET_SIZE`, `INDEX_VARIANT` y `ORDER` se registran en el artefacto, pero el script no puede comprobar el recuento real ni qué índices existen. Cada ejecución crea `scale_<tamaño>_<variante>_<orden>.md` y `.json`; conserva esos resultados para compararlos entre tamaños, variantes y órdenes.

Se requiere un JWT de `admin` o `administrative`, y `FILTER_CIVIC_ID` debe identificar un ciudadano con incidencias en ese conjunto. La consulta global inicial obtiene un cursor antes de medir; el conjunto debe contener más filas que `PAGE_SIZE` (100 por defecto). Ajusta `PAGE_SIZE` (máximo 100), `VUS`, `DURATION_S` y `GAP_S` igual en todas las ejecuciones. `BENCHMARK_HOST` y `REVISION` permiten documentar el equipo y el código.

El listado admite `order=newest|oldest` y desempata por `id ASC`. `scale.js` mide `newest` por defecto (`createdAt DESC`) y acepta `ORDER=oldest` (`createdAt ASC`); el mismo orden se envía en la consulta global, el filtro por ciudadano y la página con cursor. No existe una ruta de estadísticas agregadas, así que no se envía una petición ficticia para esa operación.

El esquema ya declara `@@index([civicId, createdAt, id])`, cuyo prefijo ayuda al filtro por ciudadano. `ORDER=newest` combina `createdAt DESC` e `id ASC`; no se debe asumir que el índice actual evita ordenar: compruébalo con `EXPLAIN (ANALYZE, BUFFERS)`. `ORDER=oldest` usa `createdAt ASC` e `id ASC` y debe medirse por separado. Para el listado global se pueden evaluar índices que reproduzcan cada orden; para el filtrado, variantes con el prefijo `(civicId, ...)`, midiendo también el coste de escritura y almacenamiento. `INDEX_VARIANT` solo etiqueta el resultado: aplica y verifica cada índice candidato en una base aislada antes de marcar esa ejecución como variante con índice. No se debe ejecutar la semilla irreversible de aproximadamente 5.000 incidencias como método para alcanzar estos tamaños; prepara conjuntos controlados y repetibles en una base de pruebas.

El benchmark no crea ni elimina datos. Para obtener conclusiones sobre índices, conserva los resultados antes/después y correlaciónalos con métricas PostgreSQL; el tiempo HTTP por sí solo no identifica el plan de ejecución ni el uso de CPU, memoria o conexiones.
