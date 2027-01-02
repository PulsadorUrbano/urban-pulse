# Servicio de notificaciones

Microservicio de Urban Pulse que avisará de los cambios relevantes en las incidencias ([issue #302](https://github.com/PulsadorUrbano/urban-pulse/issues/302)). Usa NestJS, TypeScript y Prisma, con una base PostgreSQL propia.

## Qué hace

| Qué ocurre | A quién avisa | Canal |
| --- | --- | --- |
| Se crea una incidencia | Personal municipal activo | Correo |
| Se asigna un técnico | Técnico asignado | Correo |
| Se resuelve una incidencia | Ciudadano que la creó | Correo y push en Android |

1. Consume los eventos que publica el backend en RabbitMQ, desde una cola propia.
2. Pide al backend los destinatarios y guarda un aviso pendiente por persona y canal.
3. Cada 5 segundos envía los pendientes y anota el resultado de cada uno.

El consumidor y los dos canales están apagados por defecto. La [guía de despliegue](../docs/deployment.md#activar-los-avisos) explica cómo activarlos.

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
| `NOTIFICATIONS_PUSH_ENABLED` | Activa el push con `true`; `false` por defecto. |
| `NOTIFICATIONS_BACKEND_URL` | Dirección del backend. Obligatoria con algún canal activo; usar `https` si la red no es de confianza. |
| `NOTIFICATIONS_INTERNAL_TOKEN` | El mismo secreto que en el backend. Obligatorio con algún canal activo. |
| `NOTIFICATIONS_CONSUMER_ENABLED` | Activa el consumidor con `true`; `false` por defecto. Requiere algún canal activo. |
| `NOTIFICATIONS_RABBITMQ_URL` | URL de RabbitMQ, con el mismo vhost que el backend. Obligatoria con el consumidor activo. |

El servicio arranca aunque la base no esté disponible. Para iniciar solo la base, desde la raíz: `docker compose --profile notifications up -d notifications-db`. Después, crea o actualiza sus tablas desde esta carpeta con `pnpm migrate:deploy`; se puede repetir sin riesgo.

| Ruta | Respuesta |
| --- | --- |
| `GET /health` | 200 si el proceso responde. |
| `GET /health/ready` | 200 si la base responde; 503 en caso contrario. |

## Eventos repetidos

RabbitMQ puede entregar un evento más de una vez. `processed_events` guarda los ya procesados y `notifications`, un aviso por persona y canal. Ambos se guardan en la misma transacción y la clave única de PostgreSQL impide los duplicados, aunque lleguen dos entregas a la vez. No se guardan correos, tokens push ni títulos. Más detalles en la [especificación](../docs/spec/features/26-12-30-consumidor-idempotente/spec.md).

## Envíos y reintentos

- El título y los datos de contacto se piden al backend justo antes de enviar.
- Un fallo se reintenta a los 1, 5, 30, 120 y 360 minutos. Tras seis intentos, el aviso queda como `failed`.
- Un push aceptado también se repite, solo en ese móvil, si su recibo indica `MessageRateExceeded`. Cuenta como un intento más del aviso.
- Con varias instancias, solo una envía cada aviso: lo reserva durante un minuto y renueva la reserva mientras lo envía.
- Cada canal va por separado: si falla el push, el correo sale igualmente.
- Al reiniciar el servicio se retoman los pendientes. Si se detiene justo entre enviar un aviso y anotarlo, ese aviso puede repetirse.
- Si la persona ya no debe recibirlo, por ejemplo porque se ha asignado a otro técnico, no se reintenta.

`notifications` guarda el estado, los intentos, las fechas y el último error de cada aviso, y el identificador del correo. `push_deliveries` guarda cada push aceptado por Expo, con su número de envío, el resultado del recibo y una huella del móvil en vez de su token.

| Código en `last_error` | Significado |
| --- | --- |
| `SIN_DESTINATARIO` | La persona ya no debe recibir el aviso |
| `SIN_MOVILES` | No queda ningún móvil registrado |
| `MessageRateExceeded` | Demasiados push seguidos a un móvil |
| `BACKEND_...` | El backend no responde o rechaza la petición; `BACKEND_HTTP_401` indica que el token no coincide |
| `EXPO_...` | Expo no responde o rechaza la petición |
| Otros | Código del servidor de correo o de Expo |

## Push

Se envía con el [servicio de Expo](https://docs.expo.dev/push-notifications/sending-notifications/), una petición por móvil, y no necesita credenciales en este servicio. Pasados 15 minutos se consulta el recibo. Si Expo indica que el móvil ya no existe, se elimina del backend.

## Correo

En desarrollo se usa [Mailpit](https://mailpit.axllent.org), que captura los correos sin enviarlos y los muestra en `http://127.0.0.1:8025`. Desde la raíz:

```bash
docker compose --profile notifications up -d --wait mailpit
```

Con un proveedor real, las credenciales van en la URL de tu `.env` local, con los caracteres reservados codificados. Si hay credenciales, el servicio exige una conexión cifrada.

Por ejemplo, con una cuenta de Gmail que tenga la verificación en dos pasos y una [contraseña de aplicación](https://myaccount.google.com/apppasswords), escrita sin espacios:

```dotenv
NOTIFICATIONS_SMTP_URL=smtps://CUENTA%40gmail.com:CONTRASENA@smtp.gmail.com:465
NOTIFICATIONS_EMAIL_FROM="Urban Pulse <CUENTA@gmail.com>"
```

No lo actives con los usuarios de prueba: sus direcciones son inventadas y el servicio les escribiría de verdad.

`pnpm verify:correo` requiere Docker: inicia un Mailpit temporal, envía los tres correos con datos inventados, los comprueba y lo retira.

## Comprobaciones

```bash
pnpm build
pnpm typecheck
pnpm lint
pnpm test
pnpm verify:registro
pnpm verify:consumidor
pnpm verify:flujo
```

`verify:registro` y `verify:consumidor` requieren Docker: inician un PostgreSQL y un RabbitMQ temporales, respectivamente, y los retiran al terminar. No usan los datos ni los contenedores del proyecto.

`verify:flujo` prueba el recorrido completo con el backend real, RabbitMQ, las dos bases y Mailpit, todos temporales. Requiere haber ejecutado antes `pnpm install` en `backend/`. Expo se sustituye por un servidor local, así que no llega ningún push.

El funcionamiento de las colas se explica en la [especificación](../docs/spec/features/26-12-27-cola-notificaciones/spec.md).
