# 2026-12-30 — Plan de implementación: envío de correos de notificaciones

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA: Claude Opus 5.6 (`claude-opus-5-6`).
- Especificación: [Alcance y criterios](spec.md).
- Rama: `feature/318-correo-notificaciones`, creada desde `dev` en `0c5ead17`.
- Estado: implementado y verificado en local.

## Mapa de archivos

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| Crear | `notification-service/src/correo/` | Textos, servicio de envío y módulo |
| Crear | `notification-service/test/correo/` | Pruebas unitarias |
| Crear | `notification-service/scripts/verificar-correo.mjs` | Verificación con un Mailpit temporal |
| Modificar | `src/configuracion/entorno.ts`, `src/app.module.ts` y `src/arranque.ts` del servicio | Configuración del canal |
| Modificar | `package.json` y `pnpm-lock.yaml` del servicio | Dependencia y comando de verificación |
| Modificar | `docker-compose.yml` y los dos `.env.example` | Mailpit y variables |
| Modificar | `notification-service/README.md`, `docs/deployment.md` y `docs/notificaciones/canales.md` | Uso y estado |

## Tareas

- [x] Añadir Mailpit al perfil `notifications`. Criterio 7.
- [x] Validar la configuración del canal. Criterio 4.
- [x] Escribir los textos y escapar el título. Criterio 1.
- [x] Crear el servicio de envío. Criterios 2, 3, 5 y 6.
- [x] Verificar con un Mailpit real y documentar.

## Comprobaciones

Ejecutadas en local el 2026-12-30 con Node.js 22.20.0 y Docker.

| Criterio | Comprobación | Resultado |
| --- | --- | --- |
| Todos | Compilación, tipos, lint y pruebas | Correctos; 46 pruebas, 25 nuevas |
| 1, 2, 3, 5 y 6 | `pnpm verify:correo` | Correcto; también con un título con saltos de línea y con el servidor caído |
| 1 | Los tres correos en la web de Mailpit | Se leen bien, con las etiquetas del título como texto |
| 3 | Envío desde el contenedor en un proyecto Compose separado | Tres correos recibidos, con su identificador |
| 4 | Arranque con una URL no válida | Código de salida 1 y mensaje sin credenciales |
| 7 | `docker compose config --services` sin perfil | Los cinco servicios anteriores |

Las credenciales se rechazan si el servidor no ofrece cifrado. El 1 de enero de 2027 se enviaron los tres correos por Gmail, con conexión cifrada, y llegaron bien a una cuenta real.

## Decisiones y pendientes

- `nodemailer` 11.4.1, con versión exacta: es la única dependencia nueva, no arrastra otras e incluye sus tipos. Implementar SMTP a mano no compensa.
- Sin motor de plantillas: bastan funciones para tres textos.
- El título va también en el asunto para distinguir los correos. Puede verse en las notificaciones del móvil.
- El servicio arranca aunque Mailpit no esté disponible.
- El identificador demuestra que el servidor aceptó el mensaje, no que la persona lo recibiera.
- Pendiente en #318: guardar el estado, los intentos y las fechas, y reintentar los fallos temporales.
