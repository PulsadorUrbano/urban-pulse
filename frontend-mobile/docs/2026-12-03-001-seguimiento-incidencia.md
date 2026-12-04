# Sesión — 2026-12-03 · Seguimiento visual de la incidencia (Issue #174, móvil)

## Contexto

El ciudadano ve en el detalle un seguimiento tipo "paquete": puntos por estado, línea de progreso, tarjeta resumen y ramas rechazada/reabierta. Rama `feature/174-seguimiento-incidencia-mobile`. Spec y plan: `docs/spec/features/03-12-26-seguimiento-incidencia/`.

## Alcance

- Dentro: utils puras, textos, 3 componentes, integración en `src/app/incidents/[id].tsx`, tests.
- Fuera: fechas por paso (requiere backend), mini barra en la lista, cambios de datos/servicios/`db.json`.

## Checklist de la sesión

- [x] Spec y plan creados (organizador).
- [x] T1 Tipos, utils y textos + tests (35 tests, tsc y lint sin errores).
- [x] T2 Punto actual animado + test.
- [x] T3 Línea de tiempo + test.
- [x] T4 Tarjeta resumen + test.
- [x] T5 Integración en `[id].tsx` + ajuste de test.
- [x] Verificación final: `pnpm test` (83 suites, 1173 tests), `pnpm tsc --noEmit` (0 errores), `pnpm expo lint` (0 errores, 0 avisos). `git diff --check` no reportado.
- [ ] PENDIENTE (usuaria): prueba manual con mock en tema claro/oscuro.

## Archivos

Creados (en `src/`): `types/incident-tracking.ts`, `utils/incident-tracking.ts`, `constants/incident-tracking-messages.ts`, `components/incident-tracking-current-dot.tsx`, `components/incident-tracking-timeline.tsx`, `components/incident-tracking-summary.tsx` y sus 5 tests en `__tests__/`.

Modificados: `src/app/incidents/[id].tsx` y `src/__tests__/app/incidents/incident-detail-screen.test.tsx` (mock de reanimated y 2 aserciones a `getAllByText`).

## Pendientes y mejoras futuras

- [ ] PENDIENTE (usuaria): verificación manual con `pnpm run mock` en tema claro y oscuro.
- [ ] Mejora: colores fijos que no se adaptan al tema oscuro (gris `#B0B4BA` de pasos pendientes y fondo `bg-gray-200` de la mini barra).
- [ ] Mejora: fechas por paso (necesita endpoint de backend sobre `status_changes`).

## Notas

- El gris de los pasos pendientes del timeline es una constante local `#B0B4BA` (`theme.ts` no tiene token de borde).
- No hay roadmap activo (solo `docs/old/spec/constitution/roadmap.md`, archivado); no se modifica.
- Los `.dockerignore` modificados en `backend/` y `frontend-web/` son preexistentes y ajenos.
