# 2026-11-30 - Especificación: mapa de incidencias en frontend web

- Desarrollador responsable: Artina (`artina09`).
- Asistente de IA: Codex.
- Modelo de IA que creó la especificación: GPT-6. Identificador exacto de la sesión no disponible.
- Última actualización: 2026-11-30.
- Estado: preparación visual implementada y verificada según el plan; integración pendiente del contrato de backend.
- Rama: `feature/mapa-incidencias-web`.
- Issue: [#230](https://github.com/PulsadorUrbano/urban-pulse/issues/230).
- Plan: [Plan de implementación](./plan.md).
- Referencias: [Diseño del dashboard](../../../../../docs/disenyo/disenyo-dashboard.md) y [ADR 0009](../../../../../docs/adr/0009-arquitectura-dashboard-mapa-indicadores.md), propuestos y pendientes de aprobación.

## Objetivo y decisiones vigentes

Incorporar un mapa interactivo junto al listado municipal para consultar la ubicación de las incidencias, aplicar los mismos filtros y abrir el detalle existente desde un marcador.

- Limitar los cambios a `frontend-web/` y reutilizar la sesión, los filtros, las etiquetas y el detalle actuales.
- Utilizar Leaflet con una capa cartográfica configurable y atribución visible.
- Obtener los datos de la zona visible y las agrupaciones desde backend. No descargar todas las incidencias ni consultar el detalle de cada fila para obtener coordenadas.
- Antes de confirmar el contrato, avanzar únicamente con la base cartográfica y la presentación de marcadores y ficha. Posponer agrupaciones, filtros compartidos, navegación y consultas.
- Concentrar la adaptación de la respuesta HTTP en el servicio para que los componentes visuales no dependan de su estructura.
- Artina ha solicitado iniciar la preparación visual. Los commits los realiza Artina después de revisar cada bloque comprobado.

## Contexto verificado

El frontend web dispone de login, listado paginado con filtros de estado, prioridad, categoría y fechas, y detalle con acciones de gestión. Los filtros se envían al backend y el listado conserva su paginación por cursor.

En el código local revisado, `GET /incidents` devuelve `id`, `title`, `status` y `createdAt`, sin coordenadas. Todavía no existe `GET /incidents/map`.

Mobile utiliza `react-native-maps` y `supercluster`, muestra las incidencias propias sin resolver y consulta detalles para obtener coordenadas. Se toma como referencia de interacción y colores, sin trasladar sus componentes nativos, su carga de datos ni sus restricciones de visibilidad al mapa municipal.

## Alcance por fases

| Momento | Trabajo permitido | Resultado esperado |
| --- | --- | --- |
| Sin contrato confirmado | Mapa base, zoom, desplazamiento, marcador seleccionable, ficha visual y adaptación de estilos | Presentación revisable con unos pocos ejemplos estáticos, sin cambios en consultas, filtros o navegación actuales |
| Con contrato confirmado y ejemplos | Tipos HTTP, servicio, hook, agrupaciones, filtros compartidos y navegación | Integración preparada y comprobada con respuestas ajustadas al contrato acordado, aunque el endpoint aún no esté operativo |
| Con API operativa | Conexión y comprobación del recorrido real | Mapa municipal integrado con datos reales y permisos del servidor |

La preparación visual no constituye la funcionalidad terminada. No crear un servidor simulado, un servicio HTTP ficticio ni una implementación provisional de filtrado o agrupación.

Fuera del alcance: indicadores del dashboard, nuevos filtros por distrito o departamento, ampliación de permisos, backend, migraciones, cambios en mobile, geocodificación y ubicación personal del usuario.

## Contrato de datos y dependencia de backend

### Propuesta pendiente de confirmar

La siguiente tabla resume el diseño existente; no constituye un contrato aprobado ni debe usarse para implementar anticipadamente la API del cliente.

| Elemento | Propuesta del diseño |
| --- | --- |
| Endpoint | `GET /incidents/map`, autenticado con JWT |
| Área visible | `bbox=minLon,minLat,maxLon,maxLat`, coordenadas geográficas WGS84 |
| Nivel de detalle | `zoom` y límite opcional `maxPoints` |
| Filtros | Estado, prioridad, categoría y fechas, coherentes con el listado |
| Respuesta | Modo, total en la zona, indicador de truncamiento, agrupaciones y puntos |
| Punto | Identificador, título, estado, prioridad, categoría, coordenadas y fecha de creación |
| Agrupación | Identificador, coordenadas, número de incidencias y límites geográficos |
| Visibilidad | Roles y ámbito aplicados por el servidor a partir de la sesión |

Antes de implementar el consumo, backend debe confirmar nombres, tipos, campos opcionales, orden de coordenadas, límites, comportamiento de agrupaciones, errores y roles disponibles inicialmente. Se requieren ejemplos de puntos, agrupaciones, zona vacía y respuesta truncada si el contrato contempla ese caso.

No fijar en frontend un umbral de zoom para alternar puntos y agrupaciones antes de ese acuerdo. El cliente representa lo devuelto por el servidor y no vuelve a agrupar los datos.

### Consumo una vez confirmado

- Construir la consulta con `URLSearchParams` y enviar el JWT mediante los helpers existentes.
- Validar el JSON y las coordenadas antes de representar los elementos. Una coordenada cero es válida; un valor nulo, no finito o fuera de rango no debe convertirse en un marcador ficticio.
- Adaptar la respuesta al modelo visual dentro del servicio cuando sea necesario; evitar duplicar lógica de transformación en los componentes.
- Mantener la semántica UTC de las fechas del listado y los identificadores reales de categorías. Omitir los criterios equivalentes a «todas».
- No enviar el cursor ni el orden del listado a la consulta del mapa.
- Usar los identificadores para abrir el detalle existente; no cargar detalles ni fotos de todas las incidencias al construir el mapa.

## Contrato de UI y navegación

### Preparación visual

- Mapa centrado inicialmente en Málaga, con zoom y desplazamiento, altura definida y adaptación al tamaño del contenedor.
- Marcadores seleccionables a partir de datos recibidos por propiedades; ficha independiente del formato de respuesta del backend.
- Ficha con título y datos disponibles de estado, prioridad y categoría, cierre accesible y callback «Ver detalle». La conexión de ese callback a la navegación se realiza después de confirmar el contrato.
- Reutilizar etiquetas existentes y mantener la interfaz en español. Los colores no serán el único medio de identificar información.
- Controles y ficha legibles en tema claro y oscuro y en pantallas pequeñas; no se exige una capa de teselas oscuras.
- Mostrar la atribución del proveedor. No insertar textos de incidencias como HTML sin escapar.

### Integración tras confirmar el contrato

- Incorporar el mapa junto al listado, con un único estado para los filtros compartidos.
- Cambiar filtros actualiza mapa y listado. Desplazar o acercar el mapa actualiza únicamente su consulta geográfica; el listado mantiene su ámbito y paginación.
- Representar las agrupaciones con su cantidad y acercar la vista a sus límites al seleccionarlas, según el contrato acordado.
- Al abrir el detalle y volver, conservar filtros, centro y zoom. Refrescar los datos para reflejar las modificaciones confirmadas en el detalle.
- Cerrar o actualizar la ficha si la incidencia seleccionada deja de pertenecer al resultado vigente.
- No limitar el mapa a incidencias propias ni ocultar por defecto estados resueltos o cerrados. El servidor y los filtros activos determinan el conjunto visible.

## Carga, errores y concurrencia

- Mostrar estados diferenciados de carga, ausencia de resultados y error con reintento. Un fallo de consulta no se presenta como una zona sin incidencias.
- Identificar por separado los fallos de carga de incidencias y de teselas. Mantener operativo el listado cuando falle el mapa.
- Si la respuesta es parcial, mostrar un aviso que no presente los elementos recibidos como el conjunto completo.
- Aplicar debounce de 300 ms a los cambios de zona y zoom. Cancelar las peticiones anteriores y descartar respuestas obsoletas al cambiar filtros, zona o sesión.
- Las cancelaciones no se muestran como errores de red. Conservar el tratamiento de timeout y rechazos del backend.
- No conservar datos de la cuenta anterior al cambiar o cerrar la sesión.
- Mantener los errores de autenticación y permisos; no usar un fallback ficticio ni reintentos automáticos ante `400`, `401` o `403`.

## Tipos y datos de prueba

Antes del contrato, utilizar solo las propiedades mínimas necesarias para presentar el mapa y unos pocos ejemplos estáticos de marcadores. No crear tipos HTTP provisionales ni una demostración que requiera lógica de negocio alternativa.

Una vez confirmado el contrato, crear sus tipos y validadores y usar ejemplos conformes en las pruebas de servicio y hook. Reutilizar los tipos actuales de estado y prioridad y el catálogo de categorías cuando corresponda. Los datos estáticos no aparecen en el flujo real ni sustituyen errores del backend.

## Criterios de aceptación

### Preparación visual sin contrato

1. El mapa se centra en Málaga, permite zoom y desplazamiento y mantiene la atribución visible.
2. Un marcador con datos estáticos permite seleccionar una incidencia y abrir/cerrar su ficha; «Ver detalle» comunica la selección mediante un callback sin modificar aún la navegación existente.
3. El componente no realiza consultas ni depende de una respuesta HTTP provisional; no se añaden filtros locales, agrupación en navegador ni servidor simulado.
4. La ficha y los controles son accesibles y se adaptan a pantallas pequeñas y tema claro/oscuro. El mapa se limpia correctamente al desmontar y no duplica instancias o eventos en React StrictMode.

### Integración con contrato confirmado y API operativa

5. La consulta autenticada envía la zona visible, el zoom y los filtros acordados, y valida y adapta la respuesta antes de representarla.
6. El mapa muestra puntos o agrupaciones del conjunto filtrado en la zona visible, con independencia de las páginas cargadas del listado. Seleccionar una agrupación acerca el mapa conforme al contrato.
7. Mapa y listado comparten filtros; cambiarlos reinicia la paginación del listado como actualmente. Mover el mapa no restringe el listado a su zona.
8. «Ver detalle» abre la vista existente; al volver se conservan filtros y posición y se actualizan los datos del mapa. La selección no muestra información obsoleta tras el refresco.
9. Debounce, cancelación y descarte de respuestas antiguas evitan mezclar consultas y sesiones. No se muestran incidencias de una cuenta anterior.
10. Carga, vacío, error y truncamiento se distinguen correctamente. Un fallo del mapa o de las teselas mantiene el listado operativo y ofrece recuperación apropiada.
11. Se respetan los roles y permisos habilitados por backend; los errores no se sustituyen por datos ficticios y no se consultan detalles por cada marcador.
12. El recorrido se verifica con backend real antes de dar por cerrada la funcionalidad; las pruebas simuladas se registran como evidencia parcial.

## Estrategia de verificación

En la preparación visual, comprobar el mapa en navegador: zoom, desplazamiento, tamaño, selección, cierre de ficha, teclado, temas y atribución. Añadir pruebas útiles de selección y callbacks, evitando pruebas que solo reproduzcan la implementación interna de Leaflet.

Tras confirmar el contrato, cubrir serialización de zona y filtros, JWT, respuesta vacía o inválida, coordenadas, agrupaciones, truncamiento, errores, reintento, cancelación, respuestas fuera de orden y cambios de sesión. Verificar que filtros y navegación conservan el contexto sin romper la paginación existente.

Ejecutar las comprobaciones pertinentes del frontend: `npm run test`, `npm run typecheck`, `npm run lint`, `npm run build` y `git diff --check`. Completar el recorrido manual con la API operativa, sin repetir pruebas internas del backend como parte de esta tarea web.

Registrar los resultados reales, bloqueos y limitaciones en el [plan de implementación](./plan.md).
