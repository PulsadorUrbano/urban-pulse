# 2026-12-27 — Plan de implementación: cola propia de notificaciones

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA: Claude Opus 5.6 (`claude-opus-5-6`).
- Especificación: [Comportamiento y criterios](spec.md).
- Rama: `feature/311-cola-notificaciones`, creada desde `dev` en `c9616184`.
- Estado: implementado y verificado en local.

## Mapa de archivos

Rutas relativas a `notification-service/`, salvo las indicadas como de la raíz y `docs/`.

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| Modificar | `src/configuracion/entorno.ts`, `src/arranque.ts` y `src/app.module.ts` | Configuración del consumidor |
| Crear | `src/consumo/topologia.ts` | Colas y enlaces |
| Crear | `src/consumo/evento.ts` | Lectura y validación del evento |
| Crear | `src/consumo/consumidor.service.ts` | Conexión, confirmación, reintentos y fallidos |
| Crear | `src/consumo/procesador-eventos.service.ts` | Punto de entrada para #312 |
| Crear | `src/consumo/consumo.module.ts` | Registrar los componentes |
| Crear | `test/consumo/` | Pruebas unitarias |
| Crear | `scripts/verificar-consumidor.mjs` | Verificación con RabbitMQ real |
| Modificar | `.env.example` y `package.json` | Variables y comando |
| Modificar | `docker-compose.yml` y `.env.example` de la raíz | RabbitMQ en el perfil y variables |
| Modificar | `README.md` del servicio y `docs/deployment.md` | Uso |

## Tareas

- [x] Validar la configuración sin mostrar la URL.
- [x] Declarar las colas propias. Criterio 1.
- [x] Consumir, reintentar y apartar eventos. Criterios 2, 3 y 5.
- [x] Reconectar y cerrar de forma ordenada. Criterio 6.
- [x] Añadir pruebas unitarias y verificación real.
- [x] Añadir RabbitMQ al perfil `notifications` de Compose, tras integrar #307.
- [x] Garantizar la vuelta de reintentos a eventos, tras la revisión de la PR. Criterio 4.
- [x] Actualizar el README del servicio y la guía de despliegue.

## Comprobaciones

| Comprobación | Comando | Resultado real |
| --- | --- | --- |
| Unitarias | `pnpm test` | 65 correctas; 21 antes del cambio |
| Compilación, tipos y lint | `pnpm build`, `pnpm typecheck` y `pnpm lint` | Correctos |
| RabbitMQ real | `pnpm verify:consumidor` | Correcta |
| Compose sin perfil | `docker compose config --services` | Los cinco servicios anteriores |
| Compose, consumidor apagado | `up --wait notification-service` | Saludable, sin iniciar RabbitMQ |
| Compose, consumidor encendido | `up --wait notification-service rabbitmq` | Saludable y conectado a su cola |

La verificación real inicia un RabbitMQ temporal en Docker y acorta la espera de reintento a 300 ms. Comprobó la copia de auditoría, la recuperación al tercer intento, el paso a fallidos tras un intento y cinco reintentos, el evento inválido, la reconexión tras reiniciar RabbitMQ y que los eventos esperan con el servicio parado. También elimina la cola de eventos mientras un reintento espera y comprueba que, al restaurarla, vuelve con el mismo cuerpo e identificador; para no esperar 3 minutos, acorta a 2 segundos la repetición del traslado. Con la cola de reintentos anterior, esa prueba falla porque el evento se pierde. No usa el backend: publica eventos de prueba.

Compose se probó en un proyecto separado con los valores de `.env.example`: un evento válido pasó a reintentos y uno inválido a fallidos; al detener RabbitMQ el servicio siguió saludable y, al volver, se reconectó y las colas conservaron los mensajes. Los logs no mostraron contraseñas.

## Decisiones

- Hasta #312, procesar un evento falla a propósito. Confirmarlo sin guardarlo lo perdería.
- La espera de reintento la gestiona RabbitMQ, así que un evento fallido no bloquea a los demás.
- La vuelta de reintentos a eventos la garantiza RabbitMQ con una cola quorum y entrega al menos una vez. Un traslado propio necesitaría otro consumidor y otro temporizador.
- Al parar, se cierra el canal antes que la conexión. Si no, RabbitMQ no aplicaba la última confirmación y volvía a entregar un evento ya procesado.
- `notification-service` no depende de RabbitMQ en Compose: el consumidor está apagado por defecto y se reconecta solo.
- Se valida solo lo que utilizan los avisos, sin duplicar la validación estricta de auditoría.
