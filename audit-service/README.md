# Servicio de auditoría

Microservicio independiente de UrbanPulse con NestJS, TypeScript y Prisma. Incluye arranque, configuración validada, salud y modelo de eventos con migraciones propias. La recepción de mensajes y las consultas públicas de auditoría siguen pendientes de sus issues.

Referencias: [contratos](../docs/auditoria/contratos.md), [spec](../docs/spec/features/08-12-26-infraestructura-auditoria/spec.md) y [plan](../docs/spec/features/08-12-26-infraestructura-auditoria/plan.md).

## Desarrollo local

Requiere Node.js 22 o superior y pnpm 10.34.8. Ejecutar desde `audit-service/`:

```bash
pnpm install --frozen-lockfile
cp .env.example .env
pnpm run migrate:deploy
pnpm run start:dev
```

En PowerShell, usar `Copy-Item .env.example .env` para crear la configuración local. No sobrescribir un `.env` existente. El archivo se carga desde el directorio de trabajo y las variables ya definidas en el proceso tienen prioridad.

Si `pnpm` no está instalado globalmente, sustituirlo por `npx --yes pnpm@10.34.8`; por ejemplo, `npx --yes pnpm@10.34.8 install --frozen-lockfile` y `npx --yes pnpm@10.34.8 run start:dev`. No mezclar instalaciones con npm ni crear un segundo lockfile.

| Variable | Predeterminado | Validación |
| --- | --- | --- |
| `PORT` | `3001` | Dígitos decimales, entero entre 1 y 65535; vacío no válido |
| `NODE_ENV` | `development` | `development`, `test` o `production`; vacío no válido |
| `AUDIT_DATABASE_URL` | Sin predeterminado | URL PostgreSQL obligatoria con host, usuario, contraseña y base; independiente del backend |

Completa `AUDIT_DATABASE_URL` con una base PostgreSQL propia, accesible y vacía antes de ejecutar la migración. El ejemplo usa el puerto local 5433; la infraestructura Compose se incorpora en #250. Codifica los caracteres reservados de las credenciales en la URL (por ejemplo, `@` como `%40`). No reutilices `DATABASE_URL` ni las credenciales del backend.

La configuración se valida antes de crear la aplicación. Los errores propios indican la variable y la regla sin imprimir el valor recibido. La conexión es diferida: una caída de PostgreSQL no impide que el proceso arranque y responda a `/health`, pero deja `/health/ready` en `503`. No se requieren variables de RabbitMQ hasta implementar el consumidor.

El proceso escucha en `0.0.0.0` para admitir su posterior ejecución en contenedor. No habilita CORS ni sirve una interfaz web. Para terminar el desarrollo local, usar `Ctrl+C`.

## Salud

`GET http://localhost:3001/health`, sin cuerpo ni autenticación, devuelve `200`:

```json
{ "status": "ok" }
```

Solo confirma que el proceso responde. No consulta PostgreSQL, RabbitMQ ni comprueba cobertura del historial.

`GET /health/ready` comprueba la conexión y la presencia de la tabla migrada, sin leer contenido del historial. Devuelve `200` con `{ "status": "ok" }` o `503` con el mensaje `La base de auditoría no está preparada.`. La espera se limita a dos segundos y el driver limita también conexión/consulta a un segundo. Ninguna de las dos rutas requiere JWT ni revela credenciales. Las rutas `/audit/events` y `/audit/statistics` siguen siendo contratos futuros.

## Persistencia y migraciones

El modelo `EventoAuditoria` se guarda en `audit_events`: UUID de evento e incidencia, actor discriminado, acción, versiones, fechas UTC con milisegundos, correlación, motivo opcional y cambios JSONB. Las acciones Prisma se traducen a los valores del contrato mediante `@map`. `incidentVersion` es `BigInt` en Prisma; al exponer el contrato se convertirá al entero seguro definido en la versión 1. No devolver directamente un `BigInt` mediante JSON.

La migración impone identidad única de evento y de pareja incidencia/versión, índices de tiempo/incidencia/actor/acción y restricciones básicas de versión, actor y motivo. Un trigger rechaza UPDATE, DELETE y TRUNCATE del historial. Esta protección no sustituye los permisos de administración ni la validación completa del evento que incorporará el consumidor. No hay relaciones con tablas de la base principal.

`pnpm run migrate:deploy` aplica las migraciones versionadas de `prisma/migrations/`; repetirlo no reaplica una migración completada. No se ejecutan `db push`, semillas ni migraciones al arrancar la API. `pnpm run build` genera y compila el cliente Prisma sin necesitar conexión a PostgreSQL; la URL sigue siendo obligatoria para iniciar el servicio o aplicar migraciones.

## Comandos

| Comando | Uso |
| --- | --- |
| `pnpm run start:dev` | Desarrollo con recarga |
| `pnpm run start` | Compilar e iniciar con Nest CLI |
| `pnpm run build` | Compilar producción en `dist/`, sin pruebas |
| `pnpm run prisma:generate` | Generar cliente Prisma ESM en `src/generated/prisma/` |
| `pnpm run prisma:validate` | Validar esquema y configuración de Prisma |
| `pnpm run migrate:deploy` | Aplicar migraciones a la base indicada por `AUDIT_DATABASE_URL` |
| `pnpm run start:prod` | Ejecutar `dist/main.js` previamente compilado |
| `pnpm run typecheck` | Comprobar tipos de código, pruebas y configuración |
| `pnpm run lint` | Analizar código y pruebas con Oxlint |
| `pnpm test` | Pruebas unitarias sin servicios externos |

Las pruebas viven en `test/`, separadas por funcionalidad. Verifican configuración, salud, tiempos de espera, conexión y cierre con dobles; no abren puertos ni requieren Docker. Genera el cliente con `pnpm run prisma:generate` antes de pruebas o tipos tras una instalación limpia.

## Docker Compose

La [guía de despliegue](../docs/deployment.md#auditoría-opcional) describe las variables y el perfil `audit`. El Dockerfile separa la imagen de migración (con Prisma CLI) de la imagen de ejecución (solo producción). No copia `.env`, dependencias del host ni clientes generados locales a la construcción.

Desde la raíz, `docker compose --profile audit up -d --build --wait audit-service` prepara base y broker, aplica las migraciones y arranca la API. La URL de ejemplo local pasa a `http://127.0.0.1:3010/health`; el puerto publicado es configurable con `AUDIT_PORT`.

Desde esta carpeta, `npm run verify:infra` comprueba la infraestructura real en el proyecto separado `urbanpulse-audit-verificacion`, con sus propios datos y credenciales de prueba. Verifica reaplicación de migraciones, eventos duplicados, inmutabilidad, salud, caída/recuperación y persistencia. Retira sus contenedores al terminar y conserva los volúmenes. Requiere Docker accesible y los puertos 43190, 54330, 56730 y 15673 disponibles; no escribe en la base principal ni modifica `.env`.
