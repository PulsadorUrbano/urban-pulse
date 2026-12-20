# 2026-12-08 — Plan de implementación: modo zen del mapa

- Objetivo: el definido en la [especificación](./spec.md).
- Arquitectura: servicio de preferencias (SecureStore) + hook; funciones puras de selección radial; componentes `ZenModeToggle`, `ZenFilterTrigger` y `ZenFilterBar`; `GestureHandlerRootView` en el layout raíz.
- Herramientas: Expo SDK 58, gesture-handler 3.3, Reanimated 4.7.1, `expo-secure-store`, `expo-haptics` 58.0.8.
- Especificación: [Contrato y criterios](./spec.md).
- Rama: `feature/redisenar-interfaz-mobile`.
- Estado: completado; las tres entregas aprobadas el 2026-12-08.

## Restricciones particulares

- Estilos con NativeWind (clases semánticas); `Animated.View` con StyleSheet.
- Sin commits ni push salvo petición expresa.

## Checklist

- [x] Revisión de seguridad e instalación de `expo-haptics` (`pnpm expo install`, 58.0.8).
- [x] **Entrega 1** — base del modo zen
  - [x] `GestureHandlerRootView` en `src/app/_layout.tsx`.
  - [x] `map-preferences.service.ts` + tests.
  - [x] `use-map-zen-mode.ts` + tests.
  - [x] `selectSingleCategory` en `useIncidentMapFilters` + tests.
  - [x] `ZenModeToggle` en la barra de filtros + tests.
  - [x] Mapa en modo zen: ocultar chips y aviso de fallback, mostrar el circulito (sin rueda) + tests.
  - [x] También `clearFilters` en `useIncidentMapFilters` y acciones de VoiceOver del circulito (`ZenFilterTrigger`). Provisional: mantener pulsado el circulito sale del modo zen hasta que llegue la rueda.
  - [x] Verificación: 101 suites, 1333 tests; lint y typecheck sin errores.
  - [x] Ajustes tras la primera prueba (2026-12-08): el circulito va justo encima del botón de mi ubicación (columna derecha); un toque muestra 2 s la pista «Mantén pulsado para filtrar» (y la anuncia a VoiceOver). 101 suites, 1336 tests.
  - [x] Círculo del mismo tamaño que el botón de mi ubicación (48 dp).
  - [x] Prueba en iPhone y aprobación (2026-12-08).
- [x] **Entrega 2** — rueda radial (gesto, crecimiento, vibración, acciones de VoiceOver).
  - [x] `utils/map/radial-selection.ts`: `getWheelOptionForTranslation` (eje dominante, zona muerta de 28 pt) + tests.
  - [x] `ZenFilterWheel`: velo oscuro, 4 opciones en cruz; la señalada crece (×1,25, muelle; sin animar con «reducir movimiento») y se rellena de marca + tests.
  - [x] `ZenFilterTrigger`: `usePanGesture` con `activateAfterLongPress` 300 ms y `runOnJS`; vibración ligera al abrir y de selección al cambiar de opción; al soltar elige (zona muerta o cancelado: nada). Se quita la salida provisional con pulsación larga. Tests con `createGestureController`.
  - [x] Mapa: estado de la rueda y rueda pintada bajo la columna de controles.
  - [x] Jest: `react-native-gesture-handler/jestSetup.js` en `setupFiles`; mock global de `expo-haptics`; los mocks de Reanimated de los tests del mapa añaden `createAnimatedComponent`, `isSharedValue`, `FadeIn` y `FadeOut`.
  - [x] Verificación: 103 suites, 1353 tests; lint y typecheck sin errores.
  - [x] Cambio tras la primera prueba (2026-12-08): la rueda sale en abanico de un cuarto de círculo alrededor del propio circulito, hacia arriba y a la izquierda (↑ categoría 90°, antigüedad 120°, limpiar 150°, ← salir 180°; radio 125 pt), porque en el centro de la pantalla costaba deslizar y a la derecha no hay sitio. Se elige la opción más cercana en ángulo (±30°); hacia la derecha o abajo no se señala nada. El nombre de la opción señalada va en una píldora por fuera del abanico («Desliza hacia una opción» si no hay ninguna). La rueda se ancla al centro del circulito (`LOCATE_ME_BUTTON_SIZE` exportado). 103 suites, 1358 tests.
  - [x] Segundo cambio (2026-12-08): el nombre de la opción señalada aparece pegado a ella (encima de categoría; a la izquierda de antigüedad, limpiar y salir) en vez de en una posición fija; la pista «Desliza hacia una opción» sigue en la diagonal. 103 suites, 1359 tests.
  - [x] Prueba en iPhone y aprobación (2026-12-08).
- [x] **Entrega 3** — barra lateral (gesto, toques, una sola categoría).
  - [x] `getBarItemIndexForPosition` en `radial-selection.ts` (el alto de la barra se reparte a partes iguales) + tests.
  - [x] `utils/map/zen-filter-bar-items.ts`: elementos de categorías («Todas las categorías» + una por categoría, con icono y color) y de antigüedad (Todas, 7 d, 30 d, 90 d) + tests.
  - [x] `ZenFilterBar`: barra vertical `bg-surface` de 56 dp; toque o mantener 300 ms, deslizar en vertical y soltar; el elemento señalado crece y su nombre aparece a su izquierda; vibración al activar y al cambiar; el toque que llega al soltar tras el gesto se ignora + tests con `createGestureController`.
  - [x] Mapa: la barra va a la derecha (`right-3`, mismo eje que el circulito), desde la zona segura superior hasta justo encima del circulito; categoría → `selectSingleCategory`, antigüedad → `setAge`; «Limpiar filtros» y «Salir» la quitan; se oculta con una hoja abierta + tests.
  - [x] Verificación: 105 suites, 1375 tests; lint y typecheck sin errores.
  - [x] Prueba en iPhone y aprobación (2026-12-08).

## Confirmación de implementación

Implementación completa y aprobada por la usuaria en iPhone el 2026-12-08 (entregas 1, 2 y 3). Verificación final: 105 suites, 1375 tests; lint y typecheck sin errores. Sin commits todavía.
