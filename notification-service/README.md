# Servicio de notificaciones

Microservicio de Urban Pulse que avisará de los cambios relevantes en las incidencias ([issue #302](https://github.com/PulsadorUrbano/urban-pulse/issues/302)). Usa NestJS, TypeScript y Prisma, con una base PostgreSQL propia.

## Estado

Disponible: arranque, configuración, conexión con la base y rutas de salud.

Pendiente: Docker Compose y CI (#307), consumo de RabbitMQ (#311), tablas y consumidor idempotente (#312), generación de avisos (#313) y envío por push y correo (#314).

## Puesta en marcha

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

El servicio arranca aunque la base no esté disponible. Mientras #307 no la añada a Compose, `/health/ready` devolverá 503 si no se proporciona una.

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
