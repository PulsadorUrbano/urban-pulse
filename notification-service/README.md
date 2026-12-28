# Servicio de notificaciones

Microservicio de Urban Pulse que avisará de los cambios relevantes en las incidencias ([issue #302](https://github.com/PulsadorUrbano/urban-pulse/issues/302)). Usa NestJS, TypeScript y Prisma, con una base PostgreSQL propia.

## Estado

Disponible: arranque, configuración, conexión con la base, rutas de salud, Docker Compose y CI.

Pendiente: consumo de RabbitMQ (#311), tablas y consumidor idempotente (#312), generación de avisos (#313) y envío por push y correo (#314).

## Con Docker Compose

Desde la raíz, con las variables `NOTIFICATIONS_*` de `.env.example` en tu `.env`:

```bash
docker compose --profile notifications up -d --build --wait notification-service
curl http://127.0.0.1:3003/health/ready
```

Inicia el servicio y su base, sin el resto de la aplicación. Más detalles en la [guía de despliegue](../docs/deployment.md#notificaciones-opcional).

## Sin Docker

Requiere Node.js 22 o superior y pnpm 10.34.8. Desde esta carpeta:

```bash
pnpm install
cp .env.example .env
pnpm start:dev
```

| Variable | Uso |
| --- | --- |
| `PORT` | Puerto HTTP; 3003 por defecto. |
| `NOTIFICATIONS_DATABASE_URL` | Conexión a la base propia. Obligatoria. |

El servicio arranca aunque la base no esté disponible. Para iniciar solo la base, desde la raíz: `docker compose --profile notifications up -d notifications-db`.

| Ruta | Respuesta |
| --- | --- |
| `GET /health` | 200 si el proceso responde. |
| `GET /health/ready` | 200 si la base responde; 503 en caso contrario. |

## Comprobaciones

```bash
pnpm build
pnpm typecheck
pnpm lint
pnpm test
```
