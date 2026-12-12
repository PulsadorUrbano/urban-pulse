# 03-12-26 — Bug: Gestión del foco en diálogos y respaldo/pruebas del zoom continuo

- Desarrollador responsable: Alewuito.
- Asistente de IA: Antigravity.
- Modelo de IA: Gemini (`gemini-4-neon-high`).

- Feature afectada: `02-12-26-mejorar-interfaz-web`.
- Rama: `fix/foco-dialogos-y-zoom-continuo`.
- Última actualización: 2026-12-03.
- Estado: Corregido y verificado.
- Origen: revisión post-entrega de la PR #245 (`artina09`).

## Síntoma observado

1. En los diálogos modales (`LogoutModal`, `TechnicalConsole` y lightbox de `IncidentGallery`), al abrir el modal el foco permanecía en la página de fondo, `Tab` y `Shift+Tab` permitían salir a controles ocultos tras el telón y al cerrar el foco no volvía al elemento disparador (en particular, en `AppHeader` el elemento del menú desplegable se desmontaba antes de abrir `LogoutModal`).
2. En el mapa Leaflet (`useIncidentMapCanvas` + `attachSmoothWheelZoom`), se desactivaba `scrollWheelZoom: false` al instanciar el mapa; si faltaba cualquiera de los métodos internos de Leaflet (`_stop`, `_moveStart`, `_move`, `_moveEnd`), `attachSmoothWheelZoom` devolvía una función vacía sin reactivar el zoom nativo de rueda, dejando el mapa sin zoom con rueda. Además, `smooth-wheel-zoom.ts` y `use-dialog-dismiss.ts` no tenían pruebas unitarias dedicadas.

## Diagnóstico

- Archivo y línea donde está la causa real:
  - `frontend-web/src/hooks/use-dialog-dismiss.ts` (solo escuchaba `Escape` y bloqueaba `document.body.style.overflow`, sin gestión de foco inicial, trampa `Tab`/`Shift+Tab` ni restauración al cerrar).
  - `frontend-web/src/components/logout-modal.tsx`, `frontend-web/src/components/technical-console.tsx`, `frontend-web/src/components/incident-gallery.tsx` y `frontend-web/src/components/app-header.tsx` (sin refs de contenedor/foco inicial ni devolución previa del foco al disparador persistente del menú).
  - `frontend-web/src/utils/smooth-wheel-zoom.ts` línea 45 (`if (!isSmoothZoomMap(map)) return () => {};` sin activar `map.scrollWheelZoom?.enable()`, e importación en tiempo de ejecución `import * as L from 'leaflet'` innecesaria para un módulo que solo usa tipos).
- Causa: los atributos `role="dialog"` y `aria-modal="true"` solo aportan semántica ARIA y no implementan trampa ni restauración de foco; por otro lado, el guard de seguridad en `attachSmoothWheelZoom` omitía habilitar el manejador nativo `scrollWheelZoom` como alternativa.
- Alcance del fallo: afecta a los tres diálogos modales del panel web (`LogoutModal`, `TechnicalConsole`, `IncidentGallery`), al menú de perfil en `AppHeader` y al zoom con rueda del mapa en `IncidentMapPanel`.
- Si el fallo está en el backend: no aplica; ambos puntos son exclusivamente de `frontend-web/`.

## Corrección aplicada

