# 2026-12-04 — Plan de implementación: rediseñar la interfaz de frontend-mobile

- Objetivo: estilo limpio y moderno, unificado con la convención de NativeWind (ver [spec](./spec.md)).
- Arquitectura: paleta única (`src/constants/palette.js`) → variables CSS (`tailwind.config.js`) → clases semánticas; `Colors` solo para props sin `className`.
- Herramientas: NativeWind 4.2.7, Tailwind 3.4, Expo SDK 58. Sin dependencias nuevas.
- Especificación: [Contrato y criterios](./spec.md).
- Rama: `feature/redisenar-interfaz-mobile`.
- Estado: fase 1 implementada, pendiente de la prueba en iPhone.

## Restricciones particulares

- Una fase cada vez; esperar la aprobación de la usuaria (prueba en iPhone) antes de empezar la siguiente.
- No cambiar comportamiento, textos ni accesibilidad; solo el aspecto.
- Mantener la fuente y la animación typewriter del saludo de inicio.

## Mapa de archivos (fase 1)

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| Crear | `frontend-mobile/src/constants/palette.js` | Paleta claro/oscuro y generación de variables CSS |
| Modificar | `frontend-mobile/tailwind.config.js` | Variables en `:root` y en modo oscuro, colores semánticos y radios |
| Modificar | `frontend-mobile/src/constants/theme.ts` | `Colors` construido desde la paleta (claves antiguas + `surface`, `border`, `brand`, `brandForeground`) |
| Modificar | `frontend-mobile/src/components/themed-text.tsx` | Tipografía y color con clases; sin `StyleSheet` |
| Modificar | `frontend-mobile/src/components/themed-view.tsx` | Fondo con clases; sin `useTheme()` |
| Crear | `frontend-mobile/src/components/card.tsx` | Tarjeta base |
| Modificar | `frontend-mobile/src/components/primary-button.tsx` | Color de marca y `variant` |
| Modificar | `frontend-mobile/src/components/fallback-notice-card.tsx` | Aviso dentro de `Card` |
| Modificar | `frontend-mobile/src/components/route-error-fallback.tsx` | Botón «Reintentar» con `PrimaryButton` |
| Modificar | `frontend-mobile/src/components/incident-status-badge.tsx` | Ajuste de la pastilla |
| Modificar | `frontend-mobile/src/components/app-tabs.tsx` | Pestañas con color de marca |
| Crear/actualizar | `frontend-mobile/src/__tests__/…` | `constants/theme-tokens`, `components/card`, `themed-text`, `themed-view`, `primary-button`, `app-tabs.web`, `app/incidents/new-incident-screen` |

## Fases

- [x] **Fase 1 — tema y componentes base**
  - [x] Paleta, variables CSS y colores semánticos.
  - [x] `Colors` desde la paleta.
  - [x] `ThemedText`, `ThemedView`, `Card`, `PrimaryButton`, `FallbackNoticeCard`, `RouteErrorFallback`, `IncidentStatusBadge`, `AppTabs`.
  - [x] Tests, lint y typecheck.
  - [x] Prueba de la usuaria en iPhone (claro y oscuro): el modo oscuro cambia bien.
  - [x] `LocationToggle` (negro fijo) pasado a clases del tema; adelantado de la fase 4 por desentonar.
- [x] **Fase 2 — acceso** (2026-12-05)
  - [x] Nuevo `src/components/text-field.tsx` (`TextField`, `FIELD_CONTAINER_CLASSES`), reutilizado por `password-input` y `country-code-picker`.
  - [x] `src/app/login.tsx` y `src/app/register.tsx`: formulario en `Card`, `TextField`, enlaces `themeColor="brand"`, `max-w-[800px]`, indicador de restauración con el color de marca.
  - [x] `password-strength-meter`: pista `bg-element` y relleno `w-1/3` / `w-2/3` / `w-full`.
  - [x] Tests: nuevo `text-field.test.tsx` y caso de relleno en `password-strength-meter.test.tsx`. 88 suites, 1217 tests; lint y typecheck sin errores.
  - [x] Prueba de la usuaria en iPhone.
  - [x] Extra pedido por la usuaria: título «UrbanPulse» del login con typewriter y brillo diagonal en bucle. Nuevo `src/components/shine-typewriter-text.tsx` (Reanimated + `MaskedView`, sin animación con «reducir movimiento»); `TypewriterText` gana `onTypingComplete`.
    - Dependencia nueva aprobada: `@react-native-masked-view/masked-view` 0.3.2 (revisión de seguridad hecha; incluida en Expo Go según la doc de SDK 58).
    - Tests: `shine-typewriter-text.test.tsx`, caso nuevo en `typewriter-text.test.tsx`, mock de Reanimated en los dos tests de login. 89 suites, 1222 tests.
  - [x] Prueba del brillo en iPhone: aprobado tal cual (2026-12-05).
