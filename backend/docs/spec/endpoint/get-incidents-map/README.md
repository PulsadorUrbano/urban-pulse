# GET /incidents/map - Mapa municipal y ciudadano por ventana visible

- Fecha de revisión: 2026-12-04.
- Estado: implementado en código, con ampliación ciudadana y filtros opcionales en la rama `feat/mapa-incidencias-ciudadania`. Build y unitarias verificados; despliegue y ejecución real de PostGIS no verificados. Véase el [plan actual](../../features/26-12-04-mapa-incidencias-ciudadania/plan.md).
- Acceso: `Authorization: Bearer <JWT>` y ámbito municipal activo o rol `civic` con perfil ciudadano vinculado.
- Finalidad: servir elementos ligeros del área visible sin descargar el listado completo ni consultar cada detalle.

## Parámetros

| Parámetro | Obligatorio | Contrato |
| --- | --- | --- |
| `bbox` | Sí | `minLon,minLat,maxLon,maxLat`, cuatro números decimales finitos. Longitudes entre -180 y 180 y latitudes entre -90 y 90. Mínimos estrictamente menores que máximos; bordes incluidos. No admite antimeridiano. |
| `zoom` | Sí | Número entre 0 y 22, admite decimales. Clusters con zoom < 16; puntos con zoom >= 16. |
| `limit` | No | Entero de 1 a 1000; 500 por defecto. Limita elementos, tanto puntos como clusters. |
| `status` | No | `reported`, `validated`, `rejected`, `assigned`, `in_progress`, `resolved`, `reopened`, `closed`. |
| `priority` | No | `low`, `medium`, `high`. |
| `categoryId` | No | UUID, normalizado a minúsculas. Una categoría sin coincidencias produce lista vacía. |
| `from` | No | Fecha real `AAAA-MM-DD`, desde las 00:00 UTC, inclusiva. |
| `to` | No | Fecha real `AAAA-MM-DD`, incluye el día completo en UTC. Debe ser igual o posterior a `from`. |
| `statuses` | No | CSV de 1 a 8 estados válidos únicos, sin espacios ni valores vacíos. Incompatible con `status`. Incluye cualquiera de los estados indicados. |
| `categoryIds` | No | CSV de 1 a 100 UUID únicos, normalizados a minúsculas antes de detectar duplicados. Sin espacios ni valores vacíos. Incompatible con `categoryId`. Incluye cualquiera de las categorías indicadas. |
| `since` | No | Instante ISO UTC canónico `AAAA-MM-DDTHH:mm:ss.sssZ`, real y finito; límite inferior inclusivo. Incompatible con `from`. Con `to`, debe ser anterior a las 00:00 UTC del día siguiente a `to`. |

Todos los filtros se combinan por intersección; dentro de las listas `statuses` y `categoryIds` se usa unión (OR). Se aplican antes de contar, agrupar y limitar, tanto para puntos como para clusters. Sin filtro de estado se incluyen todos los estados: no se excluyen automáticamente `resolved`, `closed` ni `rejected`.

Los parámetros anteriores conservan formato, valores por defecto y semántica. Las nuevas listas son cadenas CSV, no arrays de parámetros repetidos. Los pares `status`/`statuses`, `categoryId`/`categoryIds` y `from`/`since` devuelven 400 aunque sus valores fueran equivalentes. Omitir los opcionales conserva el comportamiento anterior. Se rechazan parámetros desconocidos, repetidos, anidados, vacíos o nulos. No se admiten `order`, `cursor`, `civicId`, `district` ni `departmentId` en esta primera entrega. No hay cuerpo.

## Roles iniciales

| Rol | Visibilidad del mapa |
| --- | --- |
| `admin`, `administrative` | Todas las incidencias que cumplen ventana y filtros. |
| `analyst` | Misma lectura global; este endpoint no modifica datos. |
| `department` | Incidencias de su departamento activo. Sin membresía válida: 403. |
| `team` | Incidencias de su equipo activo y departamento activo. Sin membresía válida: 403. |
| `technician` | Incidencias asignadas a ese usuario en su equipo activo y con `isTechnician=true`. Sin membresía válida: 403. |
| `civic` | Todas las incidencias de cualquier autor que cumplen ventana y filtros. Requiere perfil ciudadano vinculado; sin él: 403. |

El guard carga identidad y membresías actuales desde PostgreSQL. El ámbito no se recibe del cliente y se aplica antes de contar o agrupar. Un usuario con perfil municipal y ciudadano sigue el ámbito municipal de su rol en esta ruta.

El acceso ciudadano global se limita al recurso ligero de este mapa; no expone autor, dirección, fotos ni historial. Esta entrega no amplía los permisos del listado, detalle, fotos ni escritura. En particular, `analyst` puede leer el mapa pero todavía no abrir `GET /incidents/:id`; la interfaz debe evitar esa acción hasta la adaptación correspondiente. Tampoco se habilita ninguna mutación para el analista.

Se conserva la excepción local de los guards: con `DEV_MODE=true` y `NODE_ENV=development` se omiten JWT y permisos y se usa la identidad del administrador de desarrollo. Fuera de ese modo se exige JWT.

## Respuesta de puntos

Solicitud ilustrativa: `GET /incidents/map?bbox=-4.43,36.70,-4.40,36.73&zoom=17&priority=high&limit=500`.

```json
{
  "mode": "points",
  "items": [
    {
      "type": "point",
      "id": "00000000-0000-4000-8000-000000000001",
      "title": "Farola apagada",
      "status": "reported",
      "priority": "high",
      "categoryId": null,
      "latitude": 36.7213,
      "longitude": -4.4214,
      "createdAt": "2026-11-30T10:00:00.000Z"
    }
  ],
  "limit": 500,
  "truncated": false
}
```

