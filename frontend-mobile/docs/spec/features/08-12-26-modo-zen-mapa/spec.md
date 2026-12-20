# 2026-12-08 — Especificación: modo zen del mapa

- Desarrollador responsable: Sofía Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA que creó la especificación: Claude Opus 5.5 (`claude-opus-5-5`).

- Rama: `feature/redisenar-interfaz-mobile`.
- Última actualización: 2026-12-08.
- Estado: implementada y aprobada (2026-12-08), en tres entregas con prueba en iPhone entre ellas.
- Plan: [Plan de implementación](./plan.md#confirmación-de-implementación).
- Referencias: decisiones del 2026-12-06 y plan aprobado el 2026-12-08 (nota de sesión `docs/2026-12-04-002-redisenar-interfaz-mobile.md`).

## Objetivo y decisiones vigentes

Un modo del mapa sin controles a la vista: la ciudadana ve el mapa limpio y filtra con gestos (mantener pulsado, deslizar y soltar), como el selector radial de un videojuego.

- Alcance confirmado:
  - Botón para activar/desactivar el modo zen al final de la fila de antigüedad (icono `self-improvement`). El estado se guarda entre aperturas de la app (`expo-secure-store`); los filtros no se guardan.
  - En modo zen se ocultan los chips de filtros y el aviso de fallback del backend. Se mantienen el botón de mi ubicación, el indicador de carga y el error con «Reintentar».
  - Circulito flotante en la columna derecha, justo encima del botón de mi ubicación y de su mismo tamaño. Al mantenerlo pulsado se oscurece el mapa y aparece una rueda en abanico alrededor del propio circulito, hacia arriba y a la izquierda (cambio del 2026-12-08: en el centro costaba deslizar y a la derecha no hay sitio): ↑ Categoría, Antigüedad, Limpiar filtros, ← Salir del modo zen. La opción se elige por el ángulo del dedo desde el punto de inicio; la señalada crece y vibra. Soltar dentro de la zona muerta no hace nada.
  - Al elegir Categoría o Antigüedad aparece una barra vertical fija a la derecha (≈75 % del alto, sin tapar el botón de ubicación) con las categorías (icono y color) o las 4 antigüedades. Se usa con el mismo gesto (mantener, deslizar, soltar) y también con un toque. «Limpiar filtros» la quita.
  - En modo zen solo se puede elegir una categoría (elegir otra la sustituye); en modo normal, varias.
  - Al entrar en modo zen con varias categorías elegidas se conserva solo la primera. Al salir se mantienen los filtros.
  - Vibración (`expo-haptics`) al cambiar la opción señalada.
  - Accesibilidad: acciones de VoiceOver en el circulito; con «reducir movimiento» no se anima.
- Decisiones confirmadas: `expo-haptics` aprobada por la usuaria (revisión de seguridad hecha el 2026-12-08: paquete oficial de Expo, 58.0.8, sin dependencias ni scripts de instalación).
- Suposiciones por validar: ninguna.
- Fuera de alcance: persistir los filtros; cambios en el backend o en el mock.

## Contexto verificado

- Implementación actual: `src/app/(tabs)/map.tsx` con `IncidentMapFilterBar` (antigüedad y chips de categoría) y `useIncidentMapFilters` (filtros en memoria).
- Dependencias: Expo SDK 58, `react-native-gesture-handler` 3.3 (API de hooks, `usePanGesture` con `activateAfterLongPress`), Reanimated 4.7.1, `expo-secure-store` 58, `expo-haptics` 58.0.8.
- Diferencia: hoy no existe `GestureHandlerRootView` en el layout raíz; hay que añadirlo.

## Contrato de datos (backend real + mock)

No consume ni simula endpoints: es una preferencia local de interfaz y un filtrado en cliente sobre las incidencias ya cargadas.

## Contrato de UI y navegación

- Pantallas: `src/app/(tabs)/map.tsx`; `src/app/_layout.tsx` (solo envoltorio de gestos).
- Componentes nuevos: `ZenModeToggle`, `ZenFilterTrigger` (circulito y rueda), `ZenFilterBar`.
- Reutilizados: `IncidentMapFilterBar`, `LocateMeButton`, iconos y colores de categoría.

## Tipos y datos mock

- Nuevos tipos locales: opción de la rueda (`'category' | 'age' | 'clear' | 'exit'`) y tipo de barra activa (`'category' | 'age' | null`). Sin entidades nuevas ni cambios en `db.json`.

## Diseño mínimo

- `src/services/map-preferences.service.ts`: lee y guarda el modo zen en SecureStore; ante un fallo devuelve el valor por defecto (desactivado) sin lanzar.
- `src/hooks/use-map-zen-mode.ts`: estado del modo zen con carga inicial y guardado.
- `src/utils/map/radial-selection.ts`: funciones puras para la dirección del dedo y el elemento de la barra bajo el dedo.
- `useIncidentMapFilters`: nueva `selectSingleCategory`.

## Criterios de aceptación

1. Activar el modo zen oculta los chips y el aviso de fallback y muestra el circulito; desactivarlo los devuelve.
2. Cerrar y abrir la app conserva el modo; si el almacén falla, el mapa arranca en modo normal.
3. La rueda elige la opción según la dirección; la zona muerta no elige nada.
4. La barra filtra por una sola categoría o por antigüedad; «Limpiar filtros» quita los filtros y la barra.
5. Las acciones de VoiceOver del circulito hacen lo mismo que la rueda.
6. Lint, typecheck y tests sin errores.

## Estrategia de verificación

Tests unitarios de las funciones puras, el servicio, el hook, la selección de una categoría, las acciones de accesibilidad, los toques en la barra y la pantalla del mapa en ambos modos. El arrastre se comprueba en el iPhone.