- [x] **Fase 3 — inicio y Mis incidencias** (2026-12-05)
  - [x] `src/app/(tabs)/index.tsx`: `PrimaryButton` para «Registrar incidencia», subtítulo `themeColor="brand"`, `max-w-[800px]`; el `paddingBottom` (depende de `BottomTabInset`) sigue en `style`.
  - [x] `src/components/logout-button.tsx`: clases `h-11 w-11 bg-surface shadow-md`; la posición (insets) sigue en `style`; se quita `elevation` inline.
  - [x] `src/app/(tabs)/my-incidents.tsx`: aviso de fallback en `Card`, `ActivityIndicator` con `brand`, «Reintentar» con `variant="secondary"`, estado vacío en `Card` con icono `inbox`.
  - [x] `src/components/incident-list-item.tsx`: tarjeta `bg-surface rounded-card shadow-sm`, título `font-semibold`, chevron; sin `style={{ fontWeight }}`. La fecha pasa a peso medio (como el resto de texto pequeño).
  - [x] Tests: caso de tarjeta en `incident-list-item.test.tsx` y en el estado vacío de `my-incidents-screen.test.tsx`. 89 suites, 1223 tests; lint y typecheck sin errores.
  - [x] Prueba de la usuaria en iPhone: aprobada (2026-12-05).
- [x] **Fase 4 — crear incidencia** (2026-12-05)
  - [x] Nuevo `src/components/inline-notice.tsx` (`InlineNotice`): aviso de error con `bg-danger/10`, icono y contenido extra opcional. Sustituye las cajas grises de error.
  - [x] `src/app/incidents/new.tsx`: tarjetas «Detalles» (título con `TextField`, descripción con `FIELD_CONTAINER_CLASSES` y la categoría en su esquina) y «Fotos»; pie fijo con `bg-surface border-t`; confirmación con check de marca y «Volver» como `PrimaryButton`. `textAlignVertical`, `elevation` y los paddings con insets siguen en `style`.
  - [x] Cambio pedido por la usuaria: categorías en cuadrícula de 3 columnas (`src/components/category-tile.tsx`), con el color de `getCategoryColor` (el mismo del mapa) y un icono por categoría (`src/utils/category-icons.ts`). Al elegir una, la casilla se rellena con el color al 15 % (`getCategoryTintColor`) y aparece un check con rebote (`Animated.spring` de React Native; sin animar con «reducir movimiento»); la hoja se cierra a los 400 ms. El botón de la esquina pasa a rectángulo redondeado con el color clarito, icono y nombre.
  - [x] `src/components/photo-picker.tsx`: estado vacío y recuadro de añadir con borde discontinuo, iconos y carga en color de marca, miniaturas `rounded-control`, hoja `surface`. `PHOTO_TILE_SIZE` sigue en `style`.
  - [x] Tests: `inline-notice`, `category-tile`, `category-icons`, casos nuevos en `category-picker`, `photo-picker` y `category-colors`. 92 suites, 1249 tests; lint y typecheck sin errores.
  - [x] Petición extra de la usuaria: la hoja «Cámara / Galería» pasa a dos casillas con icono en círculo de marca y pista, asa superior, título «Añadir foto» y botón «Cancelar» (`PrimaryButton` secundario). Test nuevo de «Cancelar».
  - [x] Prueba de la usuaria en iPhone: fase aprobada (2026-12-05).
