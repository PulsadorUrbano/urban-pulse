# Servicio de notificaciones

Microservicio de Urban Pulse que avisará de los cambios relevantes en las incidencias ([issue #302](https://github.com/PulsadorUrbano/urban-pulse/issues/302)). Usa NestJS, TypeScript y Prisma, con una base PostgreSQL propia.

## Estado

Disponible: arranque, configuración, conexión con la base, rutas de salud, Docker Compose, CI, consumidor de RabbitMQ con cola propia, reintentos y cola de fallidos, y tablas para no procesar dos veces el mismo evento.

El consumidor está apagado por defecto y **no debe activarse hasta #313**: todavía no genera los avisos, así que los eventos nuevos acabarían en la cola de fallidos. Los repetidos se confirman sin hacer nada.

Pendiente: generación de avisos (#313) y envío por push y correo (#314).

## Con Docker Compose

Desde la raíz, con las variables `NOTIFICATIONS_*` de `.env.example` en tu `.env`:

```bash
docker compose --profile notifications up -d --build --wait notification-service
curl http://127.0.0.1:3003/health/ready
```

Inicia la base, aplica las migraciones y arranca el servicio, sin el resto de la aplicación. Más detalles en la [guía de despliegue](../docs/deployment.md#notificaciones-opcional).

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
| `NOTIFICATIONS_EMAIL_ENABLED` | Activa el correo con `true`; `false` por defecto. |
| `NOTIFICATIONS_SMTP_URL` | Servidor de correo, `smtp://` o `smtps://`. Obligatoria con el correo activo. |
| `NOTIFICATIONS_EMAIL_FROM` | Remitente: una dirección o `Nombre <dirección>`. Obligatoria con el correo activo. |
| `NOTIFICATIONS_DATABASE_URL` | Conexión a la base propia. Obligatoria. |
| `NOTIFICATIONS_CONSUMER_ENABLED` | Activa el consumidor con `true`; `false` por defecto. |
| `NOTIFICATIONS_RABBITMQ_URL` | URL de RabbitMQ, con el mismo vhost que el backend. Obligatoria con el consumidor activo. |

El servicio arranca aunque la base no esté disponible. Para iniciar solo la base, desde la raíz: `docker compose --profile notifications up -d notifications-db`. Después, crea o actualiza sus tablas desde esta carpeta con `pnpm migrate:deploy`; se puede repetir sin riesgo.

| Ruta | Respuesta |
| --- | --- |
| `GET /health` | 200 si el proceso responde. |
| `GET /health/ready` | 200 si la base responde; 503 en caso contrario. |

## Eventos repetidos

RabbitMQ puede entregar un evento más de una vez. `processed_events` guarda los ya procesados y `notifications`, un aviso por persona y canal. Ambos se guardan en la misma transacción y la clave única de PostgreSQL impide los duplicados, aunque lleguen dos entregas a la vez. No se guardan correos, tokens push ni títulos. Más detalles en la [especificación](../docs/spec/features/26-12-30-consumidor-idempotente/spec.md).

## Correo

`CorreoService.enviar(tipo, titulo, email)` prepara el texto del aviso, lo envía a una sola persona y devuelve el identificador del envío, o `null` si el canal está apagado. Todavía no lo usa ninguna parte del servicio: falta decidir los destinatarios (#313) y guardar y reintentar los envíos (#314 y #318).

En desarrollo se usa [Mailpit](https://mailpit.axllent.org), que captura los correos sin enviarlos y los muestra en `http://127.0.0.1:8025`. Desde la raíz:

```bash
docker compose --profile notifications up -d --wait mailpit
```

Con un proveedor real, las credenciales van en la URL de tu `.env` local, con los caracteres reservados codificados. Si hay credenciales, el servicio exige una conexión cifrada.

`pnpm verify:correo` requiere Docker: inicia un Mailpit temporal, envía los tres correos con datos inventados, los comprueba y lo retira.

## Comprobaciones

```bash
pnpm build
pnpm typecheck
pnpm lint
pnpm test
pnpm verify:registro
pnpm verify:consumidor
```

`verify:registro` y `verify:consumidor` requieren Docker: inician un PostgreSQL y un RabbitMQ temporales, respectivamente, y los retiran al terminar. No usan los datos ni los contenedores del proyecto.

El funcionamiento de las colas se explica en la [especificación](../docs/spec/features/26-12-27-cola-notificaciones/spec.md).
