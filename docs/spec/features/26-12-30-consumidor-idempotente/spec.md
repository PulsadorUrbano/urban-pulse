# 2026-12-30 — Especificación: consumidor idempotente de notificaciones

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA que creó la especificación: Claude Opus 5.6 (`claude-opus-5-6`).
- Rama: `feature/312-consumidor-idempotente`, creada desde `dev`.
- Última actualización: 2026-12-30.
- Plan: [Plan de implementación](plan.md).
- Referencias: [issue #312](https://github.com/PulsadorUrbano/urban-pulse/issues/312), [comunicación de notificaciones](../../../notificaciones/comunicacion.md) y [canales de envío](../../../notificaciones/canales.md).

## Objetivo y alcance

RabbitMQ puede entregar un evento más de una vez. Notificaciones recuerda los que ya ha procesado para no generar avisos duplicados.

Fuera de alcance: decidir a quién se avisa (#313) y enviar los avisos, con sus intentos y reintentos (#314).

## Tablas

`processed_events`: un registro por evento procesado, genere avisos o no.

| Campo | Uso |
| --- | --- |
| `event_id` | Identificador del evento. Clave primaria: no admite repetidos |
| `processed_at` | Fecha en que se registró |

`notifications`: un envío por persona y canal.

| Campo | Uso |
| --- | --- |
| `id` | Identificador del aviso |
| `event_id` | Evento que lo originó |
| `incident_id` | Incidencia |
| `type` | `created`, `assigned` o `resolved` |
| `user_id` | Persona destinataria |
| `channel` | `email` o `push` |
| `status` | `pending` al crearlo; después, `sent` o `failed` |
| `created_at` | Fecha de creación |

`event_id`, `user_id` y `channel` no se pueden repetir juntos.

## Comportamiento

| Situación | Resultado |
| --- | --- |
| Evento nuevo | Se guardan el evento y sus avisos en la misma transacción |
| Evento repetido | No se guarda nada y se confirma a RabbitMQ |
| Dos entregas simultáneas | La segunda espera a la primera y se trata como repetida |
| Fallo a mitad | No se guarda nada y el evento se puede reintentar |

## Privacidad

No se guardan el correo, los tokens push ni el título. Se piden al backend al enviar, así que no se duplican datos personales y siempre están actualizados.

## Activación

El consumidor debe seguir apagado hasta #313. Sin las reglas de los avisos, un evento nuevo falla a propósito y acaba en la cola de fallidos, en lugar de quedar como procesado sin avisar a nadie.

## Criterios de aceptación

1. La migración crea las tablas y se puede ejecutar más de una vez.
2. El evento y sus avisos se guardan juntos o no se guarda nada.
3. Un evento repetido se confirma sin crear avisos.
4. De dos entregas simultáneas solo se guarda una.
5. En Docker Compose, el servicio arranca solo si la migración termina bien.
