# 2026-12-02 — Plan de implementación: Rediseño visual, identidad y accesibilidad de la interfaz web

- Objetivo: implementar el rediseño integral de la interfaz web (identidad `BrandMark`, tipografía institucional `IBM Plex Sans` + `IBM Plex Mono`, persistencia de tema anti-FOUC, sistema sobrio de superficies/etiquetas con radios equilibrados `8px`/`6px`/`4px`, mapa Leaflet multi-capa con zoom continuo y límites de encuadre, expediente simétrico con copia de `ID del ciudadano`, accesibilidad de diálogos y diseño responsive desde `375px`) definido en la especificación de la Issue #169.
- Arquitectura: reutilización de los componentes y hooks existentes de `frontend-web/src/`, incorporando `BrandMark`, `incident-styles.ts`, `use-dialog-dismiss.ts` y `smooth-wheel-zoom.ts` sin añadir dependencias npm ni alterar contratos HTTP.
- Herramientas: React 19.2.8, TypeScript 5.7.0, Tailwind CSS 3.4.19, `lucide-react` 1.55.0, Leaflet 1.9.4, Vite 8.3.0, Vitest 5.0.5, ESLint 10.10.0.
- Especificación: [Contrato y criterios](./spec.md).
- Rama: `feature/169-mejorar-interfaz-web`.
- Estado: implementado y verificado.

## Restricciones generales

- Respetar el alcance y los valores exactos de la especificación; no añadir requisitos implícitos.
- Programar en inglés (identificadores) y documentar en español (comentarios y textos de la UI); conservar contratos públicos y nombres exigidos por las dependencias.
- Código nuevo en TypeScript estricto (sin `any`); estilos solo con Tailwind CSS (`className`); lógica de datos en `src/services/` y `src/hooks/`, no en los componentes.
- No instalar dependencias nuevas sin aprobación explícita previa.
- Backend y mock: real-first con fallback al mock, mostrando un aviso claro en pantalla si no hay conexión; el origen se elige en `src/config.ts`. Nunca borrar lógica o datos mock que el backend aún no cubra de forma estable. No depurar ni arreglar el backend — si falla, reportarlo y continuar.
- Crear tests en `src/__tests__/<ruta-que-refleja-src>/`. No crear ni ejecutar e2e/integración salvo solicitud explícita.
- Confinar los cambios a `frontend-web/`. Preservar cambios ajenos y la rama acordada.
- Restricciones particulares: cero neutros fuera de `zinc`, cero clases inexistentes en Tailwind 3.4, respetar los guardarraíles de pruebas en `use-incident-map-canvas.ts` (sin `useCallback`/`useMemo`, `containerRef` primero, `setAttribute('data-selected', ...)` sin `classList`/`dataset`), `incident-validation-view.tsx` (clases de badge directamente en `<dd>`) e `incident-assignment-view.tsx` (texto plano en el botón de guardado y orden exacto de controles).

## Focos de revisión

- `use-theme.ts` e `index.html`: evitar errores cuando `localStorage` o `matchMedia` no están disponibles y sincronizar `dark`, `colorScheme` y persistencia — cubierto por `src/__tests__/hooks/use-theme.test.ts`.
- `use-incident-map-canvas.ts`, `constants/map.ts` y `utils/smooth-wheel-zoom.ts`: garantizar cambio fiable entre `Mapa`, `Callejero` y `Satélite` (incluyendo overlay de transporte), zoom continuo sincronizado con pines hasta nivel 19 y límites `MAP_MAX_BOUNDS` sin bordes vacíos ni mapa en blanco.
- `App.tsx` e `IncidentValidationView`: integrar el botón «Volver al listado» bajo `AppHeader` mediante `onBack`, mantener simetría del bloque superior en 2 columnas (`lg:items-stretch`) y exponer el `ID del ciudadano` íntegro con acción de copia en *Datos del expediente*.
- `IncidentAssignmentView` e `IncidentValidationView`: preservar marcado exacto validado por regex en las pruebas estáticas (`<dd>Resuelta</dd>`, `<dd>Alta</dd>`, `<button ...>Guardar asignación</button>`).

