# Servicio de auditoría

Base NestJS y TypeScript del microservicio independiente de UrbanPulse. Entrega de #248: arranque, validación de configuración y salud del proceso. Todavía no almacena ni consume eventos, ni expone consultas de auditoría.

Referencias: [contratos](../docs/auditoria/contratos.md), [spec](../docs/spec/features/08-12-26-infraestructura-auditoria/spec.md) y [plan](../docs/spec/features/08-12-26-infraestructura-auditoria/plan.md).

## Desarrollo local

Requiere Node.js 22 o superior y pnpm 10.34.8. Ejecutar desde `audit-service/`:

```bash
pnpm install --frozen-lockfile
cp .env.example .env
pnpm run start:dev
```

En PowerShell, usar `Copy-Item .env.example .env` para crear la configuración local. No sobrescribir un `.env` existente. El archivo se carga desde el directorio de trabajo y las variables ya definidas en el proceso tienen prioridad.

Si `pnpm` no está instalado globalmente, sustituirlo por `npx --yes pnpm@10.34.8`; por ejemplo, `npx --yes pnpm@10.34.8 install --frozen-lockfile` y `npx --yes pnpm@10.34.8 run start:dev`. No mezclar instalaciones con npm ni crear un segundo lockfile.

| Variable | Predeterminado | Validación |
| --- | --- | --- |
| `PORT` | `3001` | Dígitos decimales, entero entre 1 y 65535; vacío no válido |
| `NODE_ENV` | `development` | `development`, `test` o `production`; vacío no válido |

La configuración se valida antes de crear la aplicación. Los errores propios indican la variable y la regla sin imprimir el valor recibido. Las variables de PostgreSQL y RabbitMQ se incorporarán al conectar esas dependencias en sus subissues; no se requieren para ejecutar esta base.

El proceso escucha en `0.0.0.0` para admitir su posterior ejecución en contenedor. No habilita CORS ni sirve una interfaz web. Para terminar el desarrollo local, usar `Ctrl+C`.

## Salud

`GET http://localhost:3001/health`, sin cuerpo ni autenticación, devuelve `200`:

```json
{ "status": "ok" }
```

Solo confirma que el proceso responde. No consulta PostgreSQL, RabbitMQ ni comprueba cobertura del historial. `GET /health/ready` se incorporará en #249; no existe todavía. Las rutas `/audit/events` y `/audit/statistics` siguen siendo contratos futuros.

## Comandos

| Comando | Uso |
| --- | --- |
| `pnpm run start:dev` | Desarrollo con recarga |
| `pnpm run start` | Compilar e iniciar con Nest CLI |
| `pnpm run build` | Compilar producción en `dist/`, sin pruebas |
| `pnpm run start:prod` | Ejecutar `dist/main.js` previamente compilado |
| `pnpm run typecheck` | Comprobar tipos de código, pruebas y configuración |
| `pnpm run lint` | Analizar código y pruebas con Oxlint |
| `pnpm test` | Pruebas unitarias sin servicios externos |

Las pruebas viven en `test/`, separadas por funcionalidad. Verifican configuración, respuesta de salud y arranque con un doble de aplicación; no abren puertos ni requieren Docker. El cliente Prisma, su modelo y las migraciones corresponden a #249. Dockerfile y Compose corresponden a #250.
