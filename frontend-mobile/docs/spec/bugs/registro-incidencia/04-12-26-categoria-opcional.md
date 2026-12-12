# 2026-12-04 — Bug: la categoría era obligatoria al crear una incidencia

- Feature afectada: registro de incidencia.
- Rama: `fix/mapa-superpuestas-y-categoria`.
- Última actualización: 2026-12-04.
- Estado: Corregido y verificado.
- Origen: petición de la usuaria.

## Síntoma observado

No se podía enviar una incidencia sin elegir categoría: aparecía «Elige una categoría del catálogo.» y el envío se bloqueaba.

## Diagnóstico

- `src/utils/incident-validator.ts` (`categorySchema`) rechazaba `null`, y `src/hooks/use-incident-location-submit.ts` volvía a bloquear el envío con `CATEGORY_REQUIRED_MESSAGE`.
- El backend ya admite incidencias sin categoría: `create-incident.pipe.ts` solo valida `categoryId` si viene y el servicio guarda `null`.
- Alcance: formulario de nueva incidencia. El mapa, el listado y el detalle ya muestran «Sin categoría».

## Corrección aplicada

- La categoría pasa a ser opcional: `null` es válido; un id vacío sigue siendo un error.
- `CreateIncidentInput.categoryId` es `string | null`. Al backend no se envía `categoryId` si no hay categoría; el mock guarda `categoryId: null`.
- Se eliminan la comprobación y la constante `CATEGORY_REQUIRED_MESSAGE` del hook, y se actualiza el texto de ayuda del formulario.

## Archivos tocados

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| modificar | `src/utils/incident-validator.ts` | Categoría opcional |
| modificar | `src/hooks/use-incident-location-submit.ts` | Sin bloqueo por falta de categoría |
| modificar | `src/types/incident.ts` | `categoryId` nullable en la entrada y opcional en el payload del backend |
| modificar | `src/services/incident.service.ts` | Omitir `categoryId` nulo en `POST /incidents` |
| modificar | `src/app/incidents/new.tsx` | Texto de ayuda y comentario |
| modificar | `src/__tests__/utils/incident-validator.test.ts`, `src/__tests__/hooks/use-incident-location-submit.test.ts`, `src/__tests__/services/incident.service.test.ts`, `src/__tests__/app/incidents/new-incident-screen.test.tsx` | Casos sin categoría |

## Verificación

- [x] Reproducir el fallo antes del cambio: el test de pantalla mostraba «Elige una categoría del catálogo.» sin enviar.
- [x] Aplicar la corrección.
- [x] Confirmar que el síntoma ya no ocurre: el envío sin categoría llama a `createIncident` con `categoryId: null`.
- [x] `pnpm expo lint` y `pnpm tsc --noEmit` sin errores.
- [x] `pnpm test --ci`: 83 suites, 1178 tests en verde.
- [x] Prueba manual en iPhone contra el backend real: la usuaria confirma que se registra sin categoría.

## Confirmación

- Estado final: Corregido y verificado.
- Fecha de revisión: 2026-12-04.
- Evidencia de que no reaparece: tests de validador, hook, servicio y pantalla.
- Limitaciones y pendientes: ninguna.