- [x] **Fase 5 — detalle y seguimiento** (2026-12-05) — aprobada parcialmente el 2026-12-06: falta comprobar las fotos.
  - [x] `src/app/incidents/[id].tsx`: visor de fotos arriba, título, `CategoryChip`, resumen, tarjetas «Descripción» y «Seguimiento»; avisos con `InlineNotice`; «no encontrada» en `Card` con icono y `PrimaryButton` «Volver»; error con «Reintentar» secundario; carga con color de marca; `max-w-[800px]`.
  - [x] Nuevo `src/components/category-chip.tsx` (`CategoryChip`), de solo lectura, con icono y color clarito de la categoría (gris neutro sin categoría). Para reutilizar en el mapa.
  - [x] Nuevo `src/utils/color.ts` (`toTintColor`): relleno clarito al 15 %; `getCategoryTintColor` lo reutiliza.
  - [x] `incident-photo-viewer.tsx`: esquinas `rounded-card`, contador «1 / N» al deslizar (con más de una foto) y estado vacío con icono.
  - [x] `incident-tracking-summary.tsx`: `Card`; barra con fondo `bg-element` (antes `bg-gray-200`); aviso de reapertura con fondo clarito y texto del color de «reabierta».
  - [x] `incident-tracking-timeline.tsx`: gris pendiente (`#B0B4BA`) sustituido por `border-muted/40` y `bg-muted/40`; se quita el `font-bold` duplicado.
  - [x] Tests: `category-chip`, `color`, casos nuevos en el visor, el resumen, la línea de tiempo y el detalle; los de segmentos pendientes comprueban la clase. 94 suites, 1261 tests; lint y typecheck sin errores.
  - [x] Prueba de la usuaria en iPhone: aprobada salvo el visor de fotos (2026-12-06).
  - [ ] **Pendiente para otra sesión:** comprobar en el iPhone cómo se ven las fotos del detalle (visor redondeado y contador «1 / N»). No se pudo probar porque el servicio de fotos no funcionaba.
