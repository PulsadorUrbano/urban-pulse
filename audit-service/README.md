# Servicio de auditoría

Microservicio de UrbanPulse con NestJS, TypeScript, Prisma y PostgreSQL propio. Consume eventos de RabbitMQ, conserva un historial inmutable e idempotente y ofrece consultas internas autenticadas y métricas privadas. El backend controla el acceso público con JWT y permisos actuales de admin/auditor.

## Inicio local

Requiere Node.js 22 o superior, pnpm 10.34.8 y una base PostgreSQL propia accesible. Desde `audit-service/`:

```bash
pnpm install --frozen-lockfile
cp .env.example .env
# Completar AUDIT_DATABASE_URL antes de aplicar migraciones.
pnpm run migrate:deploy
pnpm run start:dev
```

En PowerShell, usar `Copy-Item .env.example .env`. Conservar cualquier `.env` existente. El consumidor, las consultas y las métricas se activan de forma independiente mediante las variables de [.env.example](.env.example). No reutilizar la base ni los secretos del backend.

Desde la raíz, el perfil Compose prepara base, broker y migraciones:

```bash
docker compose --profile audit up -d --build --wait audit-service
```

El perfil no activa por sí solo el publicador, el consumidor ni las consultas. Consultar la [guía de operación](../docs/auditoria/operacion.md#activación-por-etapas).

## Comandos

| Comando | Uso |
| --- | --- |
| `pnpm run build` | Generar Prisma y compilar producción |
| `pnpm run start:dev` | Desarrollo con recarga |
| `pnpm run start:prod` | Ejecutar la compilación existente |
| `pnpm run typecheck` | Comprobar tipos de código y pruebas |
| `pnpm run lint` | Analizar código y pruebas |
| `pnpm test` | Pruebas unitarias sin Docker |
| `pnpm run verify:infra` | Verificar infraestructura aislada con Docker |
| `pnpm run verify:consumer` | Compilar y verificar consumo y recuperación con Docker |
| `pnpm run audit:replay -- --failure-id HUELLA` | Inspeccionar un fallido; ver confirmación y límites en operación |

Tras una instalación limpia, generar el cliente con `pnpm run prisma:generate` antes de tipos o pruebas; `build` ya lo genera.

## Salud y contratos

- `GET /health`: proceso HTTP disponible; no acredita dependencias ni cobertura.
- `GET /health/ready`: conexión y tabla migrada disponibles; responde 503 si la base no está preparada.
- `GET /internal/audit/events`, `/internal/audit/events/:eventId` y `/internal/audit/statistics`: consultas con Bearer interno.
- `GET /internal/metrics`: métricas con token independiente, si están activadas.

Puerto interno por defecto: 3001; publicado por Compose: 3010, configurable con `AUDIT_PORT`. Los tipos de eventos v1 están en [src/contracts/audit-event.ts](src/contracts/audit-event.ts); el [contrato documental](../docs/auditoria/contratos.md) define eventos, transporte, consultas y errores.

## Documentación

- [ADR 0011: arquitectura aceptada de auditoría](../docs/adr/0011-microservicio-auditoria.md).
- [Desarrollo y verificaciones locales](docs/development.md).
- [Operación, recuperación y copias](../docs/auditoria/operacion.md).
- [Observabilidad](../docs/auditoria/observabilidad.md).
- [Pruebas integradas](../docs/auditoria/pruebas-integradas.md) y [carga local](../docs/auditoria/carga.md).
- [Despliegue](../docs/deployment.md#auditoría-opcional).
