# 2026-12-30 — Especificación: generación y envío de avisos

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA que creó la especificación: Claude Opus 5.6 (`claude-opus-5-6`).
- Rama: `feature/302-notificaciones-completas`, creada desde `feature/312-consumidor-idempotente`.
- Última actualización: 2026-12-31.
- Plan: [Plan de implementación](plan.md).
- Referencias: issues [#313](https://github.com/PulsadorUrbano/urban-pulse/issues/313), [#314](https://github.com/PulsadorUrbano/urban-pulse/issues/314), [#315](https://github.com/PulsadorUrbano/urban-pulse/issues/315), [#317](https://github.com/PulsadorUrbano/urban-pulse/issues/317) y [#318](https://github.com/PulsadorUrbano/urban-pulse/issues/318); [comunicación](../../../notificaciones/comunicacion.md) y [canales](../../../notificaciones/canales.md).

## Objetivo y alcance

Completar el servicio: convertir los eventos en avisos, enviarlos por correo y push y comprobar el recorrido completo. Se agrupan las issues restantes en una sola PR por el plazo de entrega.

Fuera de alcance: avisos en la web, push en iOS, preferencias por usuario, agrupar correos y elegir un proveedor SMTP real.

## Generación

| Evento | Condición | Destinatario | Canales |
| --- | --- | --- | --- |
| `incident.created` | Siempre | Personal municipal activo | Correo |
| `incident.assignment_changed` | El técnico cambia y no queda vacío | Técnico asignado | Correo |
| `incident.status_changed` | Pasa a `resolved` | Ciudadano que la creó | Correo y, si tiene algún móvil registrado, push |

El resto de eventos se registra como procesado, sin avisos. Tampoco se crean avisos de un canal apagado. Si el backend no responde, el evento se reintenta y, al agotar los reintentos, pasa a la cola de fallidos.

## Envío

| Situación | Resultado |
| --- | --- |
| El proveedor acepta el aviso | `sent`, con su fecha y su identificador |
| Fallo | Se reintenta a los 1, 5, 30, 120 y 360 minutos; después, `failed` |
| La persona ya no debe recibirlo, por ejemplo porque la incidencia se ha reabierto | `failed`, sin reintentos |
| Falla uno de sus móviles, al enviar o en un recibo con `MessageRateExceeded` | Se reintenta solo ese móvil, con los mismos intentos y esperas |
| El recibo trae otro error | Se anota en ese envío, sin reintentos |
| Hay varias instancias del servicio | Solo una envía cada aviso, dure lo que dure |
| Expo ya no reconoce un móvil | Se elimina del backend |
| El servicio se reinicia | Se retoman los avisos pendientes |

Los recibos de Expo se consultan a los 15 minutos. A las 24 horas Expo los borra y el envío se anota como `RECIBO_CADUCADO`.

## Privacidad

Los logs y la base solo contienen identificadores y códigos de error. De cada móvil se guarda una huella SHA-256, que permite no repetir un envío y saber qué móvil retirar.

## Configuración

| Variable | Uso |
| --- | --- |
| `NOTIFICATIONS_PUSH_ENABLED` | Activa el push; `false` por defecto |
| `NOTIFICATIONS_BACKEND_URL` | Dirección del backend |
| `NOTIFICATIONS_INTERNAL_TOKEN` | Secreto compartido con el backend |

Las dos últimas son obligatorias con algún canal activo. El consumidor no arranca sin ningún canal: daría los eventos por procesados sin avisar a nadie.

## Criterios de aceptación

1. Los tres avisos llegan solo a las personas y por los canales indicados.
2. Los demás eventos se confirman sin generar avisos.
3. Un evento repetido no duplica avisos y auditoría sigue recibiendo los suyos.
4. Un aviso enviado no se repite y uno pendiente se recupera al reiniciar.
5. No se pierden eventos con RabbitMQ caído o notificaciones detenido, una vez creada su cola.
6. Cada canal se activa por separado y sus fallos no afectan al otro.
7. Un móvil que Expo ya no reconoce se elimina del backend.
8. Ni los logs ni la base contienen correos, tokens o títulos.
9. Un recibo con un error temporal repite el push solo en ese móvil y hasta el límite de intentos.
10. Dos instancias no envían a la vez el mismo aviso ni una cambia el resultado de la otra.
