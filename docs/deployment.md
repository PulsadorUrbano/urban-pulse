# Despliegue y operación con Compose

## Servicios

El `docker-compose.yml` de la raíz define PostgreSQL/PostGIS, backend, frontend web y el microservicio independiente de contexto externo con su propia base de datos PostgreSQL/PostGIS. La aplicación móvil se ejecuta mediante el procedimiento de su README. Para configurar el almacenamiento de fotos en S3, consulta la [guía de conexión](conexion-s3-fotos.md).

| Servicio | Configuración | Acceso y almacenamiento |
| --- | --- | --- |
| `database` | `imresamu/postgis:16-3.5-bookworm`, contenedor `urbanpulse_db`. | `database:5432` desde la red de Compose y `127.0.0.1:5432` desde el equipo local. Volumen `pgdata` en `/var/lib/postgresql/data`. |
| `backend` | Construcción desde `backend/Dockerfile`, contenedor `urbanpulse_backend`. | Puerto `API_PORT` publicado en el mismo puerto. Consulta opcionalmente `context-service` por HTTP interno con fallback silencioso. |
| `frontend-web` | Construcción desde `frontend-web/Dockerfile`, contenedor `urbanpulse_frontend_web`; build con Node.js y servicio estático con Nginx. | Puerto 80 del contenedor publicado como `WEB_PORT` (8080 por defecto); `/api/` se redirige al backend interno. |
| `context-db` | `imresamu/postgis:16-3.5-bookworm`, contenedor `urbanpulse_context_db`. | `context-db:5432` desde la red de Compose (`urbanpulse_net`) y `127.0.0.1:5433` (`CONTEXT_DB_PORT`) desde el equipo local. Volumen `context_pgdata` en `/var/lib/postgresql/data`. |
| `context-service` | Construcción desde `context-service/Dockerfile`, contenedor `urbanpulse_context_service`. | `context-service:3002` en la red interna `urbanpulse_net` y `127.0.0.1:3002` (`CONTEXT_PORT`) desde el equipo local. |

Los servicios utilizan `restart: always` y la red bridge `urbanpulse_net`. El backend depende únicamente de que PostgreSQL (`database`) supere su healthcheck; no bloquea su arranque si `context-service` está detenido. El frontend espera a que el backend se inicie. De forma independiente, `context-service` depende únicamente de que `context-db` supere su healthcheck y nunca accede a `database`.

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

Para el microservicio de contexto externo, `.env.example` incluye las variables dedicadas `CONTEXT_DB_NAME`, `CONTEXT_DB_USER`, `CONTEXT_DB_PASSWORD`, `CONTEXT_DB_PORT` (`5433` por defecto), `CONTEXT_PORT` (`3002` por defecto), `CONTEXT_DB_SYNC` (`deploy` por defecto para aplicar las migraciones de `context-db` al arrancar), `AEMET_API_KEY` y `WEATHER_RETENTION_DAYS` (`90` por defecto). Compose construye la conexión `DATABASE_URL` de `context-service` hacia `context-db:5432` a partir de `CONTEXT_DB_*` y enlaza ambos contenedores exclusivamente a `127.0.0.1` en el equipo anfitrión. Sustituye `CONTEXT_DB_PASSWORD` por una contraseña propia y no guardes nunca claves ni secretos reales (incluida `AEMET_API_KEY`) en Git. Si `AEMET_API_KEY` se deja vacía, `context-service` arranca y sirve con normalidad los datos abiertos de Málaga, mientras que las fuentes meteorológicas de AEMET permanecen degradadas (`stale: true`).

Para la integración entre `backend` y `context-service` (Fase 2), `.env.example` define:
- `CONTEXT_SERVICE_ENABLED` (`true` por defecto): interruptor de desactivación inmediata. Si se establece en `false`, el backend omite todas las consultas a `context-service` sin necesidad de recompilar ni reiniciar la base de datos.
- `CONTEXT_SERVICE_URL` (`http://context-service:3002` en Compose; `http://127.0.0.1:3002` al ejecutar el backend localmente fuera de Docker).
- `CONTEXT_SERVICE_TIMEOUT_MS` (`1500` ms por defecto): tiempo máximo de espera por consulta antes de degradar en silencio.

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

Para lanzar a demanda una fuente manual (como el padrón municipal `malaga_population`) dentro del contenedor o en local:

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