## Mapa de archivos

Rutas relativas a la raíz del repositorio.

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| Eliminar | `frontend-web/src/App.css`, `frontend-web/public/icons.svg`, `frontend-web/src/assets/*` | Limpieza de archivos residuales de la plantilla Vite |
| Crear | `frontend-web/src/components/brand-mark.tsx` | Isotipo institucional SVG de 3 primitivas en tamaños `sm`/`md`/`lg` |
| Crear | `frontend-web/src/constants/incident-styles.ts` | Clases compartidas de superficies, botones, controles, badges sobrios (`border-l-2`), puntos indicadores, pines y alertas |
| Crear | `frontend-web/src/hooks/use-dialog-dismiss.ts` | Cierre por `Escape` y bloqueo de scroll para diálogos modales |
| Crear | `frontend-web/src/utils/smooth-wheel-zoom.ts` | Zoom continuo 60fps con rueda sincronizado con Leaflet |
| Crear | `frontend-web/src/__tests__/hooks/use-theme.test.ts` | Pruebas unitarias de persistencia, fallback y DOM de `useTheme` |
| Modificar | `frontend-web/index.html`, `frontend-web/public/favicon.svg`, `frontend-web/tailwind.config.ts`, `frontend-web/src/index.css` | Fuentes `IBM Plex Sans`/`Mono`, metadatos, anti-FOUC, favicon adaptable, config Tailwind 3.4, animaciones GPU-only y estilos Leaflet claro/oscuro |
| Modificar | `frontend-web/src/constants/map.ts`, `frontend-web/src/utils/incident-map.ts`, `frontend-web/src/hooks/use-theme.ts`, `frontend-web/src/hooks/use-incident-map-canvas.ts` | Capas `Mapa`/`Callejero`/`Satélite` zoom 19, `MAP_MAX_BOUNDS`, consolidación de clústeres/puntos, persistencia del tema y capa dinámica Leaflet |
| Modificar | `frontend-web/src/App.tsx`, `frontend-web/src/components/*.tsx` | Rediseño integral de cabecera, login, modales, listado, filtros, mapa, expediente simétrico, galería, resolución y asignación |
| Modificar | `frontend-web/src/__tests__/components/app-navigation.test.tsx`, `frontend-web/src/__tests__/components/incident-validation-view.test.tsx`, `frontend-web/src/__tests__/constants/map.test.ts`, `frontend-web/src/__tests__/utils/incident-map.test.ts` | Cobertura de navegación `onBack`, botón de vuelta, 3 estilos de mapa, límites y consolidación de clústeres/puntos |
| Actualizar | `frontend-web/.claude/skills/diseno-web/SKILL.md` | Documentación actualizada del sistema de diseño |
| Crear | `frontend-web/docs/spec/features/02-12-26-mejorar-interfaz-web/spec.md`, `plan.md`, `frontend-web/docs/2026-12-02-001-mejorar-interfaz-web.md` | Trazabilidad de la feature y nota de sesión |

## Preparación

- [x] Leer `frontend-web/CLAUDE.md`, la especificación, los archivos afectados y el estado de Git.
- [x] Verificar que la feature no introduce ni modifica contratos de backend ni mocks existentes.
- [x] Comprobar las versiones instaladas en `package.json`.
- [x] Registrar el estado inicial de las comprobaciones (`npm run typecheck`, `npm run lint`, `npm run test`: 24 archivos / 256 pruebas, `npm run build`): todas en verde sin errores previos.

## Tarea 1: Identidad visual, tokens compartidos, tema persistente y base CSS

