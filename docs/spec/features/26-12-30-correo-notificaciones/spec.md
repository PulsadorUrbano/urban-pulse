# 2026-12-30 — Especificación: envío de correos de notificaciones

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA que creó la especificación: Claude Opus 5.6 (`claude-opus-5-6`).
- Rama: `feature/318-correo-notificaciones`, creada desde `dev`.
- Última actualización: 2026-12-30.
- Plan: [Plan de implementación](plan.md).
- Referencias: primera parte de la [issue #318](https://github.com/PulsadorUrbano/urban-pulse/issues/318), dentro de [#302](https://github.com/PulsadorUrbano/urban-pulse/issues/302), y [canales de envío](../../../notificaciones/canales.md).

## Objetivo y alcance

Preparar los tres correos de la primera versión y enviarlos por SMTP, con un buzón de desarrollo que los captura.

- Fuera de alcance: decidir a quién se avisa (#313), guardar el estado, los intentos y los reintentos (#314 y resto de #318), push (#317), la conexión con RabbitMQ y con la base, y elegir un proveedor SMTP real.
- La issue #318 sigue abierta después de esta parte.

## Textos

| Aviso | Destinatario | Asunto | Mensaje |
| --- | --- | --- | --- |
| `creada` | Personal municipal | Nueva incidencia: «título» | Se ha registrado una nueva incidencia: «título». |
| `asignada` | Técnico asignado | Incidencia asignada: «título» | Se te ha asignado la incidencia «título». |
| `resuelta` | Ciudadano que la creó | Incidencia resuelta: «título» | La incidencia «título» que comunicaste se ha resuelto. |

Cada correo lleva una versión en HTML y otra en texto plano. No incluyen el nombre de quien creó la incidencia.

## Configuración

| Variable | Uso | Valor de ejemplo |
| --- | --- | --- |
| `NOTIFICATIONS_EMAIL_ENABLED` | Activa el canal | `false` |
| `NOTIFICATIONS_SMTP_URL` | Servidor de correo | `smtp://mailpit:1025` |
| `NOTIFICATIONS_EMAIL_FROM` | Remitente | `Urban Pulse <avisos@urbanpulse.example>` |
| `NOTIFICATIONS_MAILPIT_PORT`, `NOTIFICATIONS_MAILPIT_SMTP_PORT` | Puertos locales de Mailpit | 8025 y 1025 |

## Criterios de aceptación

1. Los tres correos llegan con su asunto, su texto y el título escapado en el HTML.
2. Cada correo tiene un único destinatario y no muestra otras direcciones. Con más de una dirección, falla sin enviar nada.
3. El envío devuelve el identificador del mensaje. Con el canal apagado, devuelve `null` sin contactar con el servidor.
4. El servicio no arranca si el canal está activo y falta el servidor o el remitente, y el error no muestra credenciales.
5. Si hay credenciales, no se envían sin cifrar.
6. Un fallo de envío no revela la dirección ni la respuesta del servidor.
7. Mailpit pertenece al perfil `notifications`; sin el perfil, Compose muestra los mismos servicios que antes.
