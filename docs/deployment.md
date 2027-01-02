# Despliegue y operación con Compose

## Servicios

El `docker-compose.yml` de la raíz define PostgreSQL/PostGIS, backend, frontend web y el microservicio independiente de contexto externo con su propia base de datos PostgreSQL/PostGIS. El perfil opcional `audit` añade auditoría, su base independiente, RabbitMQ y una tarea de migración. La aplicación móvil se ejecuta mediante el procedimiento de su README. Para configurar el almacenamiento de fotos en S3, consulta la [guía de conexión](conexion-s3-fotos.md).

| Servicio | Configuración | Acceso y almacenamiento |
| --- | --- | --- |
| `database` | `imresamu/postgis:16-3.5-bookworm`, contenedor `urbanpulse_db`. | `database:5432` desde la red de Compose y `127.0.0.1:5432` desde el equipo local. Volumen `pgdata` en `/var/lib/postgresql/data`. |
| `backend` | Construcción desde `backend/Dockerfile`, contenedor `urbanpulse_backend`. | Puerto `API_PORT` publicado en el mismo puerto. Consulta opcionalmente `context-service` por HTTP interno con fallback silencioso. |
| `frontend-web` | Construcción desde `frontend-web/Dockerfile`, contenedor `urbanpulse_frontend_web`; build con Node.js y servicio estático con Nginx. | Puerto 80 del contenedor publicado como `WEB_PORT` (8080 por defecto); `/api/` se redirige al backend interno. |
| `context-db` | `imresamu/postgis:16-3.5-bookworm`, contenedor `urbanpulse_context_db`. | `context-db:5432` desde la red de Compose (`urbanpulse_net`) y `127.0.0.1:5434` (`CONTEXT_DB_PORT`) desde el equipo local. Volumen `context_pgdata` en `/var/lib/postgresql/data`. |
| `context-service` | Construcción desde `context-service/Dockerfile`, contenedor `urbanpulse_context_service`. | `context-service:3002` en la red interna `urbanpulse_net` y `127.0.0.1:3002` (`CONTEXT_PORT`) desde el equipo local. |
| `audit-db` | Perfil `audit`, PostgreSQL 16 Alpine y credenciales `AUDIT_DB_*`. | `audit-db:5432` interno; `127.0.0.1:${AUDIT_DB_PORT:-5433}` local; volumen `audit_pgdata`. |
| `rabbitmq` | Perfil `audit`, imagen `rabbitmq:4-management-alpine`, vhost `audit`. | AMQP local 5672 y administración 15672 por defecto, solo `127.0.0.1`; volumen `rabbitmq_data`. |
| `audit-migrate` | Perfil `audit`, target `migrator` de `audit-service/Dockerfile`. | Tarea de una ejecución; aplica migraciones y termina. |
| `audit-service` | Perfil `audit`, target `runtime` de `audit-service/Dockerfile`. | Puerto interno 3001 y local `127.0.0.1:${AUDIT_PORT:-3010}`; salud y preparación de base. |

Los servicios principales y de contexto utilizan `restart: always`; los del perfil `audit` usan `unless-stopped`, excepto `audit-migrate`, que no se reinicia automáticamente. Todos comparten la red bridge `urbanpulse_net`. El backend depende únicamente de que PostgreSQL (`database`) supere su healthcheck; no bloquea su arranque si `context-service` o `rabbitmq` están detenidos. El frontend espera a que el backend se inicie. De forma independiente, `context-service` depende únicamente de que `context-db` supere su healthcheck y nunca accede a `database`.

El Dockerfile del backend usa dos etapas con `node:22-alpine`. La primera instala las dependencias y ejecuta `pnpm run build` para generar el cliente Prisma y compilar la API. La segunda instala las dependencias de producción, copia la compilación, el esquema, las migraciones y la configuración de Prisma, y arranca con `pnpm run start:prod`.

El Dockerfile de `context-service` sigue el mismo patrón multietapa con `node:22-alpine` y `pnpm@10.34.8`, generando el cliente Prisma y compilando el servicio en la primera etapa para arrancarlo con `pnpm run start:prod` en la imagen final.

