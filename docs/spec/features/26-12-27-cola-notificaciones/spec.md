# 2026-12-27 — Especificación: cola propia de notificaciones

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA que creó la especificación: Claude Opus 5.6 (`claude-opus-5-6`).
- Rama: `feature/311-cola-notificaciones`, creada desde `dev`.
- Última actualización: 2026-12-30.
- Plan: [Plan de implementación](plan.md).
- Referencias: [issue #311](https://github.com/PulsadorUrbano/urban-pulse/issues/311), [comunicación de notificaciones](../../../notificaciones/comunicacion.md) y [contratos de los eventos](../../../auditoria/contratos.md).

## Objetivo y alcance

Notificaciones recibe su propia copia de cada evento del backend, sin quitársela a auditoría y sin perderla si algo falla.

- El consumidor está apagado por defecto y **no debe activarse hasta #312**, que guardará los eventos. Si se activa antes, los eventos no se pierden: acaban en la cola de fallidos.
- Fuera de alcance: guardar eventos y detectar duplicados (#312), generar avisos (#313) y cambiar el publicador o los eventos del backend.

## Colas

| Cola | Uso |
| --- | --- |
| `urbanpulse.notifications.events` | Eventos recibidos, enlazada a `urbanpulse.audit` con la clave `incident.event` |
| `urbanpulse.notifications.retry` | Espera de 1 minuto antes de volver a la cola de eventos |
| `urbanpulse.notifications.failed` | Eventos que no se han podido procesar |

Las tres son duraderas. La de reintentos es de tipo quorum con `x-dead-letter-strategy: at-least-once` y `x-overflow: reject-publish`; sin las tres opciones, RabbitMQ devolvería los mensajes a la cola de eventos sin comprobar que han llegado. Las de reintentos y fallidos no se enlazan al exchange, para que auditoría no reciba esos mensajes.

## Comportamiento

| Situación | Resultado |
| --- | --- |
| Evento procesado | Se confirma después de procesarlo |
| Fallo temporal | Hasta 5 reintentos, uno por minuto; después, a fallidos con `REINTENTOS_AGOTADOS` |
| Evento inválido | A fallidos con `EVENTO_INVALIDO`, sin reintentos |
| RabbitMQ no disponible | El servicio sigue activo y se reconecta con esperas de 1 a 60 segundos |
| Cola de eventos no disponible al vencer la espera | El evento sigue en reintentos; RabbitMQ repite el traslado cada 3 minutos hasta que se guarda |
| Parada del servicio | Espera hasta 5 segundos al evento en curso; si no termina, RabbitMQ lo entregará de nuevo |

- Al apartar un mensaje, el original se confirma solo cuando RabbitMQ ha guardado la copia. Un corte en ese momento puede duplicarlo, nunca perderlo; los duplicados se resuelven en #312.
- Al volver de reintentos a eventos ocurre lo mismo: RabbitMQ conserva el mensaje hasta que la cola de eventos confirma que lo ha guardado.
- El código del fallo va en la cabecera `x-notifications-codigo`. El cuerpo no cambia.
- Un mensaje devuelto de fallidos a la cola de eventos empieza de nuevo sus reintentos.

## Validación

Se comprueban `schemaVersion`, `eventId`, `incidentId`, `action` y los cambios que usan los avisos: `status` y `technicianId`. El resto lo valida auditoría, que conserva el historial.

## Configuración

| Variable | Uso |
| --- | --- |
| `NOTIFICATIONS_CONSUMER_ENABLED` | `true` o `false`; `false` por defecto |
| `NOTIFICATIONS_RABBITMQ_URL` | URL AMQP con el vhost del backend; obligatoria si el consumidor está activo |

## Criterios de aceptación

1. Auditoría y notificaciones reciben cada una su copia del evento.
2. Un mensaje se confirma solo después de procesarlo o guardarlo en otra cola.
3. Los fallos temporales tienen un número limitado de reintentos.
4. Un evento en espera de reintento se conserva aunque la cola de eventos no esté disponible.
5. Los eventos inválidos o agotados se conservan en fallidos.
6. El servicio arranca sin RabbitMQ y se reconecta solo.
7. Los logs no muestran credenciales ni el contenido de los eventos.
