# Backend de Urban Pulse

API NestJS con TypeScript para autenticación y gestión de incidencias urbanas. Los módulos activos son configuración, Nest Observe, Prisma, autenticación, salud e incidencias.

## Instalación y arranque

### Requisitos y configuración

El componente usa pnpm 10.34.8 y `pnpm-lock.yaml`. `package.json` declara Node.js ≥22. Necesita PostgreSQL accesible y las tablas de usuarios y ciudadanía para las operaciones de autenticación.

Desde `backend/`, copia el ejemplo solo si todavía no tienes `.env`:

```powershell
Copy-Item .env.example .env
```

| Variable | Uso |
| --- | --- |
| `PORT` | Puerto HTTP; por defecto 3000. |
| `DATABASE_URL` | Conexión a PostgreSQL para Prisma y autenticación. |
| `JWT_SECRET` | Secreto para firmar y verificar tokens. |
| `JWT_EXPIRES_IN` | Duración de los tokens. |
| `NODE_ENV` | Con `development`, activa la creación de usuarios de desarrollo al arrancar. |
| `DB_SYNC` | Vacío: no sincroniza tablas. `dbpush`: ejecuta `prisma db push`. `deploy`: ejecuta `prisma migrate deploy`. |
| `S3_BUCKET` y `S3_REGION` | Bucket privado y región de las fotos de incidencias. |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN` | Credenciales del backend local; el token de sesión solo aplica a credenciales temporales. |
| `OBSERVE_APP_KEY` y `OBSERVE_APP_SECRET` | Credenciales de Nest Observe. |

No versiones los archivos `.env` ni credenciales reales. La configuración de contenedores se explica en [despliegue](../docs/deployment.md) y la de fotos en la [guía S3](../docs/conexion-s3-fotos.md).

### Arranque exclusivo de incidencias

Desde `backend/`, ejecutar `pnpm run build` y luego `pnpm run start:incidencias`.
Este proceso publica incidencias, categorías, salud y Swagger. Las rutas de
autenticación se sirven en el arranque habitual con `pnpm run start:prod`.

El arranque de incidencias usa la base de datos actual mediante `DATABASE_URL`
y verifica los JWT con la configuración existente. Conserva las consultas
locales de identidad y organización. Ambos arranques son alternativas de
despliegue sobre esa base. Compose mantiene el arranque habitual.

[Especificación del servicio de incidencias](docs/spec/features/26-12-14-extraer-microservicio-incidencias/spec.md)

### Arranque local

Desde la raíz:

```bash
cd backend
pnpm install --frozen-lockfile
pnpm run start:dev
```

Configura el entorno y prepara la base de datos antes del arranque. El ejemplo deja `DB_SYNC` vacío. La configuración CLI de Prisma está en `prisma7.config.ts`; para utilizarla explícitamente:

```bash
pnpm exec prisma generate --config prisma7.config.ts
```

Los scripts `start`, `start:dev` y `build` generan el cliente Prisma con `prisma7.config.ts`. La imagen Docker lo genera durante el build y arranca con `pnpm run start:prod`. Con `DB_SYNC=deploy`, el backend espera a que Prisma aplique las migraciones y detiene el arranque si fallan.

Swagger se publica en `http://localhost:3000/`. `GET /health` devuelve `{ "status": "ok" }`; no consulta PostgreSQL. Ajusta la dirección si defines otro `PORT`.

### Acceso libre para desarrollo

Con `NODE_ENV=development` y `DEV_MODE=true`, las consultas conservan el acceso de desarrollo para todos los clientes de la instancia. Configúralo en `backend/.env` o en el `.env` de la raíz para Compose y reinicia. `/auth/me` conserva el administrador de desarrollo; esa respuesta no acredita la identidad para una escritura.