`categoryId` es UUID o null. La fecha está en ISO UTC. Orden determinista por ID ascendente; no indica proximidad ni prioridad. No incluye fotos, identidad ciudadana, dirección ni historial.

## Respuesta de agrupaciones

Solicitud ilustrativa: `GET /incidents/map?bbox=-4.50,36.65,-4.30,36.85&zoom=12&limit=500`.

```json
{
  "mode": "clusters",
  "items": [
    {
      "type": "cluster",
      "id": "grid:12:-4.41650390625:36.71630859375",
      "latitude": 36.718,
      "longitude": -4.419,
      "count": 24,
      "priority": "high",
      "bbox": [-4.425, 36.710, -4.410, 36.725]
    }
  ],
  "limit": 500,
  "truncated": false
}
```

Los ejemplos son ilustrativos. Cada cluster representa una celda geográfica en servidor, incluida una celda con una sola incidencia. Su posición es la media de las coordenadas de sus miembros y `bbox` es su envolvente, en el mismo orden longitud/latitud de la consulta. Los puntos de un cluster se filtran primero por ventana y permisos: el contador no incluye miembros fuera del área solicitada.

El ID identifica celda y nivel entero de zoom y no es un UUID ni una ruta consultable. No se debe persistir como identidad de negocio. Su cantidad y posición cambian cuando cambian ventana, filtros o datos. Para acercar, usar `bbox` con `fitBounds`; si los límites coinciden, centrar y aumentar el zoom, hasta 16 o más para pedir puntos.

La cuadrícula tiene tamaño `360 / (2^floor(zoom) * 4)` grados y origen fijo. No es agrupación por distancia exacta en píxeles y su tamaño visual depende de la latitud. El orden es por coordenadas de celda, determinista para un mismo conjunto de datos.

`truncated=true` significa que hay más elementos que el límite, no que los contadores de los clusters devueltos estén incompletos. No hay cursor ni total global. El cliente debe invitar a acercar el mapa o aplicar filtros; los elementos omitidos no pueden interpretarse como zonas sin incidencias. El resultado vacío usa `items: []`, `truncated: false` y el modo correspondiente al zoom.

## Errores, almacenamiento y despliegue

- 400: bbox, zoom, límite o filtros inválidos; listas vacías, duplicadas o demasiado largas; instante since no canónico; since/to sin intervalo; parámetros desconocidos o pares excluyentes.
- 401: JWT ausente/inválido/expirado o usuario inexistente/inactivo.
- 403: ciudadano sin perfil vinculado o ámbito municipal ausente/inactivo.
- 503: PostgreSQL/PostGIS o consulta no disponibles. No se filtra SQL ni configuración interna.

Solo lectura de PostgreSQL. Una consulta parametrizada filtra antes de agrupar y devuelve como máximo `limit + 1` elementos para detectar truncamiento. No consulta S3 ni los detalles individuales. Debe aplicarse la [migración espacial](../../../../prisma/migrations/20261130000000_mapa_incidencias/migration.sql) antes de usar la ruta: habilita PostGIS y crea un índice GiST de expresión, sin modificar las columnas existentes. El volumen conserva los datos; no se crea una copia independiente.

## Ejemplo de filtros ciudadanos

`GET /incidents/map?bbox=-4.5,36.6,-4.3,36.8&zoom=17&statuses=reported,validated,rejected,assigned,in_progress,reopened&since=2026-11-27T15:30:00.000Z`

Con rol civic vinculado incluye incidencias de cualquier autor dentro de la ventana, en cualquiera de esos seis estados y creadas desde el instante indicado, inclusive. Añadir `categoryIds=00000000-0000-4000-8000-000000000001,00000000-0000-4000-8000-000000000002` restringe a cualquiera de esas categorías; los UUID son ilustrativos. Un `since` a las 15:30 no se redondea a medianoche como `from`.

La aplicación móvil existente no consume automáticamente este endpoint; su migración queda fuera del alcance implementado. El contrato de respuesta permanece sin campos nuevos ni solicitudes individuales a detalles o almacenamiento de fotos.

## Referencias

- [Especificación de acceso ciudadano y filtros](../../features/26-12-04-mapa-incidencias-ciudadania/spec.md).
- [Plan, comprobaciones y alcance backend](../../features/26-12-04-mapa-incidencias-ciudadania/plan.md).

- [Especificación](../../features/26-11-30-mapa-incidencias/spec.md).
- [Plan y verificaciones](../../features/26-11-30-mapa-incidencias/plan.md).
- [Controlador](../../../../src/incidents/controllers/mapa-incidencias.controller.ts).
- [Pipe](../../../../src/incidents/pipes/mapa-incidencias.pipe.ts).
- [Servicio](../../../../src/incidents/services/mapa-incidencias.service.ts).
- [Tipos de respuesta](../../../../src/incidents/types/mapa-incidencias.ts).
- [Unitarias del servicio](../../../../test/incidents/services/mapa-incidencias.service.spec.ts).

Revisión 2027-01-01: cada cluster incluye `priority`, máxima prioridad (high > medium > low) de los miembros filtrados y autorizados, con independencia de su estado. Los consumidores antiguos pueden ignorar el campo adicional.

## Agrupación (#340)

El mapa no muestra ni cuenta las incidencias hijas: cada grupo es un punto, el de su principal. [Especificación](../../../../../docs/spec/features/27-01-01-unificacion-reportes/spec.md).