- Ampliar `useDialogDismiss(isOpen, onClose, options?)` con `containerRef` e `initialFocusRef`: al abrir mueve el foco al botón inicial indicado (o al primer control focusable habilitado, o al contenedor), atrapa `Tab` y `Shift+Tab` dentro del contenedor (y recupera el foco si saliera fuera), cierra con `Escape` previniendo el evento y restaura el foco al disparador original al cerrar/desmontar si sigue conectado al DOM.
- Conectar `containerRef` (`tabIndex={-1}`) e `initialFocusRef` en `LogoutModal` (botón «Permanecer en la sesión»), `TechnicalConsole` (botón «Cerrar consola») e `IncidentGallery` (botón «Cerrar vista ampliada»). En `AppHeader`, devolver el foco al botón persistente del menú de perfil al pulsar `Escape` o antes de desmontar el desplegable para abrir `LogoutModal`.
- En `smooth-wheel-zoom.ts`: cambiar a `import type * as L from 'leaflet'`, activar `map.scrollWheelZoom.enable()` como respaldo nativo cuando falte algún método interno esperado (desactivándolo al limpiar), y desactivar `scrollWheelZoom` cuando el modo continuo está activo.
- Añadir pruebas unitarias dedicadas en `src/__tests__/hooks/use-dialog-dismiss.test.ts`, `src/__tests__/components/dialog-focus.test.tsx` y `src/__tests__/utils/smooth-wheel-zoom.test.ts`.

## Archivos tocados

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| modificar | `frontend-web/src/hooks/use-dialog-dismiss.ts` | Ciclo completo de foco (entrada, trampa `Tab`/`Shift+Tab`, retorno) además de `Escape` y bloqueo de scroll |
| modificar | `frontend-web/src/components/logout-modal.tsx` | Vincular `dialogRef` y `cancelButtonRef` a `useDialogDismiss` |
| modificar | `frontend-web/src/components/technical-console.tsx` | Vincular `dialogRef` y `closeButtonRef` a `useDialogDismiss` |
| modificar | `frontend-web/src/components/incident-gallery.tsx` | Vincular `dialogRef` y `closeButtonRef` del lightbox a `useDialogDismiss` |
| modificar | `frontend-web/src/components/app-header.tsx` | Conservar ancla de foco en el botón del menú antes de abrir `LogoutModal` o cerrar con `Escape` |
| modificar | `frontend-web/src/utils/smooth-wheel-zoom.ts` | Respaldo a `map.scrollWheelZoom.enable()` si faltan métodos internos e `import type` de Leaflet |
| crear | `frontend-web/src/__tests__/hooks/use-dialog-dismiss.test.ts` | Pruebas unitarias de foco inicial, trampa `Tab`/`Shift+Tab`, `Escape`, scroll lock y restauración de foco |
| crear | `frontend-web/src/__tests__/components/dialog-focus.test.tsx` | Pruebas de integración ligera de `LogoutModal`, `TechnicalConsole` e `IncidentGallery` con `useDialogDismiss` |
| crear | `frontend-web/src/__tests__/utils/smooth-wheel-zoom.test.ts` | Pruebas de límites min/max, normalización y acumulación de rueda, anclaje al cursor, cancelación, limpieza y respaldo nativo |

## Verificación

- [x] Reproducir el fallo antes del cambio y registrar el resultado: inspección directa de `use-dialog-dismiss.ts` (sin gestión de foco ni tests) y `smooth-wheel-zoom.ts` (retorno vacío sin reactivar `scrollWheelZoom` y 0 tests dedicados).
- [x] Aplicar la corrección.
- [x] Confirmar que el síntoma ya no ocurre: `npm run test` ejecuta las 19 pruebas nuevas (6 en `use-dialog-dismiss.test.ts`, 3 en `dialog-focus.test.tsx`, 10 en `smooth-wheel-zoom.test.ts`), total 28 archivos / 285 pruebas en verde.
- [x] `npm run lint` y `npx tsc --noEmit` sin errores nuevos.
- [x] Tests en `src/__tests__/<ruta-que-refleja-src>/` creados y pasando, más `npm run build` en verde.

## Confirmación

- Estado final: Corregido y verificado.
- Fecha de revisión: 2026-12-03.
- Evidencia de que no reaparece: `npm run typecheck` (exit 0), `npm run lint` (exit 0), `npm run test` (28 archivos, 285 pruebas pasadas, 0 fallos) y `npm run build` (exit 0, 1956 módulos transformados).
- Limitaciones y pendientes: ninguna; listo para revisión e integración en `dev`.
