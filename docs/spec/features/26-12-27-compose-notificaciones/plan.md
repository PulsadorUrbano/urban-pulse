# 2026-12-27 — Plan de implementación: notificaciones en Docker Compose y CI

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA: Claude Opus 5.6 (`claude-opus-5-6`).
- Especificación: [Alcance y criterios](spec.md).
- Rama: `feature/307-compose-notificaciones`, creada desde `dev` en `c9616184`.
- Estado: implementado y verificado en local.

## Mapa de archivos

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| Crear | `notification-service/Dockerfile` y `.dockerignore` | Imagen del servicio |
| Modificar | `docker-compose.yml` | Servicios, volumen y perfil |
| Modificar | `.env.example` | Variables de ejemplo |
| Crear | `.github/workflows/notification-service-build.yml` | Comprobaciones en GitHub |
| Modificar | `README.md`, `docs/deployment.md`, `docs/development.md` y `notification-service/README.md` | Uso |

## Tareas

- [x] Crear la imagen en dos etapas, siguiendo la de `audit-service`. Criterio 4.
- [x] Añadir la base y el servicio a Compose. Criterios 1, 2 y 3.
- [x] Crear el workflow, con dos trabajos en paralelo. Criterio 6.
- [x] Documentar el arranque.

## Comprobaciones

Ejecutadas en local con Docker 29.10.1, en un proyecto Compose separado y con los valores de `.env.example`.

| Criterio | Comprobación | Resultado |
| --- | --- | --- |
| 1 | `up --build --wait` | Los dos contenedores, saludables |
| 2 | `docker compose config --services` sin perfil | Los cinco servicios anteriores |
| 3 | Detener e iniciar la base | 200/503 y después 200, sin reiniciar el servicio |
| 4 | Usuario y archivos del contenedor | Usuario `node`, sin `.env` |
| 5 | Arranque sin URL | Código de salida 1 y mensaje sin credenciales |
| 6 | Compilación, tipos, lint y pruebas | Correctos; 21 pruebas |

El workflow se ejecuta por primera vez en la PR; su resultado se consulta allí.

## Decisiones y pendientes

- RabbitMQ sigue solo en el perfil `audit`: se compartirá cuando el servicio lo utilice (#311).
- No hay contenedor de migraciones porque aún no existen modelos (#312).