El Dockerfile del frontend compila la aplicación con Vite y sirve los archivos con Nginx. Nginx resuelve las rutas de la aplicación y reenvía las peticiones `/api/` al backend, quitando ese prefijo.

## Configuración

Desde la raíz del repositorio, copia `.env.example` a `.env` si todavía no tienes ese archivo:

```powershell
Copy-Item .env.example .env
```

Configura `DB_NAME`, `DB_USER` y `DB_PASSWORD` para PostgreSQL, y `JWT_SECRET` y `JWT_EXPIRES_IN` para la autenticación. Compose construye la conexión del backend a `database:5432` con los valores `DB_*`.

`API_PORT` y `WEB_PORT` configuran los puertos del backend y del panel web. `.env.example` usa `3000` para el backend y `8080` para el panel web. El mock móvil usa `3001`. Si tu `.env` ya tiene `API_PORT=3001`, cámbialo a `3000` antes de arrancar ambos servicios. PostgreSQL está accesible desde el equipo local en `127.0.0.1:5432`.

Para usar las cuentas de prueba locales, configura `NODE_ENV=development` en el `.env` de la raíz. Puedes usar `DB_SYNC=deploy` para aplicar las migraciones al arrancar el contenedor. Si prefieres aplicarlas desde el equipo local, deja `DB_SYNC` vacío y sigue el procedimiento manual de abajo.

Para el microservicio de contexto externo, `.env.example` incluye las variables dedicadas `CONTEXT_DB_NAME`, `CONTEXT_DB_USER`, `CONTEXT_DB_PASSWORD`, `CONTEXT_DB_PORT` (`5434` por defecto), `CONTEXT_PORT` (`3002` por defecto), `CONTEXT_DB_SYNC` (`deploy` por defecto para aplicar las migraciones de `context-db` al arrancar), `AEMET_API_KEY` y `WEATHER_RETENTION_DAYS` (`90` por defecto). Compose construye la conexión `DATABASE_URL` de `context-service` hacia `context-db:5432` a partir de `CONTEXT_DB_*` y enlaza ambos contenedores exclusivamente a `127.0.0.1` en el equipo anfitrión. Sustituye `CONTEXT_DB_PASSWORD` por una contraseña propia y no guardes nunca claves ni secretos reales (incluida `AEMET_API_KEY`) en Git. Si `AEMET_API_KEY` se deja vacía, `context-service` arranca y sirve con normalidad los datos abiertos de Málaga, mientras que las fuentes meteorológicas de AEMET permanecen degradadas (`stale: true`).

Para la integración entre `backend` y `context-service` (Fase 2), `.env.example` define:
- `CONTEXT_SERVICE_ENABLED` (`true` por defecto): interruptor de desactivación inmediata. Si se establece en `false`, el backend omite todas las consultas a `context-service` sin necesidad de recompilar ni reiniciar la base de datos.
- `CONTEXT_SERVICE_URL` (`http://context-service:3002` en Compose; `http://127.0.0.1:3002` al ejecutar el backend localmente fuera de Docker).
- `CONTEXT_SERVICE_TIMEOUT_MS` (`1500` ms por defecto): tiempo máximo de espera por consulta antes de degradar en silencio.