**Archivos:** `frontend-web/index.html`, `frontend-web/public/favicon.svg`, `frontend-web/tailwind.config.ts`, `frontend-web/src/index.css`, `frontend-web/src/components/brand-mark.tsx`, `frontend-web/src/constants/incident-styles.ts`, `frontend-web/src/hooks/use-dialog-dismiss.ts`, `frontend-web/src/hooks/use-theme.ts`, `frontend-web/src/__tests__/hooks/use-theme.test.ts` y eliminación de activos muertos de Vite.

**Interfaces:** `BrandMark({ size })`, `useDialogDismiss(isOpen, onClose)`, `useTheme()`, tokens en `src/constants/incident-styles.ts`.

**Criterios cubiertos:** 1, 2, 3, 6.

- [x] Definir casos unitarios en `src/__tests__/hooks/use-theme.test.ts` (lectura de `dark`/`light`, respaldo `matchMedia`, alternancia DOM+almacenamiento, tolerancia a errores de `localStorage`).
- [x] Implementar eliminación de activos muertos, `BrandMark`, `favicon.svg`, `IBM Plex Sans`/`Mono` en `index.html` y `tailwind.config.ts`, `index.css`, `incident-styles.ts`, `use-dialog-dismiss.ts` y `use-theme.ts`.
- [x] Ejecutar comprobación unitaria (`npm run test`): 5/5 casos de `use-theme.test.ts` en verde.

## Tarea 2: Rediseño de cabecera compartida, autenticación, modales y navegación raíz

**Archivos:** `frontend-web/src/App.tsx`, `frontend-web/src/components/app-header.tsx`, `frontend-web/src/components/login-view.tsx`, `frontend-web/src/components/login-form.tsx`, `frontend-web/src/components/demo-accounts.tsx`, `frontend-web/src/components/technical-console.tsx`, `frontend-web/src/components/logout-modal.tsx`, `frontend-web/src/__tests__/components/app-navigation.test.tsx`.

**Interfaces:** `AppHeaderProps` con `user?: SessionUser | null`, `onRequestLogout?: () => void` y `extraActions?: ReactNode`; eliminación del `<nav>` flotante en `App.tsx` pasando `onBack` a `IncidentValidationView` e `IncidentAssignmentDemo`.

**Criterios cubiertos:** 1, 3, 5, 6.

- [x] Unificar cabecera en `LoginView` y pantallas autenticadas mediante `AppHeader` + `BrandMark`.
- [x] Eliminar textos en inglés, enlaces `#` muertos, clases inválidas de Tailwind 3 y colores fuera de paleta.
- [x] Añadir accesibilidad de diálogos (`role="dialog"`, `aria-modal`, `useDialogDismiss`) y estética sobria sin contrastes chillones en `LogoutModal` y `TechnicalConsole`.
- [x] Adaptar `findBack` en `app-navigation.test.tsx` al traslado del botón «Volver al listado» a `IncidentValidationView` vía `onBack`.

## Tarea 3: Listado institucional, mapa multi-capa con zoom continuo y expediente simétrico

**Archivos:** `frontend-web/src/constants/map.ts`, `frontend-web/src/utils/incident-map.ts`, `frontend-web/src/utils/smooth-wheel-zoom.ts`, `frontend-web/src/hooks/use-incident-map-canvas.ts`, `frontend-web/src/components/incident-list-view.tsx`, `frontend-web/src/components/incident-filters.tsx`, `frontend-web/src/components/incident-map-panel.tsx`, `frontend-web/src/components/incident-map-card.tsx`, `frontend-web/src/components/incident-map-status.tsx`, `frontend-web/src/components/incident-validation-view.tsx`, `frontend-web/src/components/incident-gallery.tsx`, `frontend-web/src/components/resolution-form.tsx`, `frontend-web/src/components/incident-assignment-view.tsx`, `frontend-web/src/components/incident-assignment-demo.tsx`, `frontend-web/src/__tests__/components/incident-validation-view.test.tsx`, `frontend-web/src/__tests__/constants/map.test.ts`, `frontend-web/src/__tests__/utils/incident-map.test.ts`.

