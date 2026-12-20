# 2026-12-04 — Rediseño de la interfaz móvil

Rama: `feature/redisenar-interfaz-mobile` (desde `fix/mapa-superpuestas-y-categoria`, PR #287). Sin commits todavía.
Spec y plan: `spec/features/04-12-26-redisenar-interfaz-mobile/`.

## Tareas

- [x] Fase 1 — tema y componentes base (convención NativeWind).
  - [x] Paleta única `src/constants/palette.js` → variables CSS en `tailwind.config.js` → clases semánticas (`bg-surface`, `text-muted`, `bg-brand`…).
  - [x] `Colors` construido desde la paleta.
  - [x] `ThemedText`, `ThemedView` y `PrimaryButton` (con `variant`) con clases; nuevo `Card`.
  - [x] `FallbackNoticeCard`, `RouteErrorFallback`, `IncidentStatusBadge` y `AppTabs` adaptados.
  - [x] Tests (87 suites, 1209 tests), lint y typecheck.
  - [x] Prueba de la usuaria en iPhone: bien en claro y oscuro, salvo el botón de ubicación de «Crear incidencia», que seguía negro fijo.
  - [x] `LocationToggle` con clases del tema (activada `bg-brand`, apagada `bg-element`).
  - [x] Confirmación de la usuaria del botón de ubicación.
- [x] Fase 2 — acceso (2026-12-05).
  - [x] Nuevo `TextField` (campo base) y `PasswordInput` con el mismo aspecto.
  - [x] Login y registro: formulario en `Card`, enlaces en color de marca, `max-w-[800px]` en vez de `style`.
  - [x] `PasswordStrengthMeter` con barra de progreso por nivel; `CountryCodePicker` con aspecto de campo y hoja `surface`.
  - [x] Tests (88 suites, 1217 tests), lint y typecheck.
  - [x] Prueba de la usuaria en iPhone: le encanta.
  - [x] Extra pedido: «UrbanPulse» del login con typewriter y brillo diagonal en bucle (`ShineTypewriterText`).
    - [x] Dependencia aprobada por la usuaria y revisada: `@react-native-masked-view/masked-view` 0.3.2 (incluida en Expo Go, sin postinstall; ya estaba como dependencia de expo-router).
    - [x] `TypewriterText` con `onTypingComplete`.
    - [x] Tests (89 suites, 1222 tests), lint y typecheck.
    - [x] Prueba de la usuaria en iPhone: aprobado tal cual.
- [x] Fase 3 — inicio y Mis incidencias (2026-12-05).
  - [x] Inicio: «Registrar incidencia» con `PrimaryButton`, subtítulo en color de marca, `max-w-[800px]`; saludo typewriter intacto.
  - [x] `LogoutButton`: `bg-surface shadow-md`, tamaño con `h-11 w-11`.
  - [x] Mis incidencias: aviso en `Card`, carga con color de marca, «Reintentar» secundario, estado vacío en `Card` con icono.
  - [x] `IncidentListItem`: tarjeta con título en negrita, fecha secundaria y chevron.
  - [x] Tests (89 suites, 1223 tests), lint y typecheck.
  - [x] Prueba de la usuaria en iPhone: aprobada.
- [x] Fase 4 — crear incidencia (2026-12-05).
  - [x] `InlineNotice` para los avisos de error.
  - [x] Formulario en tarjetas «Detalles» y «Fotos»; pie fijo con fondo y línea superior; confirmación con check.
  - [x] Categorías en cuadrícula de 3 columnas con color del mapa, icono, relleno clarito y check animado (petición de la usuaria).
  - [x] Selector de fotos con borde discontinuo y color de marca.
  - [x] Tests (92 suites, 1249 tests), lint y typecheck.
  - [x] Hoja «Cámara / Galería» rediseñada con casillas, asa y «Cancelar» (petición extra).
  - [x] Prueba de la usuaria en iPhone: aprobada.
- [x] Fase 5 — detalle y seguimiento (2026-12-05); aprobada parcialmente el 2026-12-06.
  - [x] Detalle en tarjetas, con chip de categoría, avisos `InlineNotice` y botones del tema.
  - [x] Visor de fotos redondeado con contador; resumen en `Card`; gris pendiente de la línea de tiempo con clases del tema.
  - [x] Tests (94 suites, 1261 tests), lint y typecheck.
  - [x] Prueba de la usuaria en iPhone: aprobada salvo las fotos.
  - [ ] Comprobar las fotos del detalle en otra sesión (ver «Pendiente para otra sesión»).
- [x] Fase 6 — mapa (2026-12-06), aprobada el 2026-12-08.
  - [x] Filtros más discretos y bonitos: antigüedad segmentada y chips de categoría con icono y color.
  - [x] Hojas del mapa con asa, botón de cerrar redondo, chip de categoría y avisos `InlineNotice`.
  - [x] Botón de ubicación con icono de marca; burbuja de grupo con color de marca; avisos y carga sobre base opaca.
  - [x] Tests (95 suites, 1269 tests), lint y typecheck.
  - [x] Primera prueba: ficha y lista sosas; la ficha dejaba ver el mapa por debajo.
  - [x] Rediseño: tarjetas flotantes encima de la tab bar; borde del color de la categoría con su nombre sobre el borde (badge en la ficha, texto en la lista); foto o cabecera de categoría; fecha relativa hasta 1 mes. Tests (97 suites, 1286 tests), lint y typecheck.
  - [x] Segunda prueba: le gusta. Añadido: cerrar al tocar fuera y estado solo como texto en su color. Tests (97 suites, 1290 tests), lint y typecheck.
  - [x] Tercera prueba: sin fotos, «Sin imágenes» en vez de la cabecera de categoría.
  - [x] Cuarta ronda: animación de salida hacia abajo y cerrar junto al título cuando no hay foto.
  - [x] Quinta ronda: cerrar sobre el borde en la esquina superior derecha; la ficha abierta desde la lista entra cuando la lista ha terminado de bajar.
  - [x] Sexta ronda: sin «bote» al subir la ficha (transición de layout al cambiar el alto de la zona de fotos).
  - [x] Aprobación final de la fase 6 (2026-12-08).

## Pendiente para el final de la sesión

- [x] Botón de ubicación (`LocationToggle`): transición de 200 ms al cambiar de estado (fundido del fondo de marca y la línea se dibuja o se recoge desde el centro; inmediata con «reducir movimiento») y línea de tachado más fina (3 → 2 px). 97 suites, 1300 tests; lint y typecheck sin errores.

## Pendiente para otra sesión

- [ ] Comprobar en el iPhone cómo se ven las fotos en el detalle de una incidencia: visor con esquinas redondeadas, contador «1 / N» al deslizar con varias fotos y paso entre páginas. A 2026-12-06 el servicio de fotos no funciona, así que la usuaria no pudo probarlo.

## Siguiente funcionalidad: modo zen del mapa (decidido el 2026-12-06)

Se hará después de cerrar la fase 6, como funcionalidad propia con su spec.

- [x] Botón para activar o desactivar el modo zen junto a los filtros del mapa; el estado se guarda entre aperturas de la app (`expo-secure-store`).
- [x] En modo zen se ocultan los filtros y los avisos; quedan un circulito flotante y el botón de centrar en mi ubicación (la usuaria quiere conservarlo).
- [x] Mantener pulsado el circulito abre una rueda: ↑ Categoría, ← Antigüedad, ↓ Limpiar filtros, → Salir del modo zen. La opción hacia la que se desliza el dedo crece; al soltar se elige.
- [x] Al elegir Categoría o Antigüedad aparece una barra vertical a la derecha (≈75 % de la altura). Es estática: se queda visible y se usa con el mismo gesto (mantener, deslizar, soltar). Se quita con «Limpiar filtros» de la rueda.
- [x] En modo zen solo se puede elegir **una** categoría; en modo normal, varias (como ahora).
- [x] Vibración suave al pasar por cada opción: `expo-haptics` aprobada por la usuaria (pendiente de la revisión de seguridad e instalar con `pnpm expo install`).
- [x] Alternativa accesible: acciones de accesibilidad en el circulito para VoiceOver.
- [x] Requiere `GestureHandlerRootView` en el layout raíz.

### Modo zen — progreso (2026-12-08)

- [x] Plan aprobado; spec y plan en `docs/spec/features/08-12-26-modo-zen-mapa/`.
- [x] `expo-haptics` 58.0.8 revisada e instalada con `pnpm expo install`.
- [x] Entrega 1 implementada: botón zen guardado entre aperturas, filtros y aviso ocultos en modo zen, circulito con acciones de VoiceOver. 101 suites, 1333 tests; lint y typecheck sin errores.
- [x] Entrega 1: probada en iPhone y aprobada (circulito encima del botón de ubicación, mismo tamaño; un toque muestra una pista).
- [x] Entrega 2: rueda en abanico alrededor del circulito, con el nombre junto a la opción señalada (103 suites, 1359 tests); aprobada en iPhone (2026-12-08).
- [x] Entrega 3: barra lateral (105 suites, 1375 tests; lint y typecheck sin errores); aprobada en iPhone (2026-12-08).
- [x] Modo zen terminado y aprobado (2026-12-08). Sin commits todavía.

