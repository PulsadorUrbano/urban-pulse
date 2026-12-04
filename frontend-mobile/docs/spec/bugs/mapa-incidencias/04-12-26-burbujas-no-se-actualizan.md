# 2026-12-04 — Bug: burbujas del mapa que no se actualizan y quedan tapadas por «mi ubicación»

- Feature afectada: mapa de incidencias (`26-11-26-mapa-incidencias`, `26-11-30-mejoras-mapa-mobile`).
- Rama: `fix/mapa-superpuestas-y-categoria`.
- Última actualización: 2026-12-04.
- Estado: Corregido y verificado.
- Origen: reporte de la usuaria (Expo Go en iPhone, backend real).

## Síntoma observado

1. Al filtrar por categoría o antigüedad, las burbujas agrupadas no cambiaban: seguían visibles o con el número antiguo, aunque se moviera el mapa.
2. Tras crear una incidencia y volver al mapa, la burbuja donde caía no se actualizaba.
3. Una vez arreglado lo anterior: si la usuaria está encima de sus incidencias, el punto azul de «mi ubicación» tapa las burbujas y no se ve el número.

## Diagnóstico

- `src/components/incident-map.tsx`: la `key` de la burbuja era solo `cluster-${item.id}`. El `cluster_id` de supercluster no depende del número de incidencias, así que una burbuja con otro contenido podía reutilizar el mismo marcador nativo, que no se vuelve a dibujar (`tracksViewChanges={false}`).
- La lógica JS (filtros, recarga al recuperar el foco, recálculo de clusters) ya era correcta; el fallo estaba en el redibujado del marcador nativo.
- El punto de ubicación: en Apple Maps la anotación del usuario se dibuja por encima de los marcadores con prioridad por defecto.
- Alcance: solo la pantalla del mapa (`src/app/(tabs)/map.tsx`).

## Corrección aplicada

- La `key` de la burbuja incluye número de incidencias y coordenadas, para forzar un montaje nuevo cuando cambia su contenido.
- `zIndex` 1000 en las burbujas y 999 en los marcadores sueltos. En iOS `react-native-maps` lo traduce a `zPosition` y `zPriority` de la anotación, quedando por encima del punto de ubicación.

## Archivos tocados

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| modificar | `src/components/incident-map.tsx` | `key` de la burbuja con número y posición |
| modificar | `src/components/incident-cluster-marker.tsx` | `zIndex` de la burbuja |
| modificar | `src/components/incident-map-marker.tsx` | `zIndex` del marcador suelto |
| modificar | `src/__tests__/components/incident-map.test.tsx` | El marcador de la burbuja se vuelve a montar al cambiar el número |
| modificar | `src/__tests__/components/incident-cluster-marker.test.tsx` | `zIndex` 1000 |
| modificar | `src/__tests__/components/incident-map-marker.test.tsx` | `zIndex` 999 |

## Verificación

- [x] Reproducir el fallo antes del cambio: reportado por la usuaria en iPhone (Expo Go, backend real).
- [x] Aplicar la corrección.
- [x] Confirmar que el síntoma ya no ocurre: la usuaria confirma en iPhone que las burbujas se filtran y se actualizan en tiempo real y que ya no quedan tapadas por el punto de ubicación.
- [x] `pnpm expo lint` y `pnpm tsc --noEmit` sin errores.
- [x] `pnpm test --ci`: 83 suites, 1176 tests en verde.
- [x] Tests en `src/__tests__/components/`.

## Confirmación

- Estado final: Corregido y verificado.
- Fecha de revisión: 2026-12-04.
- Evidencia de que no reaparece: prueba manual de la usuaria en iPhone y tests de los marcadores.
- Limitaciones y pendientes: el test de remontaje también pasa sin el cambio de `key` (en Jest el `cluster_id` cambia al variar el número de puntos), así que no demuestra por sí solo el arreglo; la evidencia es la prueba manual. No probado en Android.