**Interfaces:** `resolveMapTiles(isDarkMode, style)`, `consolidateMapClusters`, `consolidateMapPoints`, `attachSmoothWheelZoom`, `useIncidentMapCanvas`, `IncidentValidationViewProps.onBack`, `IncidentAssignmentDemoProps.onBack`.

**Criterios cubiertos:** 2, 3, 4, 5, 6.

- [x] Implementar 3 capas fiables a zoom 19 (`Mapa`, `Callejero`, `Satélite` + overlay de vías), zoom continuo sincronizado (`smooth-wheel-zoom.ts`), límites `MIN_MAP_ZOOM = 10` / `MAP_MAX_BOUNDS`, consolidación de clústeres/puntos y leyenda inferior sin colapso con la atribución.
- [x] Aplicar estética institucional sobria en listado y filtros: puntos indicadores clásicos a la izquierda, etiquetas neutras con acento `border-l-2` y radios equilibrados (`8px`/`6px`/`4px`).
- [x] Reequilibrar `IncidentValidationView` con bloque superior simétrico en 2 columnas (`lg:items-stretch`: galería+descripción izquierda y resolución+asignación derecha) y tarjeta inferior a ancho completo de *Datos del expediente* en 3 filas de 2 columnas con `ID del ciudadano` completo y botón «Copiar».
- [x] Modernizar `IncidentGallery` (lightbox accesible con `useDialogDismiss`), `ResolutionForm` (tarjetas de urgencia y alertas sobrias), `IncidentAssignmentView` e `IncidentAssignmentDemo`.

## Tarea 4: Actualización de guía de diseño y trazabilidad

**Archivos:** `frontend-web/.claude/skills/diseno-web/SKILL.md`, `frontend-web/docs/spec/features/02-12-26-mejorar-interfaz-web/spec.md`, `frontend-web/docs/spec/features/02-12-26-mejorar-interfaz-web/plan.md`, `frontend-web/docs/2026-12-02-001-mejorar-interfaz-web.md`.

**Interfaces:** documentación interna del sistema de diseño y trazabilidad SDD.

**Criterios cubiertos:** 6.

- [x] Actualizar `diseno-web/SKILL.md` con la tipografía `IBM Plex Sans`/`Mono`, radios `8px`/`6px`/`4px`, tokens sobrios de `incident-styles.ts` y mapa Leaflet multi-capa.
- [x] Actualizar `spec.md`, `plan.md` y la nota de sesión siguiendo `trazabilidad/SKILL.md`.

## Comprobaciones finales

Ejecutar desde `frontend-web/`.

| Comprobación | Comando | Resultado real |
| --- | --- | --- |
| Tests | `npm run test` | 25 archivos, 266 pruebas pasadas (0 fallos) |
| Typecheck | `npm run typecheck` (`tsc --noEmit`) | Exit 0, sin errores |
| Lint | `npm run lint` | Exit 0, sin errores ni advertencias |
| Build | `npm run build` | Exit 0 (`dist/` generado sin advertencias) |
| Diff, desde la raíz | `git diff --check` | Exit 0, sin incidencias |

- [x] Revisar que cada criterio de aceptación tiene evidencia y que los tipos y firmas coinciden entre tareas.
- [x] Mantener la especificación alineada con los requisitos y registrar decisiones, desviaciones, limitaciones y resultados en este mismo plan.
- [x] Confirmar que no se tocaron archivos ajenos, credenciales, consumidores o servicios fuera del alcance.

## Confirmación de implementación

- Estado final: Implementado y verificado.
- Fecha de revisión: 2026-12-02.
- Resultado entregado: rediseño institucional completo de `frontend-web/` para la Issue #169, incluyendo identidad `BrandMark` + `favicon.svg`, tipografía `IBM Plex Sans` + `IBM Plex Mono`, tema persistente anti-FOUC, tokens sobrios en `incident-styles.ts` (`border-l-2`, puntos indicadores y radios `8px`/`6px`/`4px`), accesibilidad modal con `use-dialog-dismiss.ts`, mapa Leaflet multi-capa (`Mapa`/`Callejero`/`Satélite`) hasta zoom 19 con zoom continuo (`smooth-wheel-zoom.ts`), límites `MAP_MAX_BOUNDS` y consolidación de clústeres/puntos, expediente simétrico con `ID del ciudadano` íntegro y copiable, 266 pruebas en verde y actualización de `diseno-web/SKILL.md`.

