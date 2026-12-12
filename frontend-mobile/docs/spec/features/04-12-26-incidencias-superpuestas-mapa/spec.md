# 2026-12-04 — Especificación: lista de incidencias superpuestas en el mapa

- Desarrollador responsable: Sofía Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA que creó la especificación: Claude Opus 5.5 (`claude-opus-5-5`).

- Rama: `fix/mapa-superpuestas-y-categoria`.
- Última actualización: 2026-12-04.
- Estado: implementado y verificado.
- Plan: [Plan de implementación](./plan.md#confirmación-de-implementación).
- Referencias: petición de la usuaria (04-12-26); [mejoras del mapa móvil](../26-11-30-mejoras-mapa-mobile/).

## Objetivo y decisiones vigentes

Si varias incidencias propias están en el mismo punto (o tan cerca que el zoom no las separa), su burbuja no se puede abrir: al pulsarla el mapa intenta acercarse y nunca se separan. Se quiere que, en ese caso, se abra una hoja con la lista de esas incidencias y, al elegir una, su hoja de detalle habitual.

- Alcance confirmado: lista de incidencias del cluster con título, estado, categoría y miniatura de la primera foto a la derecha (si tiene). Al pulsar una fila se abre la hoja de una incidencia de siempre.
- Decisiones confirmadas: la lista solo se abre si el zoom no puede separar el cluster (zoom de expansión ≥ 20, el máximo del índice, o no mayor que el zoom actual). Si el zoom sí lo separa, se sigue acercando como antes.
- Suposiciones por validar: ninguna.
- Fuera de alcance: incidencias ajenas, cambios en el backend y en el frontend web.

## Contexto verificado

- Implementación actual: `src/components/incident-map.tsx` agrupa con supercluster (`src/utils/map/incident-clusters.ts`, `MAX_ZOOM` 20) y al pulsar un cluster anima al zoom de expansión.
- Contratos y referencias del dominio: el listado (`GET /incidents`, PR #224) no trae fotos; el detalle (`GET /incidents/:id`) sí.
- Configuración y dependencias disponibles: `supercluster` 9 (`getLeaves`), `expo-image`, `react-native-reanimated`; sin dependencias nuevas.
- Diferencia entre estado actual y propuesto: un cluster que no se separa abre una lista en vez de acercar.

## Contrato de datos (backend real + mock)

### Backend real (consumo)

| Método y ruta | Entrada y formato | Respuesta correcta | Referencia |
| --- | --- | --- | --- |
| `GET /incidents/:id` | Sin cuerpo; `Authorization: Bearer` | 200 con el detalle, incluidas `images` | Ya consumido por `fetchIncidentById` |

- Identidad y permisos: las mismas del detalle; las miniaturas se descartan si cambia la cuenta o el grupo.
- Si el backend no responde: `fetchIncidentById` ya cae al mock. Si un detalle falla, esa fila queda sin miniatura.

### Mock (json-server / db.json)

Sin cambios: se reutiliza el detalle mock existente.

## Contrato de UI y navegación

- Pantallas/rutas afectadas en `src/app/`: `(tabs)/map.tsx`.
- Ubicación: hoja inferior sobre el mapa, igual que la hoja de una incidencia.
- Componentes nuevos vs. reutilizados: nuevo `IncidentMapGroupSheet`; se reutilizan `IncidentStatusBadge`, `ThemedText`/`ThemedView` e `IncidentMapSheet`.
- Estados explícitos de carga/error: indicador por fila mientras cargan las miniaturas; sin foto o con fallo, la fila se muestra sin miniatura.

## Tipos y datos mock

| Tipo nuevo o reutilizado | Campos y tipos | Relaciones, nulabilidad y valores iniciales |
| --- | --- | --- |
| `MapIncident` (reutilizado) | Sin cambios | Filas de la lista |
| `IncidentThumbnailUrlById` (nuevo, en el hook) | `Record<string, string \| null>` | `null` = sin foto o fallo al cargar |

- Estrategia de medios: URLs de las fotos ya guardadas en el detalle.
- Almacenamiento de esta fase: solo lectura.

## Diseño mínimo

- `getClusterIncidents` y `shouldListClusterIncidents` en `src/utils/map/incident-clusters.ts`.
- `IncidentMap` recibe `onSelectIncidentGroup` y lo llama cuando corresponde.
- `useIncidentGroupThumbnails` pide los detalles con `runWithConcurrency` (4 a la vez) y descarta respuestas de otro grupo o cuenta.
- `IncidentMapGroupSheet` usa `FlatList` con altura máxima.
- La pantalla del mapa guarda el grupo seleccionado y lo cierra si un filtro deja fuera alguna de sus incidencias.

## Criterios de aceptación

1. Pulsar un cluster que el zoom no separa abre la lista con todas sus incidencias, sin mover la cámara.
2. Pulsar un cluster que el zoom sí separa sigue acercando el mapa y no abre la lista.
3. Cada fila muestra título, estado y categoría (o «Sin categoría») y la miniatura de la primera foto si existe; sin foto o con fallo, no hay miniatura y el resto se muestra.
4. Elegir una fila cierra la lista y abre la hoja de esa incidencia.
5. Cambiar de grupo o de cuenta no muestra miniaturas anteriores; un filtro que excluye alguna incidencia del grupo cierra la lista.

## Estrategia de verificación

Tests en `src/__tests__/utils/map/incident-clusters.test.ts`, `src/__tests__/components/incident-map.test.tsx`, `src/__tests__/components/incident-map-group-sheet.test.tsx`, `src/__tests__/hooks/use-incident-group-thumbnails.test.ts` y `src/__tests__/app/tabs/map-screen.test.tsx`. Prueba manual en iPhone con dos incidencias creadas desde el mismo sitio.