Crear incidencias, cambiar estado/prioridad/asignación y añadir fotos requieren JWT real y permisos vigentes incluso con DEV_MODE. En Swagger, inicia sesión y usa **Authorize** con ese token. Alta y fotos requieren rol `civic` y vínculo ciudadano; los demás cambios mantienen sus permisos de negocio. Las operaciones escriben en PostgreSQL y S3 normalmente. El arranque falla si faltan las identidades de desarrollo o si DEV_MODE=true se usa fuera de development. Login y registro conservan sus contratos.

Especificación y plan: [acceso libre de desarrollo](docs/spec/features/26-11-29-swagger-dev-mode/spec.md).

### Auditoría mediante outbox

Antes de arrancar esta versión sobre una base existente, aplica sus migraciones desde `backend/`:

```bash
npx --yes pnpm@10.34.8 exec prisma migrate deploy --config prisma7.config.ts
```

Incidencia, historiales actuales, contador y evento pendiente se guardan en la misma transacción de la base principal. Si falla la outbox, se revierte el cambio. La primera operación auditada de una incidencia antigua empieza en la versión 1; no se importan historiales. S3 queda fuera de la transacción SQL. El evento de fotos contiene únicamente sus identificadores y un reintento de tanda confirmada no genera otro evento.

La tabla `audit_outbox` conserva pendientes con `fechaPublicacion=null`. Esta entrega no los publica ni necesita RabbitMQ o `audit-service` disponibles para confirmar cambios. El publicador y consumidor se implementarán en issues posteriores; mientras tanto, los pendientes se acumulan sin limpieza automática.

Para verificar migración, rollback y concurrencia con PostgreSQL real, desde `backend/` y con Docker Desktop disponible:

```bash
npm run verify:outbox
```

El comando compila y ejecuta los servicios sobre un PostgreSQL aislado del proyecto Compose `urbanpulse-outbox-verificacion`, con puerto local dinámico y una base nueva por ejecución. Usa credenciales de prueba y un doble de S3; no utiliza la base habitual, RabbitMQ ni AWS real. Aplica las migraciones anteriores, inserta datos de prueba, aplica la nueva y comprueba su reaplicación; después verifica eventos, versiones, idempotencia y rollback mediante un fallo SQL inyectado. Retira contenedores/red al finalizar y conserva el volumen y la base de evidencias. No ejecutes simultáneamente dos verificaciones con el mismo proyecto.