| Criterio de aceptación | Evidencia concreta | Resultado |
| --- | --- | --- |
| 1. Identidad institucional, tipografía y limpieza de residuos | `src/components/brand-mark.tsx`, `public/favicon.svg`, `index.html` (`IBM Plex Sans`/`Mono`), `tailwind.config.ts`, eliminación de `src/App.css`, `public/icons.svg` y `src/assets/*` | Cumplido |
| 2. Persistencia de tema y modo oscuro en Leaflet | `src/hooks/use-theme.ts`, `index.html`, `src/index.css`, `src/__tests__/hooks/use-theme.test.ts` (5/5 pruebas pasadas) | Cumplido |
| 3. Sistema institucional sobrio, radios equilibrados y expediente simétrico | `src/constants/incident-styles.ts`, `src/components/incident-list-view.tsx`, `src/components/incident-validation-view.tsx`, `src/components/logout-modal.tsx` | Cumplido |
| 4. Mapa Leaflet multi-capa, zoom continuo 19, límites y leyenda | `src/constants/map.ts`, `src/utils/smooth-wheel-zoom.ts`, `src/utils/incident-map.ts`, `src/hooks/use-incident-map-canvas.ts`, `src/components/incident-map-panel.tsx`, pruebas de `map.test.ts` e `incident-map.test.ts` | Cumplido |
| 5. Accesibilidad de diálogos y navegación integrada | `use-dialog-dismiss.ts` aplicado en `LogoutModal`, `TechnicalConsole` e `IncidentGallery`; `app-navigation.test.tsx` e `incident-validation-view.test.tsx` en verde | Cumplido |
| 6. Comprobaciones, verificación en vivo y documentación al 100 % | `npm run typecheck`, `npm run lint`, `npm run test` (25 archivos, 266 pruebas), `npm run build`, `git diff --check` y comprobación interactiva en `http://localhost:8080` en tema claro y oscuro | Cumplido |

- Comprobaciones: `npm run typecheck` (exit 0), `npm run lint` (exit 0), `npm run test` (25 archivos, 266 pruebas pasadas), `npm run build` (exit 0), `git diff --check` (exit 0) y verificación visual en vivo sobre contenedor `urbanpulse_frontend_web` (`http://localhost:8080`).
- Decisiones y desviaciones:
  - Se incorporó `IBM Plex Sans` + `IBM Plex Mono` para aportar mayor formalidad institucional frente a una tipografía demasiado redondeada.
  - Se reemplazó CARTO Positron por Esri World Street / OSM Streets / Esri World Imagery + overlay de transporte (todos con zoom nativo 19) junto con `smooth-wheel-zoom.ts` y `MAP_MAX_BOUNDS` tras comprobar en pruebas en vivo atascos al cambiar de capa, desincronización de zoom con la rueda y aparición de bordes del mapamundi al alejar.
  - `src/__tests__/components/app-navigation.test.tsx`: al retirar el `<nav>` flotante de `App.tsx` y delegar el botón «Volver al listado» a `IncidentValidationView` mediante `onBack`, el helper `findBack` del test se amplió para reconocer `props.onBack`, cubriendo además el render real en `incident-validation-view.test.tsx`.
- Limitaciones y pendientes:
  - Confirmación del logotipo final de Pulsador Urbano si se desea reemplazar `BrandMark` y `favicon.svg`.
  - Corrección de tildes corruptas en `backend/prisma/seed/incidencias-masivas*.sql` (fuera de alcance frontend-only).