- [x] **Fase 6 — mapa** (2026-12-06, aprobada el 2026-12-08)
  - [x] `src/app/(tabs)/map.tsx`: avisos con `InlineNotice` sobre base `bg-surface shadow-md` (el rojizo translúcido no se leería sobre el mapa); «Reintentar» secundario; carga en píldora de superficie con color de marca; estado vacío en `Card` con icono.
  - [x] `incident-map-filter-bar.tsx`: la usuaria pidió que los filtros no molesten en el mapa. Antigüedad en control segmentado (una píldora, opción elegida `bg-brand`); categorías en chips de superficie con icono y color de la categoría; seleccionadas con relleno clarito y borde de su color; «Todas» seleccionado en `bg-brand`. Sin `style` con colores del tema.
  - [x] Nuevo `src/components/sheet-close-button.tsx` (`SheetCloseButton`): botón redondo «Cerrar» con icono.
  - [x] `incident-map-sheet.tsx` e `incident-map-group-sheet.tsx`: hoja `surface` con asa y sombra, `SheetCloseButton`, `CategoryChip`, avisos con `InlineNotice`, cargas en color de marca; filas del grupo como mini tarjetas `rounded-control bg-element` con chevron; miniatura con radio 14 (`expo-image` no admite clases).
  - [x] `locate-me-button.tsx`: `bg-surface shadow-md` con icono `my-location` de marca (antes «◎»).
  - [x] `incident-cluster-marker.tsx`: `bg-brand` y `text-brand-foreground` (antes `bg-blue-600`). Limitación: con `tracksViewChanges={false}` no cambia de color al pasar a modo oscuro con el mapa abierto. El marcador de incidencia no cambia.
  - [x] Tests: `sheet-close-button` y casos nuevos en filtros, burbuja, botón de ubicación y hojas. 95 suites, 1269 tests; lint y typecheck sin errores.
  - [x] Primera prueba en iPhone (2026-12-06): la ficha y la lista le parecían sosas, y la ficha dejaba ver el mapa por debajo (estaba a `bottom: BottomTabInset` con la tab bar translúcida de iOS y un relleno inferior vacío).
  - [x] Rediseño acordado con la usuaria:
    - Nuevo `src/components/category-frame.tsx` (`CategoryFrame`): recuadro con el borde del color de su categoría y el nombre sobre el borde superior, como texto que corta el borde (`legend="text"`) o como badge (`legend="badge"`). Sustituye al campo de categoría.
    - Nuevo `src/utils/relative-date.ts`: «hoy», «ayer», «hace N días», «hace N semanas» hasta 30 días; después DD/MM/AAAA.
    - `incident-map-sheet.tsx`: tarjeta flotante (márgenes laterales, esquinas redondeadas) encima de la tab bar (`BottomTabInset + zona segura + 16`); `CategoryFrame` con badge; foto interior (alto 170, nueva prop `height` del visor) o cabecera con el color clarito y el icono grande de la categoría; cerrar sobre la foto con `SheetCloseButton variant="overlay"`; estado y fecha relativa. Sin barra de progreso (descartada por la usuaria).
    - `incident-map-group-sheet.tsx`: misma tarjeta flotante; filas con `CategoryFrame` de texto, miniatura o icono de la categoría, estado, fecha relativa y chevron.
  - [x] Tests: `category-frame`, `relative-date`, casos nuevos en las hojas; el de la posición de la ficha comprueba el nuevo `bottom`. 97 suites, 1286 tests; lint y typecheck sin errores.
  - [x] Segunda prueba (2026-12-06): le gusta. Pide cerrar al tocar fuera y el estado sin pastilla.
    - `map.tsx`: capa transparente (`map-sheet-backdrop`, «Cerrar ficha») bajo las fichas que las cierra al tocar fuera. Mientras hay una ficha abierta, el mapa y los filtros no reciben toques.
    - Nuevo `IncidentStatusText` en `incident-status-badge.tsx`: el estado solo como texto en su color; lo usan la ficha y la lista del mapa («En curso · hace 3 días»).
    - Tests nuevos del cierre al tocar fuera (ficha y lista) y de `IncidentStatusText`. 97 suites, 1290 tests; lint y typecheck sin errores.
  - [x] Tercera prueba (2026-12-06): sin fotos, la ficha muestra «Sin imágenes» en un recuadro neutro en vez de la cabecera con la categoría (ya está en el badge del borde). 97 suites, 1290 tests; lint y typecheck sin errores.
  - [x] Cuarta ronda (2026-12-06): las dos fichas se deslizan hacia abajo al cerrarse (`exiting={SlideOutDown}`); sin foto, el botón de cerrar va junto al título en lugar de dentro del recuadro «Sin imágenes». 97 suites, 1291 tests; lint y typecheck sin errores.
  - [x] Quinta ronda (2026-12-08): el botón de cerrar de la ficha va siempre sobre el borde, en la esquina superior derecha, del color de la categoría (frente al badge; nueva prop `topRightAccessory` de `CategoryFrame` y variante `badge` de `SheetCloseButton`). La ficha abierta desde la lista retrasa su entrada `GROUP_SHEET_EXIT_DURATION_MS` (200 ms) para no cruzarse con la salida de la lista. 97 suites, 1296 tests; lint y typecheck sin errores.
  - [x] Sexta ronda (2026-12-08): la ficha daba un «bote» al subir porque, al cargar el detalle, la zona superior pasa de «Cargando fotos» (170 px) a «Sin imágenes» (más baja). Se añade `layout={LinearTransition}` (220 ms) para que el cambio de alto sea suave. 97 suites, 1297 tests; lint y typecheck sin errores.
  - [x] Aprobación final de la fase 6 (2026-12-08).

## Comprobaciones finales (fase 1)

| Comprobación | Comando | Resultado real |
| --- | --- | --- |
| Tests | `pnpm test` | 87 suites, 1209 tests, todos pasan |
| Typecheck | `pnpm tsc --noEmit` | Sin errores |
| Lint | `pnpm expo lint` | Sin errores |

## Confirmación de implementación

- Estado final: fase 1 implementada con verificación pendiente (prueba en iPhone).
- Fecha de revisión: 2026-12-04.
- Resultado entregado: tema con paleta única y variables CSS; componentes base pasados a clases semánticas; nuevo `Card`; `PrimaryButton` con color de marca y variante secundaria.
- Decisiones y desviaciones:
  - `RouteErrorFallback` usaba `bg-black`/`text-white` sueltos: pasa a `PrimaryButton` (no estaba en el plan inicial, pero es un componente base y chocaba con la convención).
  - Los tests de `ThemedText`, `ThemedView`, `app-tabs.web` y el color del botón de `new-incident-screen` comprueban clases en lugar de colores, porque en Jest NativeWind no resuelve `className`.
  - `Colors` conserva sus claves antiguas para no romper los usos de `useTheme()` que se migrarán en las fases 2–6.
- Limitaciones y pendientes: el modo oscuro funciona en el iPhone (confirmado por la usuaria). Botón de ubicación confirmado; la usuaria tiene un comentario menor sobre él para el final de la sesión.
