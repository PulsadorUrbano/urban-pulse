# 2026-12-28 — Plan de implementación: tokens push para el servicio de notificaciones

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA: Claude Opus 5.6 (`claude-opus-5-6`).
- Especificación: [Contrato y criterios](spec.md).
- Rama: `feature/327-tokens-push-notificaciones`, creada desde `dev` en `0c5ead17`.
- Estado: implementado y verificado.

## Tareas

- [x] Añadir `pushTokens` a la consulta de destinatarios. Criterios 1, 2 y 3.
- [x] Crear `DELETE /internal/push-tokens`, reutilizando el pipe y el servicio de `dispositivos`. Criterios 4 y 5.
- [x] Comprobar logs y telemetría. Criterio 6.
- [x] Añadir pruebas unitarias.
- [x] Actualizar las fichas de los endpoints.

## Comprobaciones

| Comprobación | Resultado real |
| --- | --- |
| `pnpm test` | 768 pruebas correctas en 57 archivos |
| `pnpm run build` | Correcta |
| `pnpm run lint` | Sin errores; dos avisos previos en archivos ajenos |
| `git diff --check` | Correcto |

Además, se arrancó el backend compilado con un PostgreSQL temporal, separado del proyecto, y datos inventados. La consulta devolvió los dos móviles del ciudadano solo con `resolved`, el borrado eliminó el indicado sin tocar el otro y pudo repetirse. Los tokens no aparecieron en los logs.

## Decisiones y pendientes

- No se consultó Context7 porque no estaba disponible en la sesión; se siguieron los patrones existentes en el backend.
- Ningún servicio usa todavía estas rutas: el envío se programa en #317.
