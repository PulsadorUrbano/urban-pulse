# 2026-11-30 - Especificación: mapa de incidencias en frontend web

- Desarrollador responsable: Artina (`artina09`).
- Asistente de IA: Codex.
- Modelo de IA que creó la especificación: GPT-6. Identificador exacto de la sesión no disponible.
- Última actualización: 2026-11-30.
- Estado: implementación frontend y conexión al panel completadas; pruebas unitarias, tipos, lint y compilación correctos. Backend de #232 incorporado mediante `913adb2`; prueba con datos reales/Docker aplazada por Artina.
- Rama: `feature/mapa-incidencias-web`.
- Issue: [#230](https://github.com/PulsadorUrbano/urban-pulse/issues/230).
- Plan: [Plan de implementación](./plan.md).
- Referencias: [Diseño del dashboard](../../../../../docs/disenyo/disenyo-dashboard.md) y [ADR 0009](../../../../../docs/adr/0009-arquitectura-dashboard-mapa-indicadores.md), propuestos y pendientes de aprobación.

## Objetivo y decisiones vigentes

Incorporar un mapa interactivo junto al listado municipal para consultar la ubicación de las incidencias, aplicar los mismos filtros y abrir el detalle existente desde un marcador.

- Limitar los cambios a `frontend-web/` y reutilizar la sesión, los filtros, las etiquetas y el detalle actuales.
- Utilizar Leaflet con una capa cartográfica configurable y atribución visible.
- Obtener los datos de la zona visible y las agrupaciones desde backend. No descargar todas las incidencias ni consultar el detalle de cada fila para obtener coordenadas.
- Consumir el contrato de la [PR #232](https://github.com/PulsadorUrbano/urban-pulse/pull/232), integrada en `dev` mediante `b3bb797de4d331a14f1cf494ec50676d9eaa0c1f` e incorporada a la rama local mediante `913adb2`. El merge no acredita despliegue ni prueba real del endpoint.
- En esta entrega, integrar el mapa en el panel para `admin` y `administrative`, los mismos roles que utilizan el listado global actual. La ampliación del panel al resto de roles queda fuera de alcance.
- Concentrar la adaptación de la respuesta HTTP en el servicio para que los componentes visuales no dependan de su estructura.
- Los commits los realiza Artina después de revisar cada bloque comprobado. El avance y las evidencias de cada tarea se registran en el plan.

## Contexto verificado

El frontend web dispone de login, listado paginado con filtros de estado, prioridad, categoría y fechas, y detalle con acciones de gestión. Los filtros se envían al backend y el listado conserva su paginación por cursor.

`GET /incidents` devuelve `id`, `title`, `status` y `createdAt`, sin coordenadas. El mapa consumirá la ruta independiente `GET /incidents/map`, ya integrada en `dev` por la PR #232. Su contrato sustituye la propuesta inicial del diseño del dashboard.

La PR incorpora agrupación PostGIS en servidor e índice espacial. Sus comprobaciones de compilación, análisis, pruebas y arranque con Compose están en verde en la revisión realizada. Eso no acredita todavía una consulta geográfica real ni su rendimiento. El frontend no aplica migraciones ni modifica backend como parte de este trabajo.

Mobile utiliza `react-native-maps` y `supercluster`, muestra las incidencias propias sin resolver y consulta detalles para obtener coordenadas. Se toma como referencia de interacción y colores, sin trasladar sus componentes nativos, su carga de datos ni sus restricciones de visibilidad al mapa municipal.

## Alcance por fases

| Fase | Trabajo | Resultado esperado |
| --- | --- | --- |
| Base visual completada | Mapa base, zoom, desplazamiento, marcadores, ficha y estilos | Commit `9631655`, verificado con ejemplos estáticos |
| Integración web | Tipos HTTP, servicio, hook, agrupaciones, filtros compartidos y navegación según #232 | Consumo del contrato existente y pruebas con sus respuestas |
| Verificación real | Recorrido con backend actualizado y su migración espacial aplicada por sus responsables | Mapa municipal comprobado con datos reales y permisos del servidor |

La preparación visual no constituye la funcionalidad terminada. No crear un servidor simulado, un servicio HTTP ficticio ni una implementación provisional de filtrado o agrupación.

Fuera del alcance: indicadores del dashboard, nuevos filtros por distrito o departamento, ampliación de permisos, backend, migraciones, cambios en mobile, geocodificación y ubicación personal del usuario.

## Contrato de datos y dependencia de backend

### Contrato vigente de consumo: PR #232

Referencia de consumo: [GET /incidents/map en el commit integrado](https://github.com/PulsadorUrbano/urban-pulse/blob/b3bb797de4d331a14f1cf494ec50676d9eaa0c1f/backend/docs/spec/endpoint/get-incidents-map/README.md). No redefinir el contrato desde frontend.

| Elemento | Contrato de backend |
| --- | --- |
| Endpoint | `GET /incidents/map`, autenticado con JWT |
| Área visible | `bbox=minLon,minLat,maxLon,maxLat`, WGS84, bordes incluidos; longitudes entre -180 y 180, latitudes entre -90 y 90 y mínimos menores que máximos. No admite antimeridiano |
| Zoom | Obligatorio, número entre 0 y 22, admite decimales. Agrupaciones con zoom < 16 y puntos con zoom >= 16 |
| Límite | `limit` opcional: entero de 1 a 1000, predeterminado 500. Limita elementos, tanto puntos como agrupaciones |
| Filtros | `status`, `priority`, `categoryId` (UUID), `from` y `to` (días UTC). Combinación por intersección |
| Respuesta | `{ mode: 'points' \| 'clusters', items: [...], limit: number, truncated: boolean }` |
| Punto | `type: 'point'`, `id` UUID, `title`, `status`, `priority`, `categoryId` UUID o null, `latitude`, `longitude`, `createdAt` ISO UTC |
| Agrupación | `type: 'cluster'`, `id` de celda, `latitude`, `longitude`, `count` y `bbox` en orden longitud/latitud |
| Resultado vacío | `items: []`, `truncated: false` y modo correspondiente al zoom |
| Errores | `400` consulta inválida, `401` autenticación/usuario, `403` rol/ámbito y `503` consulta no disponible |

No se admiten `maxPoints`, `order`, `cursor`, `civicId`, `district` ni `departmentId`. Se rechazan parámetros desconocidos, repetidos, anidados, vacíos o nulos. No se devuelve `totalInBounds`, total global ni arrays separados `points` y `clusters`.

Cada agrupación incluye todas las coincidencias autorizadas en su celda dentro del área solicitada y puede tener un solo miembro. Su ID no es un UUID ni sirve para consultar el detalle; no persistirlo como identidad de negocio. Usar `fitBounds` al seleccionarla; si sus límites coinciden, centrar y aumentar el zoom hasta alcanzar al menos 16 cuando sea necesario para mostrar puntos. Representar el modo recibido y no volver a agrupar los datos en el navegador.

`truncated=true` indica elementos omitidos por el límite, sin recortar los contadores de las agrupaciones devueltas. No hay paginación: ofrecer acercar el mapa o aplicar filtros, sin inventar totales ni interpretar las zonas sin elementos devueltos como zonas sin incidencias.

### Roles de backend y alcance de esta entrega web

| Rol | Acceso de backend al mapa | Integración web de esta entrega |
| --- | --- | --- |
| `admin`, `administrative` | Global según ventana y filtros | Mapa, listado y detalle actuales |
| `analyst` | Global de solo lectura | Pendiente; #232 no habilita su acceso al detalle |
| `department` | Su departamento activo | Ampliación del panel fuera de alcance |
| `team` | Su equipo activo | Ampliación del panel fuera de alcance |
| `technician` | Sus asignadas en su equipo activo y con membresía técnica válida | Ampliación del panel fuera de alcance |
| `civic` | Denegado | Sin acceso al mapa municipal |

La excepción existente de desarrollo (`DEV_MODE=true` y `NODE_ENV=development`) no sustituye una comprobación real de permisos con JWT.

### Consumo desde frontend

- Construir la consulta con `URLSearchParams` y enviar el JWT mediante los helpers existentes.
- Validar el JSON y las coordenadas antes de representar los elementos. Una coordenada cero es válida; un valor nulo, no finito o fuera de rango no debe convertirse en un marcador ficticio.
- Adaptar la respuesta al modelo visual dentro del servicio cuando sea necesario; evitar duplicar lógica de transformación en los componentes.
- Mantener la semántica UTC de las fechas del listado y los identificadores reales de categorías. Omitir los criterios equivalentes a «todas».
- No enviar el cursor ni el orden del listado a la consulta del mapa.
- Adaptar los límites que entrega Leaflet a los rangos y al orden exigidos; no enviar ventanas invertidas ni longitudes de copias del mundo fuera de rango.
- Resolver el nombre de categoría a partir de `categoryId` y del catálogo existente: los puntos no incluyen `category`. Distinguir una categoría nula de una categoría cuyo nombre todavía no se ha podido cargar.
- Usar los identificadores para abrir el detalle existente; no cargar detalles ni fotos de todas las incidencias al construir el mapa.

## Contrato de UI y navegación

### Preparación visual

- Mapa centrado inicialmente en Málaga, con zoom y desplazamiento, altura definida y adaptación al tamaño del contenedor.
- Marcadores seleccionables a partir de datos recibidos por propiedades; ficha independiente del formato de respuesta del backend.
- Ficha con título, estado, prioridad y categoría, cierre accesible y callback «Ver detalle», que se conecta al detalle existente durante la integración.
- Reutilizar etiquetas existentes y mantener la interfaz en español. Los colores no serán el único medio de identificar información.
- Controles y ficha legibles en tema claro y oscuro y en pantallas pequeñas; no se exige una capa de teselas oscuras.
- Mostrar la atribución del proveedor. No insertar textos de incidencias como HTML sin escapar.

### Integración con el backend

- Incorporar el mapa junto al listado, con un único estado para los filtros compartidos.
- Cambiar filtros actualiza mapa y listado. Desplazar o acercar el mapa actualiza únicamente su consulta geográfica; el listado mantiene su ámbito y paginación.
- Representar las agrupaciones con su cantidad y acercar la vista según su `bbox`, contemplando límites coincidentes y agrupaciones de un solo miembro.
- Al abrir el detalle y volver, conservar filtros, centro y zoom. Refrescar los datos para reflejar las modificaciones confirmadas en el detalle.
- Mantener el estado del panel mientras está oculto en el detalle, suspender sus consultas de incidencias y reactivarlas al volver. Reiniciar el contexto si cambia la cuenta o se cierra sesión.
- Cerrar o actualizar la ficha si la incidencia seleccionada deja de pertenecer al resultado vigente.
- No limitar el mapa a incidencias propias ni ocultar por defecto estados resueltos o cerrados. El servidor y los filtros activos determinan el conjunto visible.

## Carga, errores y concurrencia

- Mostrar estados diferenciados de carga, ausencia de resultados y error con reintento. Un fallo de consulta no se presenta como una zona sin incidencias.
- Identificar por separado los fallos de carga de incidencias y de teselas. Mantener operativo el listado cuando falle el mapa.
- Si la respuesta es parcial, mostrar un aviso que no presente los elementos recibidos como el conjunto completo.
- Aplicar debounce de 300 ms a los cambios de zona y zoom. Cancelar las peticiones anteriores y descartar respuestas obsoletas al cambiar filtros, zona o sesión.
- Consultar sin demora al disponer inicialmente de sesión y zona, al cambiar filtros o sesión y al solicitar una recarga manual. Si cambia un filtro durante un desplazamiento pendiente, consultar la última zona y retirar el temporizador anterior.
- Las cancelaciones no se muestran como errores de red. Conservar el tratamiento de timeout y rechazos del backend.
- No conservar datos de la cuenta anterior al cambiar o cerrar la sesión.
- Mantener los errores de autenticación y permisos; no usar un fallback ficticio ni reintentos automáticos ante `400`, `401` o `403`.

## Tipos y datos de prueba

La fase visual existente utiliza propiedades mínimas de presentación y dos ejemplos estáticos, aislados en la entrada de desarrollo.

Crear tipos y validadores del contrato de #232, con variantes de respuesta coherentes con `mode` y elementos discriminados por `type`. Usar sus ejemplos de puntos y agrupaciones en las pruebas de servicio y hook. Reutilizar los tipos actuales de estado y prioridad y el catálogo de categorías. Los datos estáticos no aparecen en el flujo real ni sustituyen errores del backend.

## Criterios de aceptación

### Base visual completada

1. El mapa se centra en Málaga, permite zoom y desplazamiento y mantiene la atribución visible.
2. Un marcador con datos estáticos permite seleccionar una incidencia y abrir/cerrar su ficha; «Ver detalle» comunica la selección mediante un callback sin modificar aún la navegación existente.
3. El componente no realiza consultas ni depende de una respuesta HTTP provisional; no se añaden filtros locales, agrupación en navegador ni servidor simulado.
4. La ficha y los controles son accesibles y se adaptan a pantallas pequeñas y tema claro/oscuro. El mapa se limpia correctamente al desmontar y no duplica instancias o eventos en React StrictMode.

### Integración con el contrato de #232

5. La consulta autenticada envía `bbox`, `zoom`, `limit` si corresponde y los cinco filtros admitidos. Valida `{ mode, items, limit, truncated }` y adapta categoría y coordenadas antes de representar elementos, sin enviar parámetros del listado no admitidos.
6. El mapa muestra puntos o agrupaciones del conjunto filtrado en la zona visible, con independencia de las páginas cargadas del listado. Seleccionar una agrupación acerca el mapa incluso con un solo miembro o límites coincidentes; a partir de zoom 16 se solicitan puntos.
7. Mapa y listado comparten filtros; cambiarlos reinicia la paginación del listado como actualmente. Mover el mapa no restringe el listado a su zona.
8. «Ver detalle» abre la vista existente; al volver se conservan filtros y posición y se actualizan los datos del mapa. La selección no muestra información obsoleta tras el refresco.
9. Debounce, cancelación y descarte de respuestas antiguas evitan mezclar consultas y sesiones. No se muestran incidencias de una cuenta anterior.
10. Carga, vacío, error y truncamiento se distinguen correctamente. Un fallo del mapa o de las teselas mantiene el listado operativo y ofrece recuperación apropiada.
11. La integración del panel se habilita para `admin` y `administrative`, conservando el acceso actual del resto de roles. Los errores no se sustituyen por datos ficticios y no se consultan detalles por cada marcador.
12. El recorrido se verifica con backend real antes de dar por cerrada la funcionalidad; las pruebas simuladas se registran como evidencia parcial.

## Estrategia de verificación

En la preparación visual, comprobar el mapa en navegador: zoom, desplazamiento, tamaño, selección, cierre de ficha, teclado, temas y atribución. Añadir pruebas útiles de selección y callbacks, evitando pruebas que solo reproduzcan la implementación interna de Leaflet.

Cubrir serialización de zona y filtros de #232, exclusión de `order`/`cursor`, JWT, respuesta vacía o inválida, coordenadas, ambos modos, agrupaciones con límites coincidentes, categorías nulas o aún sin nombre, truncamiento, errores, reintento, cancelación, respuestas fuera de orden y cambios de sesión. Verificar que filtros y navegación conservan el contexto sin romper la paginación existente.

Ejecutar las comprobaciones pertinentes del frontend: `npm run test`, `npm run typecheck`, `npm run lint`, `npm run build` y `git diff --check`. Completar el recorrido manual con la API operativa, sin repetir pruebas internas del backend como parte de esta tarea web.

Registrar los resultados reales, bloqueos y limitaciones en el [plan de implementación](./plan.md).

Por indicación de Artina, el recorrido con Docker se realizará en otro momento. Los criterios que requieren backend real permanecen pendientes; la validación automática permite revisar el código sin presentar esa prueba como completada.
