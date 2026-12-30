# 2026-12-28 — Especificación: tokens push para el servicio de notificaciones

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA que creó la especificación: Claude Opus 5.6 (`claude-opus-5-6`).
- Rama: `feature/327-tokens-push-notificaciones`, creada desde `dev`.
- Estado: aprobada por la responsable; los resultados se registran en el plan.
- Plan: [Plan de implementación](plan.md).
- Referencias: [issue #327](https://github.com/PulsadorUrbano/urban-pulse/issues/327), dentro de [#317](https://github.com/PulsadorUrbano/urban-pulse/issues/317).

## Objetivo

El backend ya guarda los móviles de cada ciudadano, pero `notification-service` no puede consultarlos ni pedir que se eliminen los que dejan de ser válidos.

- Decisiones confirmadas:
  - Los tokens se devuelven solo en el aviso de incidencia resuelta, el único que se envía por push.
  - `pushTokens` está siempre presente, aunque sea una lista vacía.
  - Los tokens inválidos se eliminan de uno en uno y sin indicar el propietario.
- Fuera de alcance: enviar los avisos y consultar los recibos de Expo (#317).

## Contrato HTTP

| Método y ruta | Cambio | Respuesta correcta |
| --- | --- | --- |
| `GET /internal/incidents/:id/recipients` | Cada destinatario incluye `pushTokens` | 200 |
| `DELETE /internal/push-tokens` | Ruta nueva, con `{ "token": "ExponentPushToken[...]" }` | 204, sin cuerpo |

Ambas exigen `Authorization: Bearer <NOTIFICATIONS_INTERNAL_TOKEN>`. El campo nuevo no afecta a ningún cliente, porque la consulta todavía no tiene consumidores.

## Modelos y objetos Prisma

Se reutiliza `DispositivoPush` sin modificarlo. No hay migraciones.

## Criterios de aceptación

1. `resolved` devuelve todos los móviles del ciudadano, o una lista vacía si no tiene.
2. `created` y `assigned` devuelven `pushTokens` vacío.
3. No se devuelven los móviles de una cuenta inactiva.
4. Un token inválido se elimina sea de quien sea, sin tocar los demás, y se puede repetir la petición.
5. Sin el token interno se responde 401, y con un cuerpo inválido, 400. En ambos casos no se borra nada.
6. Los tokens no se escriben en los logs, la URL ni la telemetría automática.

## Documentación de endpoints

- [GET /internal/incidents/:id/recipients](../../endpoint/get-internal-incidents-id-recipients/README.md).
- [DELETE /internal/push-tokens](../../endpoint/delete-internal-push-tokens/README.md).

## Estrategia de verificación

Pruebas unitarias con Prisma sustituido por dobles, conforme a `backend/AGENTS.md`. La comprobación con PostgreSQL real corresponde a la verificación del flujo completo (#315).
