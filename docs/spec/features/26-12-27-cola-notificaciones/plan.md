# 2026-12-27 — Plan de implementación: cola propia de notificaciones

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA: Claude Opus 5.6 (`claude-opus-5-6`).
- Especificación: [Comportamiento y criterios](spec.md).
- Rama: `feature/311-cola-notificaciones`, creada desde `dev` en `c9616184`.
- Estado: código implementado y verificado; Docker Compose pendiente de integrar #307.

## Mapa de archivos

Rutas relativas a `notification-service/`.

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

## Tareas

- [x] Validar la configuración sin mostrar la URL.
- [x] Declarar las colas propias. Criterio 1.
- [x] Consumir, reintentar y apartar eventos. Criterios 2, 3 y 4.
- [x] Reconectar y cerrar de forma ordenada. Criterio 5.
- [x] Añadir pruebas unitarias y verificación real.
- [ ] Añadir RabbitMQ al perfil `notifications` de Compose, tras integrar #307.
- [ ] Actualizar el README del servicio, tras integrar #307.

## Comprobaciones

| Comprobación | Comando | Resultado real |
| --- | --- | --- |
| Unitarias | `pnpm test` | 65 correctas; 21 antes del cambio |
| Compilación, tipos y lint | `pnpm build`, `pnpm typecheck` y `pnpm lint` | Correctos |
| RabbitMQ real | `pnpm verify:consumidor` | Correcta |

La verificación real inicia un RabbitMQ temporal en Docker y acorta la espera de reintento a 300 ms. Comprobó la copia de auditoría, la recuperación al tercer intento, el paso a fallidos tras un intento y cinco reintentos, el evento inválido, la reconexión tras reiniciar RabbitMQ y que los eventos esperan con el servicio parado. No usa el backend: publica eventos de prueba.

## Decisiones

- Hasta #312, procesar un evento falla a propósito. Confirmarlo sin guardarlo lo perdería.
- La espera de reintento la gestiona RabbitMQ, así que un evento fallido no bloquea a los demás.
- Se valida solo lo que utilizan los avisos, sin duplicar la validación estricta de auditoría.
