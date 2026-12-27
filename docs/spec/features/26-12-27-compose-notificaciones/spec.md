# 2026-12-27 — Especificación: notificaciones en Docker Compose y CI

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA que creó la especificación: Claude Opus 5.6 (`claude-opus-5-6`).
- Rama: `feature/307-compose-notificaciones`, creada desde `dev`.
- Última actualización: 2026-12-27.
- Plan: [Plan de implementación](plan.md).
- Referencias: [issue #307](https://github.com/PulsadorUrbano/urban-pulse/issues/307), dentro de [#302](https://github.com/PulsadorUrbano/urban-pulse/issues/302), y [ADR 0012](../../../adr/0012-stack-microservicio-notificaciones.md).

## Objetivo y alcance

Arrancar el microservicio de notificaciones y su base con un comando, y comprobarlo en GitHub en cada PR que lo modifique.

- Los servicios `notifications-db` y `notification-service` van en el perfil `notifications`. El arranque habitual no cambia.
- La base es independiente: PostgreSQL 16, con sus credenciales y su volumen.
- Fuera de alcance: RabbitMQ (#311), migraciones (#312), Mailpit (#318) y despliegue en la nube.

## Configuración

| Variable | Uso | Valor de ejemplo |
| --- | --- | --- |
| `NOTIFICATIONS_DB_NAME`, `_USER`, `_PASSWORD` | Creación de la base | `urbanpulse_notifications`, `notifications` y una contraseña de ejemplo |
| `NOTIFICATIONS_DB_PORT` | Puerto local de la base | 5435 |
| `NOTIFICATIONS_DATABASE_URL` | Conexión del servicio | Host `notifications-db` |
| `NOTIFICATIONS_PORT` | Puerto local del servicio | 3003 |

Los puertos solo se publican en `127.0.0.1`.

## Criterios de aceptación

1. Un único comando construye y arranca el servicio y su base, y espera a que estén listos.
2. Sin el perfil, Compose arranca los mismos servicios que antes.
3. Si la base se detiene, `/health` responde 200 y `/health/ready`, 503; al volver la base, el servicio se recupera sin reiniciarlo.
4. El contenedor no se ejecuta como `root` y la imagen no incluye archivos `.env`.
5. Sin una URL válida, el servicio no arranca.
6. El workflow compila, comprueba tipos, analiza, prueba y arranca el servicio.