Con el mismo método, `npm run verify:agrupacion` comprueba la migración de la agrupación de incidencias (#338): datos anteriores conservados, un solo nivel, uniones concurrentes e historial inmutable. Después recorre por HTTP la API de unir, separar y propagar cambios (#340). Usa los proyectos Compose `urbanpulse-agrupacion-verificacion` y `urbanpulse-apiagrupacion-verificacion` y también conserva sus volúmenes. `npm run verify:candidatos` mide las sugerencias de duplicados (#339) con un conjunto anotado y 50.000 incidencias ficticias, en el proyecto `urbanpulse-candidatos-verificacion`. `npm run verify:avisos-agrupacion` comprueba los avisos de un grupo (#342) con `notification-service` real; requiere haber ejecutado `pnpm install` en esa carpeta y retira sus contenedores al terminar. Unir y separar requieren `INCIDENT_GROUPING_ENABLED=true`; [plan](../docs/spec/features/27-01-01-unificacion-reportes/plan.md).

Al ejecutar automáticamente `docker compose exec/run`, usar siempre `-T`.

Alcance y resultados: [spec](docs/spec/features/26-12-08-outbox-auditoria/spec.md) y [plan](docs/spec/features/26-12-08-outbox-auditoria/plan.md).

## API

Los contratos detallados, validaciones y respuestas tienen su ubicación principal en el [catálogo de endpoints](docs/spec/endpoint/README.md).

La PR #158 permite al frontend móvil crear incidencias mediante JSON y JWT. La app todavía no sube las fotos seleccionadas al backend real; ese cambio móvil queda fuera de esta rama.

| Método y ruta | Función |
| --- | --- |
| `POST /auth/register` | Registrar un ciudadano. |
| `POST /auth/login` | Iniciar sesión y obtener un JWT. |
| `GET /auth/me` | Consultar el usuario autenticado mediante un token Bearer. |
| `GET /categories` | Consultar el catálogo persistido de categorías. |
| `POST /incidents` | Crear una incidencia con JSON y JWT. |
| `POST /incidents/:id/images` | Añadir entre una y ocho fotos a una incidencia propia. |
| `GET /incidents` | Listar incidencias con cursor en cabeceras (`limit` por defecto 10, máximo 100) y filtro opcional `civicId`. |
| `GET /incidents/:id` | Consultar una incidencia. |
| `PATCH /incidents/:id/status` | Validar o rechazar una incidencia reportada, con motivo y actor derivado del JWT. |
| `PATCH /incidents/:id/priority` | Cambiar la prioridad de una incidencia validada, con motivo y actor derivado del JWT. |
| `PATCH /incidents/:id/assignment` | Asignar departamento y equipo con motivo e historial. |
| `GET /incidents/:id/assignments` | Consultar el historial de asignaciones según el ámbito del usuario. |

El alta recibe JSON con `title` de 4 a 35 caracteres y coordenadas obligatorias. La categoría, la descripción, el activo y la dirección son opcionales. Si no se envía una dirección, el backend intenta resolverla con Nominatim; una dirección manual tiene prioridad. Los resultados solo se guardan si incluyen vía, número, código postal de cinco dígitos y distrito de Málaga reconocido. Los fallos del geocodificador no impiden crear la incidencia. `civicId` procede de la sesión y no se admite en el cuerpo. Tampoco se admiten `images`, archivos ni multipart en esa ruta. Devuelve `201`, el recurso y la cabecera `Location`. Las fotos se suben después por `POST /incidents/:id/images`; el detalle incluye URL de lectura temporales. Sin `S3_BUCKET` o `S3_REGION`, la subida devuelve `503` con un mensaje de configuración y la incidencia se puede crear sin fotos.

La geocodificación usa `NOMINATIM_ENDPOINT`, `NOMINATIM_USER_AGENT` y `NOMINATIM_TIMEOUT_MS`, configurables en `backend/.env` al ejecutar el backend fuera de Compose o en el `.env` raíz para Compose. Solo se envían las coordenadas; no se envían el título, la descripción, el token ni la identidad del ciudadano. El cliente limita las consultas a una por segundo por proceso, abandona la cola al superar un segundo y mantiene el timeout activo hasta leer el cuerpo JSON. Si vence cualquiera de esos límites, la incidencia se crea sin dirección y la consulta vencida no se ejecuta después. Los resultados se guardan en una caché en memoria durante 24 horas. El servicio público de Nominatim es de baja capacidad: varias réplicas requieren un limitador compartido o un proveedor/servicio propio. Se debe respetar la [política de uso de Nominatim](https://operations.osmfoundation.org/policies/nominatim/) y, si los resultados se muestran directamente a usuarios, incluir la atribución de OpenStreetMap que exige el proveedor.

`GET /auth/me` y las rutas de incidencia individuales utilizan `JwtAuthGuard`; el listado y el filtro `civicId` siguen sin requerir autenticación. El listado usa cursor keyset, no OFFSET. El arranque no configura CORS explícitamente.

## Scripts y comprobaciones

Desde `backend/`:

| Comando | Función |
| --- | --- |
| `pnpm run start` | Arrancar con Nest CLI. |
| `pnpm run start:dev` | Generar el cliente Prisma y arrancar con recarga. |
| `pnpm run start:debug` | Arrancar con depurador y recarga. |
| `pnpm run build` | Generar el cliente Prisma y compilar con Nest. |
| `pnpm run start:prod` | Ejecutar `node dist/main` después de compilar. |
| `pnpm run lint` | Oxlint con comprobación de tipos sobre `src/` y `test/`. |
| `pnpm test` | Pruebas unitarias con Vitest. |
| `pnpm run test:watch` | Vitest en modo observación. |
| `pnpm run test:cov` | Cobertura unitaria. |
| `pnpm run test:debug` | Depuración de pruebas sin paralelismo entre archivos. |
| `pnpm run test:e2e` | Suite e2e con configuración separada; según `AGENTS.md`, requiere petición explícita. |
| `pnpm run format` | Reescribir el formato de los archivos TypeScript de `src/` y `test/`. |

La configuración unitaria descubre `**/*.spec.ts` y la e2e `**/*.e2e-spec.ts`. 

## Publicación de auditoría

El publicador opcional envía los eventos de `audit_outbox` fuera de la transacción de negocio. Aplica la migración `20261209000000_publicador_outbox_auditoria` antes de activarlo. Conserva los eventos y su identidad al reintentar; pueden llegar repetidos o fuera de orden. Publicado significa confirmado y enrutado por RabbitMQ, no consumido por `audit-service` (pendiente de #262).

Configura `AUDIT_PUBLISHER_ENABLED=true` y `AUDIT_RABBITMQ_URL` en tu entorno. Usa host `localhost` y el puerto publicado para el backend local, o `rabbitmq:5672` dentro de Compose, con vhost `audit`. Los ejemplos están en `backend/.env.example` y `.env.example` raíz. Arranca el broker desde la raíz con `docker compose --profile audit up -d rabbitmq`; el backend puede arrancar antes o continuar si RabbitMQ cae. No se requiere activar `audit-service` para publicar.

Las reservas duran 30 segundos, la conexión/topología y la confirmación tienen un límite de 5 segundos cada una y los reintentos esperan de 1 a 60 segundos con variación acotada. Los tiempos se comparan con el reloj de PostgreSQL. Las reservas abandonadas se recuperan tras su caducidad y la próxima fecha persistida; no hay límite de reintentos ni eliminación automática. Para detener el envío, configura `AUDIT_PUBLISHER_ENABLED=false` y reinicia el backend: los cambios seguirán acumulando su outbox. Conserva la migración y los datos.

Desde `backend/`, `npm run verify:publicador` (o `pnpm run verify:publicador`) comprueba migración, coordinación, fallos y recuperación en PostGIS/RabbitMQ aislados. Requiere Docker Desktop; crea un proyecto/base nuevos con puertos dinámicos y retira sus contenedores al terminar, conservando los volúmenes. No usa la base habitual ni AWS. Incluye una espera real de unos 32 segundos. La pérdida de confirmación se simula ocultando al trabajador una confirmación recibida realmente; el cierre de conexión en vuelo se prueba aparte.

El consumo de mensajes del script solo inspecciona el broker de prueba. Resultados y limitaciones: [plan de #257](../docs/spec/features/26-12-09-publicador-outbox-auditoria/plan.md).

## Estructura del subproyecto

| Ruta | Contenido |
| --- | --- |
| `src/auth/` | Registro, login, tokens y validación de sesión. |
| `src/incidents/` | Incidencias, categorías, autorización, validaciones y persistencia Prisma. |
| `src/prisma/` | Conexión y sincronización de esquema según `DB_SYNC`. |
| `src/dev-seed/` | Usuarios de desarrollo cuando `NODE_ENV=development`. |
| `src/health/` | Comprobación de salud. |
| `src/main.ts` y `src/app.module.ts` | Arranque, Swagger y composición de módulos. |

### Persistencia

Los usuarios y ciudadanos se almacenan en PostgreSQL mediante Prisma. Las contraseñas se guardan con hash bcrypt. El esquema `prisma/schema.prisma` también define incidencias, ubicaciones y cambios de estado y prioridad.

`IncidentsService` usa Prisma para incidencias, ubicaciones e historiales; la creación y los cambios auditados usan transacciones. `FotosIncidenciaService` guarda las fotos en S3 y sus referencias en `IncidentImage`. Las migraciones se aplican en orden: `20261115000000_imagenes_s3` crea esa tabla; `20261117000000_model_integrity` añade categorías, activos, direcciones, contextos y restricciones; `20261118000000_close_model` exige ubicación, crea el catálogo controlado y cierra la auditoría de asignaciones. Las dos últimas se detienen ante datos históricos incompatibles para corregirlos antes de poblar la base. No se aplican automáticamente salvo que `DB_SYNC=deploy` se configure expresamente.

El [DBML](../database/diagram.dbml) y el [SQL de referencia](docs/migrations/001_base_diagram.sql) describen el modelo de datos del proyecto.

Guías: [arquitectura](../docs/architecture.md), [desarrollo](../docs/development.md), [despliegue](../docs/deployment.md), [contribución](../CONTRIBUTING.md) y [ADRs](../docs/adr/).
### Cierre del modelo y auditoría de asignaciones

La migración `20261118000000_close_model` exige categoría y ubicación y conserva el máximo de 35 caracteres del título. Mantiene los UUID del catálogo anterior y establece diez categorías controladas y quince tipos de activo urbano; las categorías históricas ajenas se conservan inactivas.
`citizens` y `TeamMember` pueden coexistir para un usuario; un usuario solo pertenece a un equipo. `DepartmentMember` determina el ámbito del rol `department`.
Las asignaciones requieren `cause` y resultado con departamento y equipo; se guardan con historial inmutable. `GET /incidents/:id/assignments` permite consultarlo.
Las transiciones adicionales están implementadas con autorización por departamento o técnico asignado; las incidencias se conservan permanentemente y las fotos se guardan en S3.
Los clientes deben enviar coordenadas al crear, y motivo al asignar. No se han adaptado los frontends en este cambio.
La migración se detiene ante datos históricos incompatibles. La secuencia completa se comprobó en un PostgreSQL temporal; ninguna base existente fue modificada.

## Rol auditor (#268, 2026-12-13)

El rol `auditor` es lector independiente de `analyst`. Login y perfil actual lo admiten; el registro público sigue creando exclusivamente `civic` y rechaza `role`. No concede administración de incidencias ni amplía actores productores v1.

Cuenta de desarrollo: con `NODE_ENV=development`, activar `DEV_AUDITOR_ENABLED=true` y definir `DEV_AUDITOR_PASSWORD` (mínimo 12 caracteres, máximo 72 bytes UTF-8). El seed prepara `auditor` / `auditor@urbanpulse.dev`, guarda hash y no reactiva bajas. No existe contraseña predeterminada. Las consultas de auditoría se implementan en #267.

## Consultas de auditoría (#267)

El backend ofrece GET /audit/events, GET /audit/events/:eventId y GET /audit/statistics exclusivamente a usuarios activos admin/auditor, validando JWT y rol actual en la base principal incluso con DEV_MODE. El servicio interno autentica cada consulta con AUDIT_INTERNAL_TOKEN; no recibe JWT del usuario ni consulta la base principal.

Activar AUDIT_QUERY_ENABLED=true en ambos procesos; configurar origen AUDIT_SERVICE_URL y token aleatorio base64url de 32 bytes en backend, el mismo token y otra clave AUDIT_CURSOR_SECRET de 32 bytes en audit-service. No reutilizar JWT_SECRET. Compose local usa http://audit-service:3001 y exige AUDIT_INTERNAL_ALLOW_HTTP=true explícito: no cifra transporte, usar HTTPS en entornos no confiables. Mantener secretos fuera de Git y rotarlos coordinadamente; la rotación de cursor invalida recorridos anteriores. Desactivado conserva salud/consumidor y responde 503 a consultas públicas autorizadas.

Filtros: incidentId, actorType, actorId compatible con tipo, action, from/to UTC reales; se intersectan y rechazan repeticiones, anidaciones, vacíos y desconocidos. Listado: limit=20 por defecto, máximo 100, cursor opaco autenticado ligado a filtros, orden occurredAt/eventId descendente, sin instantánea entre páginas. Cambiar limit está permitido; cambiar filtros exige reiniciar. Motivo y changes solo en detalle.

Indicadores: granularity=day|week|month, UTC con semanas desde lunes; ambos extremos temporales o ninguno (últimos 30 días incluyendo hoy), máximo 366 inclusivos; cinco acciones y períodos con ceros. Una sentencia garantiza coherencia de sumas. coverageStartedAt=null porque no existe activación global confirmada; consistency=eventual. Caídas y timeouts son 503, nunca resultados vacíos ficticios.

Verificación nueva, desde backend: `npm run verify:consultas-auditoria`. Requiere dependencias de ambos componentes ya instaladas y Docker accesible; compila audit-service automáticamente, crea proyecto/bases con nombres únicos (PostGIS y PostgreSQL), conserva volúmenes y no usa bases habituales, AWS ni telemetría. Incluye HTTP real de módulos de consultas/autenticación sin arrancar el AppModule con Observe; no demuestra integración externa de telemetría ni recorrido completo #279. Regresión del consumidor, desde audit-service: `npm run verify:consumidor`. No borrar volúmenes para repetir.

Privacidad de telemetría: /audit y sus subrutas se excluyen de la captura HTTP automática de Observe para no registrar URLs con filtros o cursores. Se conserva el logger HTTP de plantilla de ruta, estado y duración; no se verificó un colector externo.

## Observabilidad de auditoría (#280)

Logs seguros con correlación y métricas privadas opcionales en `GET /internal/metrics`, con `AUDIT_METRICS_ENABLED` y un `AUDIT_METRICS_TOKEN` independiente. Configuración, catálogo, límites de los gauges e integración con el colector en la [guía de observabilidad](../docs/auditoria/observabilidad.md). Verificación aislada nueva desde `backend/`: `npm run verify:observabilidad`; no sustituye el recorrido completo ni las pruebas de carga.

## Verificación integrada de auditoría (#281)

Desde esta carpeta, `npm run verify:auditoria` comprueba operaciones HTTP/JWT → outbox → RabbitMQ → audit-db → consultas, incluidos permisos, rollback, caídas, reenvío y duplicados. Usa recursos aislados y conserva volúmenes; requiere dependencias de ambos servicios y Docker. Recorrido, límites externos y limpieza en la [guía de pruebas integradas](../docs/auditoria/pruebas-integradas.md). Resultados ejecutados y pendientes en el plan enlazado desde esa guía.

## Mediciones locales de auditoría (#282)

Desde esta carpeta, `npm run verify:auditoria-carga -- --humo` comprueba el lanzador; `npm run verify:auditoria-carga` ejecuta la carga completa. Usa k6 en Docker y recursos aislados, conserva volúmenes y guarda evidencias bajo `docs/auditoria/resultados-carga/`. Perfil, recursos, límites y criterios de dictamen en la [guía de carga](../docs/auditoria/carga.md). Preparar el script o superar el humo no acredita los objetivos de 5 s/500 ms.

## Operación de auditoría (#283)

Activación, cobertura, diagnóstico, copias/restauración y desactivación en la [guía de operación](../docs/auditoria/operacion.md). Desde esta carpeta, `npm run verify:auditoria-operacion` ensaya dos bases restauradas en un proyecto nuevo, consultas, pendiente, duplicado y desactivación/reactivación; requiere Docker y conserva los volúmenes de ambos proyectos. No restaura físicamente mensajes RabbitMQ ni configura permisos SQL de producción. El productor transaccional permanece activo aunque se desactive el publicador.
