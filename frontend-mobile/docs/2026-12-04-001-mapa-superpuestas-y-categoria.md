# 2026-12-04 — Mapa: burbujas, categoría opcional e incidencias superpuestas

Rama: `fix/mapa-superpuestas-y-categoria` (desde `dev`). Sin commits todavía.

## Tareas

- [x] C. Burbujas que no se actualizan al filtrar/crear y quedan tapadas por «mi ubicación» — ver `spec/bugs/mapa-incidencias/04-12-26-burbujas-no-se-actualizan.md`.
  - [x] `key` de la burbuja con número y posición.
  - [x] `zIndex` por encima del punto de ubicación.
  - [x] Tests, lint, typecheck y prueba de la usuaria en iPhone.
- [x] B. Categoría opcional al crear una incidencia — ver `spec/bugs/registro-incidencia/04-12-26-categoria-opcional.md`.
  - [x] Validador, hook, tipos, servicio (backend omite `categoryId`, mock guarda `null`) y texto del formulario.
  - [x] Tests, lint y typecheck.
  - [x] Prueba manual de la usuaria en iPhone.
- [x] A. Lista de incidencias superpuestas al pulsar una burbuja que no se separa con zoom — ver `spec/features/04-12-26-incidencias-superpuestas-mapa/`.
  - [x] Utilidades de cluster, prop en `IncidentMap`, hook de miniaturas, hoja del grupo e integración en la pantalla.
  - [x] Tests, lint, typecheck (85 suites, 1199 tests).
  - [x] Prueba manual de la usuaria en iPhone.