Para unir y separar incidencias duplicadas, `INCIDENT_GROUPING_ENABLED` está en `false` por defecto: se pueden ver las sugerencias, pero no unir. Ponlo en `true` y reinicia el backend cuando el equipo lo apruebe. `DUPLICATES_MAX_DISTANCE_M`, `DUPLICATES_MAX_DAYS` y `DUPLICATES_MIN_SCORE` ajustan las sugerencias. Orden de activación y recuperación en el [plan](spec/features/27-01-01-unificacion-reportes/plan.md#10-activación-y-recuperación).

El `.env` de la raíz configura Compose. `backend/.env` y `context-service/.env` se usan para ejecutar cada servicio o Prisma desde el equipo local. No subas estos archivos al repositorio.

## Construcción y arranque

### Migraciones automáticas en Compose

Ajusta `DB_SYNC=deploy` en el `.env` de la raíz y ejecuta `docker compose up -d --build`. Compose espera al healthcheck de PostgreSQL. El backend aplica las migraciones antes de servir peticiones y detiene el arranque si fallan. En paralelo, con `CONTEXT_DB_SYNC=deploy` (valor por defecto), `context-service` espera al healthcheck de `context-db` y aplica sus propias migraciones PostGIS antes de abrir su puerto HTTP.

### Migraciones manuales desde el equipo local

1. Desde la raíz, inicia PostgreSQL y espera a que esté disponible:

   ```powershell
   docker compose up -d --wait database
   ```

2. Con Node.js 22.12 o posterior dentro de la rama 22, o Node.js 24 o superior y pnpm 10.34.8, entra en `backend/` e instala las dependencias si aún no las tienes:

   ```powershell
   cd backend
   pnpm install --frozen-lockfile
   ```

3. Crea o ajusta `backend/.env`. Sustituye `USUARIO`, `CONTRASEÑA` y `NOMBRE_BD` por los valores de `DB_USER`, `DB_PASSWORD` y `DB_NAME` del `.env` raíz:

   ```dotenv
   DATABASE_URL="postgresql://USUARIO:CONTRASEÑA@127.0.0.1:5432/NOMBRE_BD?schema=public"
   ```

4. Desde `backend/`, aplica las migraciones. Cuando terminen correctamente, vuelve a la raíz:

   ```powershell
   pnpm exec prisma migrate deploy --config prisma7.config.ts
   cd ..
   ```

### Arranque con el esquema preparado

Desde la raíz, inicia la base de datos, el backend, el panel web y el microservicio de contexto:

```powershell
docker compose up -d --build
```

Con los puertos de `.env.example`, abre el [panel web](http://localhost:8080) o accede directamente a la [API](http://localhost:3000). Si configuraste `NODE_ENV=development`, puedes probar el panel con `admin` / `admin`. El microservicio de contexto queda disponible localmente en `http://127.0.0.1:3002`.

### Ingesta manual de fuentes y línea base de rendimiento (`context-service`)

Para lanzar a demanda una fuente concreta (por ejemplo, el padrón municipal `malaga_population`) dentro del contenedor o en local:

```powershell
docker compose exec context-service pnpm run ingest:source -- malaga_population
```

Para ejecutar la línea base de rendimiento con `k6` contra `context-service` (`RQ-4`):

```powershell
cd context-service
pnpm run perf:baseline
```

## Salud y logs

Los healthchecks de `database` y `context-db` ejecutan `pg_isready` con el usuario y la base configurados cada 5 segundos, con timeout de 5 segundos y 5 reintentos. Comprueban disponibilidad de PostgreSQL, no la presencia de las tablas del dominio.

Con el `API_PORT` de `.env.example`, Swagger del backend está disponible en `http://localhost:3000/`. `GET http://localhost:3000/health` devuelve `{ "status": "ok" }` sin consultar PostgreSQL. Si cambias `API_PORT`, usa ese puerto en ambas URL. Compose no define un healthcheck para el backend.

Para `context-service` (con `CONTEXT_PORT=3002`), la documentación OpenAPI/Swagger está disponible en `http://127.0.0.1:3002/docs`. `GET http://127.0.0.1:3002/health` verifica la conectividad con `context-db` (`200` si responde, `503` en caso contrario) y `GET http://127.0.0.1:3002/v1/sources` muestra el estado y frescura de las 11 fuentes externas.

```bash
docker compose ps
docker compose logs --tail=100 database backend
docker compose logs -f backend
docker compose logs --tail=100 context-db context-service
docker compose logs -f context-service
```

## Auditoría opcional

El arranque habitual no activa auditoría ni requiere sus variables nuevas. Para habilitarla, incorpora a tu `.env` local las variables `AUDIT_DB_*`, `AUDIT_DATABASE_URL`, `AUDIT_PORT` y `RABBITMQ_*` de `.env.example`, sin sobrescribir las variables existentes. Sustituye las contraseñas de ejemplo por valores propios e independientes de la base principal.

`AUDIT_DATABASE_URL` debe apuntar a `audit-db:5432` y coincidir con el usuario, contraseña y base de `AUDIT_DB_*`. Codifica los caracteres reservados del usuario/contraseña dentro de la URL; `AUDIT_DB_PASSWORD` conserva la contraseña original. La base y RabbitMQ rechazan el arranque sin contraseña. Para PostgreSQL, la API y el migrador reciben únicamente su URL de auditoría; la API recibe además la configuración AMQP del consumidor. No heredan las credenciales de JWT, S3 ni de la base principal.

Desde la raíz:

```bash
docker compose --profile audit config --quiet
docker compose --profile audit up -d --build --wait audit-service
docker compose --profile audit ps -a
```

El comando inicia solo auditoría y sus dependencias. Primero espera a que `audit-db` acepte conexiones, después ejecuta `audit-migrate`, y solo inicia `audit-service` si la migración termina correctamente y RabbitMQ supera su healthcheck. Una migración fallida impide el inicio de la API. El migrador conserva Prisma CLI y herramientas de construcción; la imagen de ejecución contiene únicamente dependencias de producción y código compilado. Ambos usan el usuario `node`.

Con los valores de ejemplo:

| Acceso | Dirección |
| --- | --- |
| Salud del proceso | `http://127.0.0.1:3010/health` |
| Preparación de base y tabla | `http://127.0.0.1:3010/health/ready` |
| PostgreSQL de auditoría local | `127.0.0.1:5433` |
| AMQP local | `127.0.0.1:5672`, vhost `audit` |
| Administración RabbitMQ | `http://127.0.0.1:15672` |

El healthcheck del contenedor consulta `/health/ready`. Si la base cae, `/health` sigue respondiendo y preparación devuelve `503`; no indica que el historial esté completo ni que exista un consumidor activo. La autenticación de consultas sigue pendiente.

Para consumir eventos, configurar además `AUDIT_CONSUMER_ENABLED=true` y `AUDIT_RABBITMQ_URL` con las credenciales del broker, host `rabbitmq` y vhost `audit`. Compose pasa esos valores solo al servicio correspondiente; el backend conserva su activación independiente `AUDIT_PUBLISHER_ENABLED`. Recrear audit-service para aplicar el entorno. El consumidor añade las colas durables retry/failed sin cambiar la cola actual y confirma la conservación antes de retirar mensajes. Desactivar poniendo false y recreando audit-service conserva pendientes. Recuperación y reenvío individual explícito: [README de auditoría](../audit-service/README.md#consumidor-y-recuperación). No borrar volúmenes para recuperar un fallo.

Para volver a aplicar migraciones pendientes y revisar los servicios:

```bash
docker compose --profile audit run --rm audit-migrate
docker compose --profile audit logs --tail=100 audit-service audit-migrate audit-db rabbitmq
docker compose --profile audit stop audit-service rabbitmq audit-db
```

Los volúmenes de auditoría y RabbitMQ son independientes de `pgdata` y se conservan al reiniciar o recrear contenedores. El hostname del broker es estable para conservar su identidad en el volumen. Las credenciales de inicialización no cambian las de un volumen ya creado: modificar `.env` no rota automáticamente usuarios o contraseñas. No elimines volúmenes para resolver un error de acceso.

Para ejecutar auditoría fuera de Docker, inicia `audit-db` y `rabbitmq` con el perfil y configura `audit-service/.env` con una URL a `127.0.0.1:AUDIT_DB_PORT`, en vez de `audit-db:5432`. Después aplica migraciones e inicia el servicio según su [README](../audit-service/README.md).

La [verificación de infraestructura](development.md#comprobaciones) construye y comprueba estos servicios en un proyecto separado. Las evidencias ejecutadas y pendientes se registran en el [plan](spec/features/08-12-26-infraestructura-auditoria/plan.md).

## Notificaciones opcional

El arranque habitual no activa notificaciones ni requiere sus variables. Para habilitarlo, incorpora a tu `.env` local las variables `NOTIFICATIONS_DB_*`, `NOTIFICATIONS_DATABASE_URL` y `NOTIFICATIONS_PORT` de `.env.example`, y sustituye la contraseña de ejemplo por una propia. La contraseña de la URL debe coincidir, con sus caracteres reservados codificados.

Desde la raíz:

```bash
docker compose --profile notifications up -d --build --wait notification-service
docker compose --profile notifications ps
```

Inicia `notifications-db`, aplica las migraciones con `notification-migrate` y arranca `notification-service` solo si terminan bien. El servicio recibe únicamente su propia configuración: base, RabbitMQ, backend y canales.

| Acceso | Dirección |
| --- | --- |
| Salud del proceso | `http://127.0.0.1:3003/health` |
| Conexión con la base | `http://127.0.0.1:3003/health/ready` |
| PostgreSQL de notificaciones local | `127.0.0.1:5435` |
| Mailpit: web y SMTP | `http://127.0.0.1:8025` y `127.0.0.1:1025` |

Mailpit captura los correos de desarrollo sin enviarlos y no los conserva al recrear el contenedor. Ni Mailpit ni RabbitMQ se inician con el comando anterior, porque el consumidor y los canales están apagados.

### Activar los avisos

1. Define en tu `.env` las variables `RABBITMQ_*`, `AUDIT_RABBITMQ_URL`, `NOTIFICATIONS_RABBITMQ_URL`, `NOTIFICATIONS_SMTP_URL` y `NOTIFICATIONS_EMAIL_FROM` a partir de `.env.example`.
2. Genera un secreto propio para `NOTIFICATIONS_INTERNAL_TOKEN`; lo usan el backend y notificaciones:

   ```bash
   node -p "crypto.randomBytes(32).toString('base64url')"
   ```

3. Activa los interruptores:

   ```dotenv
   AUDIT_PUBLISHER_ENABLED=true
   NOTIFICATIONS_EMAIL_ENABLED=true
   NOTIFICATIONS_PUSH_ENABLED=true
   NOTIFICATIONS_CONSUMER_ENABLED=true
   ```

   `AUDIT_PUBLISHER_ENABLED` hace que el backend publique los eventos. El push es opcional.

4. Arranca primero notificaciones, para que cree su cola, y después el backend. Los eventos publicados antes de crear la cola no generan avisos:

   ```bash
   docker compose --profile notifications up -d --build --wait notification-service rabbitmq mailpit
   docker compose up -d --build --wait database backend
   ```

Si la outbox del backend tiene eventos antiguos sin publicar, se publicarán todos al activar el publicador y pueden generar avisos de cambios pasados. Compruébalo antes en un entorno con datos.

### Revisar los fallos

- **Eventos que no se pudieron procesar:** tras cinco reintentos de un minuto pasan a la cola `urbanpulse.notifications.failed`. Se consulta en la web de RabbitMQ (`http://127.0.0.1:15672`); la cabecera `x-notifications-codigo` indica el motivo. Una vez resuelta la causa, copia el contenido del mensaje y publícalo en `urbanpulse.notifications.events`, desde la página de esa cola. Repetirlo no duplica avisos.
- **Avisos que no se pudieron enviar:** están en la tabla `notifications` con estado `failed` y su código en `last_error`. El [README del servicio](../notification-service/README.md#envíos-y-reintentos) explica los códigos.

```bash
docker compose --profile notifications exec notifications-db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT type, channel, status, attempts, last_error, created_at FROM notifications ORDER BY created_at DESC LIMIT 20"'
```

## Parada y persistencia

```bash
docker compose stop
docker compose down
```

Para detener o revertir únicamente el microservicio de contexto sin afectar al backend de incidencias ni al panel web (si el backend tiene la integración activa, degrada en silencio o puede desactivarse con `CONTEXT_SERVICE_ENABLED=false`):

```bash
docker compose stop context-service context-db
```

`stop` detiene los contenedores; `down` retira los contenedores y la red, conservando por defecto los volúmenes nombrados. `pgdata` conserva la base de datos de incidencias y `context_pgdata` conserva los datos territoriales, urbanos y meteorológicos de `context-db` entre recreaciones. Eliminar los volúmenes, incluido mediante `docker compose down -v`, elimina sus datos.

La API mantiene usuarios, incidencias, ubicaciones e historiales en PostgreSQL. Reiniciar el backend no elimina esos registros. Las fotos se guardan en S3. Sin `S3_BUCKET` o `S3_REGION`, el alta de incidencias sigue disponible y la subida de fotos devuelve `503` con el mensaje «El almacenamiento de fotos no está configurado».

Guías: [arquitectura](architecture.md), [desarrollo](development.md), [backend](../backend/README.md) y [context-service](../context-service/README.md).

## Consultas de auditoría (#267)

El backend ofrece GET /audit/events, GET /audit/events/:eventId y GET /audit/statistics exclusivamente a usuarios activos admin/auditor, validando JWT y rol actual en la base principal incluso con DEV_MODE. El servicio interno autentica cada consulta con AUDIT_INTERNAL_TOKEN; no recibe JWT del usuario ni consulta la base principal.

Activar AUDIT_QUERY_ENABLED=true en ambos procesos; configurar origen AUDIT_SERVICE_URL y token aleatorio base64url de 32 bytes en backend, el mismo token y otra clave AUDIT_CURSOR_SECRET de 32 bytes en audit-service. No reutilizar JWT_SECRET. Compose local usa http://audit-service:3001 y exige AUDIT_INTERNAL_ALLOW_HTTP=true explícito: no cifra transporte, usar HTTPS en entornos no confiables. Mantener secretos fuera de Git y rotarlos coordinadamente; la rotación de cursor invalida recorridos anteriores. Desactivado conserva salud/consumidor y responde 503 a consultas públicas autorizadas.

Filtros: incidentId, actorType, actorId compatible con tipo, action, from/to UTC reales; se intersectan y rechazan repeticiones, anidaciones, vacíos y desconocidos. Listado: limit=20 por defecto, máximo 100, cursor opaco autenticado ligado a filtros, orden occurredAt/eventId descendente, sin instantánea entre páginas. Cambiar limit está permitido; cambiar filtros exige reiniciar. Motivo y changes solo en detalle.

Indicadores: granularity=day|week|month, UTC con semanas desde lunes; ambos extremos temporales o ninguno (últimos 30 días incluyendo hoy), máximo 366 inclusivos; cinco acciones y períodos con ceros. Una sentencia garantiza coherencia de sumas. coverageStartedAt=null porque no existe activación global confirmada; consistency=eventual. Caídas y timeouts son 503, nunca resultados vacíos ficticios.

Verificación nueva, desde backend: `npm run verify:consultas-auditoria`. Requiere dependencias de ambos componentes ya instaladas y Docker accesible; compila audit-service automáticamente, crea proyecto/bases con nombres únicos (PostGIS y PostgreSQL), conserva volúmenes y no usa bases habituales, AWS ni telemetría. Incluye HTTP real de módulos de consultas/autenticación sin arrancar el AppModule con Observe; no demuestra integración externa de telemetría ni recorrido completo #279. Regresión del consumidor, desde audit-service: `npm run verify:consumidor`. No borrar volúmenes para repetir.

## Operación de auditoría (#279)

La [guía operativa](auditoria/operacion.md) recoge activación por etapas, registro del inicio conocido de cobertura, inspección/reenvío de fallidos, copias coordinadas de ambas bases y del broker, restauración en destinos nuevos y desactivación sin borrar datos. El productor siempre captura las operaciones cubiertas; apagar el publicador solo acumula en outbox. Cambiar variables requiere recrear el proceso afectado, sin recrear bases ni borrar volúmenes. No existe una fecha global confirmada ni retención definitiva acordada con cliente.

Métricas y ejemplo de scrape privado en [observabilidad](auditoria/observabilidad.md); el colector común continúa pendiente de acceso/aceptación. El [recorrido integrado](auditoria/pruebas-integradas.md) y la [carga local](auditoria/carga.md) tienen resultados registrados. Desde backend, `npm run verify:auditoria-operacion` prepara dos proyectos aislados y ensaya dump/restore SQL, consultas, recuperación de pendiente y duplicado. No restaura físicamente mensajes del broker ni acredita permisos SQL/cloud; ver el estado real de ejecución en el [plan](spec/features/26-12-19-validacion-operacion-auditoria/plan.md).
