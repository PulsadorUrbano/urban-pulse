# 2026-12-02 — Especificación: Rediseño visual, identidad y accesibilidad de la interfaz web

- Desarrollador responsable: Alewuito.
- Asistente de IA: Antigravity.
- Modelo de IA que creó la especificación: Gemini (identificador exacto de la sesión no disponible en el entorno).

- Rama: `feature/169-mejorar-interfaz-web`.
- Última actualización: 2026-12-02.
- Estado: implementado y verificado.
- Plan: [Plan de implementación](./plan.md#confirmación-de-implementación).
- Referencias: Issue #169 (`Mejorar interfaz web`), `.claude/skills/diseno-web/SKILL.md`, `.claude/skills/estilo-codigo-web/SKILL.md`.

## Objetivo y decisiones vigentes

Unificar la identidad visual, la jerarquía tipográfica institucional, la accesibilidad, el modo oscuro, la experiencia interactiva del mapa Leaflet y el diseño responsive desde `375px` en todo el panel web municipal de Pulsador Urbano (`frontend-web/`) sin alterar contratos HTTP ni lógica de negocio.

- Alcance confirmado:
  - Identidad institucional: nuevo componente `BrandMark` (3 primitivas SVG), `favicon.svg` adaptable a `prefers-color-scheme`, tipografía formal `IBM Plex Sans` + `IBM Plex Mono`, `<title>` y `theme-color` en `index.html`, limpieza de archivos muertos de la plantilla Vite (`src/App.css`, `public/icons.svg`, `src/assets/*`).
  - Persistencia de tema claro/oscuro en `use-theme.ts` (`localStorage['urban_pulse_theme']` con fallback a `matchMedia`) y micro-script anti-FOUC en `index.html`.
  - Tokens visuales compartidos en `src/constants/incident-styles.ts` (`PANEL_CLASS`, `FLOATING_PANEL_CLASS`, `CONTROL_BASE_CLASS`, `BTN_PRIMARY_CLASS`, `BTN_SECONDARY_CLASS`, `BADGE_BASE_CLASS`, `NEUTRAL_BADGE_CLASS`, `STATUS_BADGE_CLASSES`, `STATUS_DOT_CLASSES`, `PRIORITY_BADGE_CLASSES`, `PRIORITY_DOT_CLASSES`, `MAP_PIN_CLASSES`, `resolveMapPinClass`, `ALERT_CLASSES`): superficie neutra `zinc` con acentos sobrios (`border-l-2`, puntos indicadores clásicos y avisos `border-l-[3px]`) sin rellenos pastel ni colores estridentes.
  - Escala equilibrada de radios: `8px` (`rounded-lg`) en paneles, tarjetas, mapa y modales; `6px` (`rounded-md`) en botones, inputs, selects y controles del mapa; `4px` (`rounded`) en etiquetas y controles segmentados internos.
  - Hook de cierre de diálogos `src/hooks/use-dialog-dismiss.ts` (tecla `Escape` y bloqueo de scroll).
  - Animaciones GPU-only en `src/index.css` (`up-enter`, `up-modal-backdrop`, `up-modal-panel`) con soporte a `prefers-reduced-motion`.
  - Mapa interactivo Leaflet (`src/constants/map.ts`, `src/hooks/use-incident-map-canvas.ts`, `src/utils/smooth-wheel-zoom.ts`, `src/utils/incident-map.ts`, `src/components/incident-map-panel.tsx`): 3 estilos nativos hasta zoom 19 (`Mapa` Esri World Street, `Callejero` OSM Streets y `Satélite` Esri World Imagery + overlay de vías), cambio fiable entre capas sin quedarse en blanco, zoom continuo suave con rueda sincronizado con pines y clústeres, límites de provincia (`MIN_MAP_ZOOM = 10`, `MAP_MAX_BOUNDS`, `noWrap: true`), consolidación visual en espacio de pantalla de clústeres y puntos cercanos, leyenda inferior sin solape con la atribución y soporte de modo oscuro.
  - Rediseño integral de cabecera compartida (`AppHeader`), acceso (`LoginView`, `LoginForm`, `DemoAccounts`, `TechnicalConsole`), modales (`LogoutModal`), panel listado/mapa (`IncidentListView`, `IncidentFilters`, `IncidentMapPanel`, `IncidentMapCard`, `IncidentMapStatus`), expediente/validación (`IncidentValidationView` con bloque superior simétrico en 2 columnas + tarjeta inferior a ancho completo de *Datos del expediente* con `ID del ciudadano` íntegro y botón de copia, `IncidentGallery`, `ResolutionForm` con semáforo táctil de urgencia) y asignación (`IncidentAssignmentView`, `IncidentAssignmentDemo`), además del enrutado en `App.tsx`.
  - Pruebas unitarias ampliadas (25 archivos, 266 pruebas), actualización de `diseno-web/SKILL.md` y documentación de trazabilidad.
- Decisiones confirmadas:
  - Mantener Tailwind CSS 3.4 puro con `future.hoverOnlyWhenSupported: true` y sin instalar paquetes nuevos.
  - Eliminar clases inexistentes en Tailwind 3 (`shadow-xs`, `py-0.2`, `animate-in`, `fade-in`), colores fuera de paleta (`indigo`, `rose`), `transition-all` y `.hide-scroll`.
  - Integrar la navegación «Volver al listado» bajo `AppHeader` mediante la prop `onBack?: () => void` en `IncidentValidationView` e `IncidentAssignmentDemo` para eliminar la barra flotante sobre la cabecera.
  - Resaltar el marcador seleccionado en el mapa mediante el atributo `data-selected` en un `useEffect` independiente, sin reconstruir capas ni animar `.leaflet-marker-icon`.
  - Sustituir el renderizado por defecto de rueda discreta de Leaflet por `smooth-wheel-zoom.ts` para permitir zoom fluido y continuo hasta nivel de calle (zoom 19) en los 3 estilos de mapa.
- Suposiciones por validar: confirmación del logotipo final de Pulsador Urbano si el equipo desea reemplazar el isotipo `BrandMark`.
- Fuera de alcance: cambios en `backend/`, `frontend-mobile/`, `database/`, contratos HTTP, corrección de codificación UTF-8 de los seeds SQL del backend e instalación de dependencias npm.

## Contexto verificado

- Implementación previa: `frontend-web/` cuenta con React 19, TypeScript estricto, Tailwind CSS 3.4, `lucide-react` y Leaflet 1.9.4; presentaba cabecera duplicada en login, textos en inglés (`Technical Inspection`), colores `indigo`/`rose` en consola técnica y cuentas demo, tema no persistido, falta de soporte oscuro y fallos de cambio/zoom en Leaflet, modales sin `role="dialog"` ni cierre por `Escape`, barra de vuelta flotante sobre el header, expediente descompensado con `ID del ciudadano` truncado y archivos plantilla sin usar de Vite.
- Contratos y referencias del dominio: `src/types/incident.ts`, `src/types/incident-map.ts`, `src/types/user.ts`, `src/constants/incident-labels.ts`.
- Configuración y dependencias disponibles: comprobadas en `frontend-web/package.json` (`react@19.2.8`, `leaflet@1.9.4`, `lucide-react@^1.55.0`, `tailwindcss@^3.4.19`, `typescript@^5.7.0`, `vitest@^5.0.5`, `vite@^8.3.0`).
- Diferencia entre estado anterior y propuesto: se unifica el sistema de diseño institucional en todas las vistas, se persiste el tema con protección anti-FOUC, se optimiza el panel listado+mapa y la experiencia cartográfica, se equilibra el expediente con copia directa del identificador ciudadano, se garantiza accesibilidad en diálogos y controles y se actualiza la guía `diseno-web`.

## Contrato de datos (backend real + mock)

Esta feature no crea, modifica ni elimina endpoints HTTP ni mocks de datos: conserva íntegros todos los servicios en `src/services/` y los datos simulados en `src/mocks/`.

### Backend real (consumo)

Referencia de solo lectura sin cambios sobre los contratos existentes.

| Método y ruta | Entrada y formato | Respuesta correcta | Referencia |
| --- | --- | --- | --- |
| Sin cambios (se conservan `POST /auth/login`, `GET /auth/me`, `GET /incidents`, `GET /incidents/map`, `GET /incidents/:id`, `PATCH /incidents/:id/*`, catálogos) | Sin cambios | Sin cambios | Contratos previos en `frontend-web/docs/spec/features/` |

- Identidad y permisos: sin cambios; se mantienen los roles administrativos (`admin`, `administrative`) y la política de sesión por cabecera `Authorization: Bearer`.
- Si el backend no responde (error de red, timeout o 502/503/504 del proxy de Vite): sin cambios en lógica real-first/fallback; los avisos visuales pasan a usar la receta única `ALERT_CLASSES`.

### Mock (`src/mocks/`)

No se modifican estructuras ni datos simulados existentes.

| Campo | Tipo | Obligatorio | Validación y normalización | Omisión y null |
| --- | --- | --- | --- | --- |
| Sin cambios en entidades mock | N/A | N/A | Conserva validadores vigentes | Conserva comportamiento vigente |

- Recurso simulado: sin cambios (`src/mocks/auth-mock.ts`, `src/mocks/assignment-mock.ts`, `src/mocks/incident-map-preview.tsx`).
- Errores simulados: sin cambios.

## Contrato de UI y navegación

- Vistas afectadas:
  - `src/App.tsx`: contenedor raíz `<div>`, eliminación del `<nav>` flotante encima de la cabecera, paso de `onBack` a `IncidentValidationView` y envoltorio con `AppHeader` para `IncidentAssignmentDemo`.
  - `src/components/app-header.tsx`: cabecera única reutilizable (`h-14 sticky top-0 z-30`) con `BrandMark`, soporte opcional de `user` y `extraActions`, toggle de tema con `aria-label` y menú de usuario accesible (cierre con `Escape` y clic fuera).
  - `src/components/login-view.tsx`, `login-form.tsx`, `demo-accounts.tsx`, `technical-console.tsx`: acceso 100 % en español, sin enlaces `#` muertos, inputs con `htmlFor`/`id`, paleta institucional sobria y consola modal accesible.
  - `src/components/logout-modal.tsx`: diálogo modal sobrio sin contrastes estridentes, con `role="dialog"`, `aria-modal="true"`, cierre por `Escape` y clic en fondo.
  - `src/components/incident-list-view.tsx`, `incident-filters.tsx`: cabecera compacta con conteo `tabular-nums`, filtros visuales rápidos y desplegables compactos, rejilla desktop con mapa `sticky`, filas con punto indicador clásico a la izquierda y etiquetas sobrias sin rellenos pastel.
  - `src/components/incident-map-panel.tsx`, `incident-map-card.tsx`, `incident-map-status.tsx`, `src/hooks/use-incident-map-canvas.ts`, `src/utils/smooth-wheel-zoom.ts`, `src/utils/incident-map.ts`: selector de 3 capas (`Mapa`, `Callejero`, `Satélite`) a zoom 19, zoom continuo con rueda, límites de mapa (`MAP_MAX_BOUNDS`), consolidación visual de clústeres/puntos, tarjeta flotante de detalle y leyenda inferior sin solape.
  - `src/components/incident-validation-view.tsx`, `incident-gallery.tsx`, `resolution-form.tsx`, `incident-assignment-view.tsx`, `incident-assignment-demo.tsx`: navegación «Volver al listado» bajo `AppHeader` en todos los estados, cabecera de expediente a ancho completo, fila superior simétrica en 2 columnas (`lg:items-stretch` con galería + descripción a la izquierda y resolución + asignación a la derecha), tarjeta inferior a ancho completo de *Datos del expediente* en 3 filas simétricas de 2 columnas con `ID del ciudadano` completo (`select-all`, `break-all`) y botón «Copiar», badges directos en `<dd>`, galería con lightbox modal accesible y selector de urgencia en tarjetas semáforo.
- Componentes y módulos nuevos vs. reutilizados:
  - Nuevos: `src/components/brand-mark.tsx`, `src/constants/incident-styles.ts`, `src/hooks/use-dialog-dismiss.ts`, `src/utils/smooth-wheel-zoom.ts`.
  - Reutilizados y rediseñados: todos los componentes de `src/components/`, `src/constants/map.ts`, `src/utils/incident-map.ts` y los hooks `use-theme.ts` y `use-incident-map-canvas.ts`.
- Estados explícitos de carga/error/aviso: todos los estados de carga usan elipsis tipográfica (`…`) y `role="status"`; los errores y avisos usan `ALERT_CLASSES` (`red`, `amber`, `emerald`) con `role="alert"` o `role="status"` y botones deshabilitados durante envío.

## Tipos y datos mock

| Tipo nuevo o reutilizado (src/types/) | Campos y tipos | Relaciones, nulabilidad y valores iniciales |
| --- | --- | --- |
| `IncidentStatus`, `IncidentPriority` (`src/types/incident.ts`) | Uniones existentes | Reutilizados como clave de `STATUS_BADGE_CLASSES`, `STATUS_DOT_CLASSES`, `PRIORITY_BADGE_CLASSES`, `PRIORITY_DOT_CLASSES` y `MAP_PIN_CLASSES` en `src/constants/incident-styles.ts` |
| `AlertTone` (`src/constants/incident-styles.ts`) | `'emerald' \| 'amber' \| 'red'` | Tipo auxiliar de presentación para la receta única de alertas |
| `MapBaseStyle`, `MapTileConfig` (`src/constants/map.ts`) | `'clean' \| 'streets' \| 'satellite'` y configuración de teselas/overlay | Selección de capa base y metadatos de renderizado Leaflet |

No se añaden ni alteran entidades del dominio; todos los tipos existentes en `src/types/` se conservan intactos.

- Almacenamiento de esta fase: sin cambios de persistencia de negocio; únicamente se añade persistencia de preferencia visual del tema en `localStorage['urban_pulse_theme']`.
- Ciclo de vida: el tema se lee antes del primer pintado en `index.html` y se sincroniza desde `useTheme()` al alternar entre modo claro y oscuro.

## Diseño mínimo

Se añade únicamente lo imprescindible para evitar duplicación visual y resolver la interacción del mapa: `BrandMark` para la marca institucional, `incident-styles.ts` para centralizar superficies, botones, badges, puntos indicadores, pines y alertas, `use-dialog-dismiss.ts` para compartir el cierre por `Escape` y el bloqueo de scroll en `LogoutModal`, `TechnicalConsole` e `IncidentGallery`, y `smooth-wheel-zoom.ts` para ofrecer zoom continuo sincronizado en Leaflet. Se mantiene la arquitectura `components -> hooks -> services` sin capas adicionales.

## Criterios de aceptación

1. La aplicación presenta la nueva identidad (`BrandMark`, `favicon.svg` adaptable, tipografía `IBM Plex Sans` + `IBM Plex Mono` y título «Pulsador Urbano — Ayuntamiento de Málaga») sin archivos residuales de Vite ni textos de usuario en inglés.
2. El tema claro/oscuro se persiste en `localStorage['urban_pulse_theme']`, respeta `prefers-color-scheme` como respaldo, evita parpadeo inicial mediante script síncrono en `index.html`, actualiza `color-scheme` y adapta correctamente teselas, controles y pines de Leaflet.
3. Todas las vistas siguen el sistema institucional sobrio (`zinc` + acentos discretos sin rellenos pastel, radios equilibrados `8px`/`6px`/`4px`), clases válidas de Tailwind CSS 3.4, diseño responsive desde `375px` y expediente simétrico con `ID del ciudadano` íntegro y copiable.
4. El mapa Leaflet permite alternar de forma fiable entre `Mapa`, `Callejero` y `Satélite`, hacer zoom continuo suave hasta zoom 19 sincronizado con pines y clústeres, mantener límites de encuadre sin mostrar bordes del mapamundi y mostrar la leyenda sin colapsar la atribución.
5. Todos los diálogos (`LogoutModal`, `TechnicalConsole`, lightbox de `IncidentGallery`) implementan `role="dialog"`, `aria-modal="true"`, cierre por `Escape` y clic fuera; la navegación «Volver al listado» aparece integrada debajo de `AppHeader` sin barra flotante superior.
6. `npm run typecheck`, `npm run lint`, `npm run test` (25 archivos, 266 pruebas), `npm run build` y la verificación visual en navegador (claro y oscuro) pasan sin errores, y `diseno-web/SKILL.md` + trazabilidad quedan actualizados.

## Estrategia de verificación

- Pruebas unitarias con Vitest en `src/__tests__/hooks/use-theme.test.ts`, `src/__tests__/constants/map.test.ts`, `src/__tests__/utils/incident-map.test.ts`, `src/__tests__/components/app-navigation.test.tsx`, `src/__tests__/components/incident-validation-view.test.tsx` y el resto de la suite existente en `src/__tests__/`.
- Comprobación de tipos (`npm run typecheck`), linter (`npm run lint`), compilación de producción (`npm run build`), `git diff --check` y revisión interactiva en navegador contra el despliegue local en Docker (`http://localhost:8080`).

Tests con Vitest bajo `src/__tests__/<ruta-que-refleja-src>/`. No crear ni ejecutar e2e o integración salvo petición explícita. Un contrato de consumo documentado no equivale a una verificación de que el backend responde correctamente: el frontend solo comprueba que la petición se envía bien formada y llega con respuesta; no es responsabilidad del frontend depurar la lógica interna del backend.

Los resultados reales, decisiones de ejecución, pendientes y confirmación de implementación se registran únicamente en [el mismo plan](./plan.md#confirmación-de-implementación). No crear informes, archivos de tareas o documentos de cierre separados.
