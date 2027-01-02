# 2027-01-02 — Plan de implementación: unir y separar incidencias duplicadas en la web

- Objetivo: cumplir la [especificación](./spec.md) de #343.
- Arquitectura: componentes, hooks y servicio, sobre la navegación por URL existente.
- Herramientas: React 19, TypeScript, Tailwind y Vitest, ya instalados.
- Rama: `feature/337-unificacion-reportes-frontend-web`.
- Estado: implementado y verificado.

## Restricciones generales

- Sin dependencias nuevas ni `any`.
- Los cambios web quedan en `frontend-web/`. El contexto en la lista de hijas es un cambio aparte en la rama del backend (#340).

## Focos de revisión

| Riesgo | Comprobación |
| --- | --- |
| Doble envío o versiones antiguas | `use-incident-merge.test.ts` |
| Respuestas tardías o filas repetidas | `use-cursor-pages.test.ts` |
| Mensajes de 409 y 503 | `incident-group.service.test.ts` |
| Acceso por rol o enlace directo | `app-navigation.test.tsx` e `incident-group-section.test.tsx` |

## Mapa de archivos

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| Crear | `frontend-web/src/types/incident-group.ts`, `services/incident-group.service.ts` | Contrato y peticiones |
| Crear | `frontend-web/src/hooks/use-cursor-pages.ts`, `use-group-mutation.ts`, `use-incident-merge.ts` | Páginas, envío y unión |
| Crear | `frontend-web/src/components/duplicates-view.tsx`, `merge-dialog.tsx`, `group-dialog.tsx` | Sugerencias y unión |
| Crear | `frontend-web/src/components/incident-group-section.tsx`, `urban-context-list.tsx` | Hijas, separación y contexto |
| Crear | `frontend-web/src/utils/candidate-reasons.ts`, `format-date.ts` | Textos |
| Modificar | `frontend-web/src/App.tsx`, `app-header.tsx`, `incident-list-view.tsx`, `lazy-views.tsx` | Acceso a la vista |
| Modificar | `frontend-web/src/components/incident-validation-view.tsx`, `hooks/use-incident-validation.ts` | Grupo en el detalle |
| Modificar | `frontend-web/src/types/incident.ts`, `services/incident.service.ts` | Campos del grupo |

## Tareas

- [x] Tipos, servicio y validación de respuestas.
- [x] Vista de sugerencias y diálogo de unión.
- [x] Hijas, separación y contexto en el detalle.
- [x] Recuentos, permisos, errores y accesibilidad básica.
- [x] Recorrido en navegador.

## Comprobaciones finales

| Comprobación | Comando | Resultado real |
| --- | --- | --- |
| Tests | `npm run test` | 399 de 399 (371 antes del cambio) |
| Typecheck | `npm run typecheck` | Correcto |
| Lint | `npm run lint` | Correcto |
| Build | `npm run build` | Correcto |
| Diff | `git diff --check` | Correcto |

## Confirmación de implementación

- Estado final: implementado y verificado.
- Fecha de revisión: 2027-01-02.

El recorrido se hizo con el backend compilado, una base PostGIS temporal y cuentas de prueba reales (`admin` y un técnico), en tema claro y oscuro y a 375 px.

| Criterio | Evidencia | Resultado |
| --- | --- | --- |
| 1 | Navegador y `use-incident-merge.test.ts` | Cumplido |
| 2 | Navegador: se cambió la versión con el diálogo abierto; 409, recarga y unión posterior | Cumplido |
| 3 | Navegador: validar la principal cambió la hija; después se separó | Cumplido |
| 4 | Navegador y `verificar-api-agrupacion.mjs` | Cumplido |
| 5 | Navegador: de 4 a 3 en listado y mapa al unir | Cumplido |
| 6 | Navegador con el técnico; `app-navigation.test.tsx` para los demás roles | Cumplido |
| 7 | `duplicates-view.test.tsx` | Cumplido |
| 8 | `use-cursor-pages.test.ts`; añadido tras la revisión de la PR | Cumplido |

- Decisiones: las hijas se vuelven a leer tras cambiar la principal, porque el backend les aplica el mismo cambio.
- Limitaciones: no se probó en el navegador con fotos ni con un lector de pantalla, y los datos de contexto del recorrido eran ficticios. Una pareja separada puede volver a sugerirse. Abrir un detalle sigue consultando el servicio de contexto para esa incidencia, como antes.
