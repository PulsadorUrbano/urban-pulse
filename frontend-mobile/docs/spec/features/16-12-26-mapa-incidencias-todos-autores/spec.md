# 2026-12-16 — Especificación: cargar todas las incidencias en el mapa ciudadano

- Desarrollador responsable: pendiente de asignar.
- Asistente de IA: Codex.
- Modelo exacto de IA: no disponible en la sesión.
- Base revisada: `dev`, commit `d9e2832be6b0a5919ae81cc6ff1b5850b67e6404`.
- Rama de trabajo: `feature/mapa-incidencias-ajena-frontend-movil`, creada desde `dev` conforme a `CONTRIBUTING.md`.
- Estado: propuesta documentada con ajustes de revisión aplicados; implementación pendiente.
- Plan: [Plan de implementación](plan.md).

## Objetivo y decisiones vigentes

Al abrir `/map`, un ciudadano autenticado debe cargar las incidencias de todos los autores, incluidas las propias. El conjunto cargado no dependerá del ciudadano conectado ni de la posición o del zoom inicial de la cámara.

**No habrá máximo total de incidencias ni de páginas.** La transferencia podrá dividirse en páginas, pero el cliente continuará hasta agotar los resultados. El tamaño de una página no es un límite del mapa. No se aceptará devolver únicamente las primeras 1.000 incidencias, detenerse tras un número fijo de páginas ni presentar datos incompletos como una carga terminada.

- La carga inicial incluye todos los estados, también `resolved`, `closed` y `rejected`. Esto sustituye la exclusión automática de resueltas/cerradas de la especificación histórica.
- Los filtros iniciales son antigüedad `all` y ninguna categoría seleccionada. Los filtros elegidos por el usuario se aplican sobre el conjunto completo; no cambian su autoría.
- Se conserva el clustering local, los grupos de puntos superpuestos, los colores, la ubicación, la recarga por foco y el modo zen.
- Ver un marcador ajeno no concede acceso a su autor, fotos, historial, detalle privado ni operaciones de escritura.
- No se añaden dependencias ni se cambia el modelo persistente. La consulta requiere la migración PostGIS que ya necesita el endpoint existente.
- Fuera de alcance: frontend web, rediseño visual, publicación, modificación de credenciales, eliminación de datos, permisos municipales nuevos y edición de incidencias ajenas.

## Contexto verificado

| Componente | Comportamiento actual | Cambio necesario |
| --- | --- | --- |
| [`use-map-incidents.ts`](../../../../src/hooks/use-map-incidents.ts) | Llama a `fetchMyMapIncidents`. | Consumir una carga global del mapa; conservar aislamiento de sesión y protección ante respuestas tardías. |
| [`incident.service.ts`](../../../../src/services/incident.service.ts) | `fetchMyMapIncidents` usa `fetchMyIncidents(civicId, ...)`; el listado lleva `civicId`. | Añadir un servicio específico de mapa global, sin cambiar «Mis incidencias». |
| [Endpoint del mapa](../../../../../backend/docs/spec/endpoint/get-incidents-map/README.md) | Ya admite civic vinculado y cualquier autor; exige bbox/zoom, limita cada respuesta a 1.000 elementos y avisa con `truncated`, sin cursor. | Añadir continuación de puntos para poder recuperar todos los registros. No ampliar los permisos del listado personal. |
| [`incident-map-filters.ts`](../../../../src/utils/map/incident-map-filters.ts) | Excluye siempre `resolved` y `closed`. | Eliminar esa exclusión de la nueva vista global; conservar filtros explícitos de categoría y antigüedad. |
| [Pantalla del mapa](<../../../../src/app/(tabs)/map.tsx>) y [ficha](../../../../src/components/incident-map-sheet.tsx) | Al seleccionar o agrupar, se solicitan detalles y fotos privados. | No solicitar detalles ni miniaturas ajenos; conservar los permitidos. |

El defecto de visibilidad nace en el consumidor móvil. La ampliación de backend descrita abajo es una dependencia adicional para completar conjuntos de cualquier tamaño; no significa que el endpoint actual filtre por ciudadano.

## Contrato de datos: actual y propuesto

### Contrato existente, sin cambios en esta entrega documental

`GET /incidents/map` exige JWT y acepta `bbox`, `zoom`, `limit` y filtros. Devuelve puntos con zoom >= 16 y agrupaciones por debajo. Civic vinculado tiene lectura global; los roles municipales mantienen su ámbito. Los puntos contienen ID, título, estado, prioridad, categoría, coordenadas y fecha, sin identidad del autor.

Los detalles, listados y mutaciones conservan sus autorizaciones actuales. Este documento no presenta la ampliación siguiente como implementada ni modifica la ficha vigente del endpoint.

### Ampliación propuesta a implementar en backend antes de conectar la carga completa

| Elemento | Propuesta |
| --- | --- |
| Método y ruta | Reutilizar `GET /incidents/map`. |
| Ventana inicial del móvil | `bbox=-180,-90,180,90`; no se usa el viewport para excluir incidencias. |
| Modo | `zoom=16`: obtener puntos para el clustering local existente. |
| Tamaño de página | `limit=1000`, dentro del límite actual de una respuesta. No limita el total descargado ni las páginas. |
| Continuación | Nuevo `after` opcional: UUID del último punto de la página anterior; solo válido con zoom >= 16. |
| Orden | ID ascendente. Las páginas siguientes añaden `id > after` a la consulta autorizada; no dependen de que la fila del cursor siga existiendo. |
| Respuesta adicional | `nextAfter: UUID` cuando `mode=points` y `truncated=true`; ausente al terminar. Mantener `items`, `mode`, `limit` y `truncated`. |
| Permiso de detalle | Nuevo booleano `canViewDetail` por punto, calculado por el servidor según la autorización existente. Para civic, true solo en las propias. No devolver `civicId` ni datos del autor. |
| Compatibilidad | Campos aditivos; los consumidores actuales pueden ignorarlos. Las agrupaciones conservan su contrato y no admiten `after`. |
| Validación | 400 para `after` inválido, repetido, no escalar o enviado en modo clusters. Normalizar UUID a minúsculas y usar parámetros SQL. |

La ficha del endpoint y sus tipos se actualizarán al implementar esa ampliación. El ámbito de autorización se conserva antes del cursor, los filtros y el límite. No se modifica la base de datos para añadir esta continuación.

### Servicio móvil propuesto

Firma: `fetchMapIncidents(civicId: string, token: AuthToken | null, signal?: AbortSignal): Promise<FetchMapIncidentsResult>`. `civicId` se usa para la identidad local y el mock; **no se envía como filtro al backend**.

1. Sin token no se emiten peticiones. Una sesión mock utiliza directamente json-server. Si `signal` ya está cancelada, se termina sin iniciar solicitudes.
2. Una sesión backend solicita puntos de la ventana mundial, sin filtros iniciales de autor, estado, fecha o categoría.
3. Recorre `nextAfter` hasta `truncated=false`, sin máximo de páginas, incidencias ni distancia. Desduplica por ID.
4. Cada continuación debe avanzar en el orden de UUID. Si falta, es inválida, retrocede o se repite, se informa de un contrato incoherente; no se finaliza con un subconjunto silencioso. No hay un corte numérico «de seguridad» que limite el total.
5. Una respuesta de clusters donde se pidieron puntos es un error de contrato, no una colección de marcadores.
6. Se publica la colección completa al terminar. En una recarga se conserva el último conjunto completo de la misma sesión hasta poder sustituirlo; nunca se mezcla entre cuentas ni con páginas parciales.
7. Los nombres de categoría se resuelven desde el catálogo que ya carga `useCategories`. Un fallo del catálogo no impide mostrar coordenadas ni títulos. Una categoría desconocida usa un estilo neutro.
8. Solo se representan coordenadas numéricas finitas dentro de rango. Las incidencias sin ubicación representable no se convierten en marcadores y no provocan un fallo global.
9. `signal` pertenece a la ejecución del hook y se propaga a todas las peticiones de páginas y de fallback de esa ejecución. Se comprueba tras cada espera y antes de emitir la siguiente solicitud. Cancelar detiene la secuencia completa, no solo su publicación final.

La migración sustituye el servicio antiguo: después de cambiar su consumidor y adaptar las pruebas, se retiran `fetchMyMapIncidents`, `MAP_DETAIL_CONCURRENCY`, `toMapIncident` y `summaryToMapIncident` si no quedan otros usos. No se conserva un alias de compatibilidad sin consumidores. `fetchMyIncidents` permanece para «Mis incidencias»; `runWithConcurrency` se conserva porque las miniaturas de grupos siguen utilizándolo.

### Mock y errores

- Se reutilizan las entidades `incidents`, `categories` e `images`; no se crea un segundo almacenamiento.
- El mapa mock consulta todos los autores, sin `?civicId=`. Permite distintos estados y categorías. Los datos ficticios se preparan en `db.example.json`; no versionar el `db.json` privado.
- Se conserva el fallback existente exclusivamente ante fallo de conexión o timeout, con aviso visible y `source=mock`. Si ocurre durante la paginación, se descartan sus páginas y se usa un conjunto completo del mock; nunca una mezcla.
- 401: sesión caducada. 403: acceso no permitido. 400, 503 y contrato incoherente: error visible y reintento; ninguno activa fallback por sí mismo.
- Al cambiar de sesión o desmontar, el hook cancela el `AbortController` de su ejecución. El servicio detiene el bucle, y el hook ignora cualquier resultado tardío. La misma señal se cancela al reemplazar una ejecución por un reintento.
- `fetchWithTimeout` debe respetar `init.signal` además de su timeout interno; actualmente la sobrescribe. La cancelación externa se propaga como cancelación y no como `RequestTimeoutError`: no activa fallback al mock, mensajes de conexión ni nuevas peticiones. El timeout interno conserva su error y el comportamiento actual de los demás consumidores. Se limpian temporizadores y listeners al finalizar; no se añade otro wrapper HTTP.

## Contrato de UI y navegación

- `/map` carga todos los puntos al montar y recarga al recuperar el foco. Mover la cámara solo afecta a la representación local, no al alcance descargado.
- Mientras la carga completa está pendiente, se muestra el indicador de carga; una respuesta parcial no activa el estado vacío ni se anuncia como finalizada.
- Al pulsar una incidencia ajena se muestra su resumen público: título, estado, categoría y fecha. No se solicita `GET /incidents/:id`, fotos ni historial, ni se ofrece «Ver detalle» si `canViewDetail=false`.
- No afirmar «Sin imágenes» cuando las fotos no se han consultado por falta de permiso. El resumen ajeno puede indicar «Incidencia de otro ciudadano», sin identificarlo.
- En las incidencias propias se conserva la carga de fotos bajo demanda y la navegación privada actual. La bandera orienta la UI, pero el servidor sigue validando cada acceso.
- Las miniaturas de un grupo solo se piden para los puntos con permiso. Un grupo mixto conserva todas sus incidencias y no se rompe por las que no tienen miniatura.
- `canViewDetail` ausente se interpreta como permiso desconocido: no se emite una petición privada hasta resolverlo. No se deduce propiedad por orden, título o coincidencias del mock.
- Se sustituye el estado vacío «No tienes incidencias activas en el mapa» por un texto coherente con los filtros y el conjunto global.
- La variante web móvil mantiene su aviso de disponibilidad; no se integra un nuevo mapa web.

## Criterios de aceptación

| ID | Resultado comprobable |
| --- | --- |
| CA1 | A y B tienen una incidencia cada uno. Al abrir el mapa con cualquiera de las dos cuentas aparecen ambos puntos. |
| CA2 | La carga del mapa no solicita el listado personal con `civicId`; «Mis incidencias» continúa mostrando solo las propias. |
| CA3 | Un conjunto estable de 2.501 puntos se recupera en tres páginas y no pierde ni duplica registros; también se continúa más allá de cualquier antiguo máximo de páginas. No existe un tope total configurable ni fijo. |
| CA4 | Una incidencia alejada de la cámara inicial está en el conjunto y aparece al desplazar el mapa, sin necesitar una nueva consulta de área. |
| CA5 | Sin filtros explícitos se incluyen todos los estados. Categoría, antigüedad, grupos y modo zen funcionan sobre la colección global. |
| CA6 | La ficha ajena y los grupos mixtos muestran resúmenes sin solicitudes privadas fallidas ni datos personales. Las fotos y el detalle propios siguen funcionando. |
| CA7 | 401/403/503, error de contrato o fallo intermedio no se presentan como una carga completa o una lista vacía. El fallback de red es explícito y no mezcla orígenes. |
| CA8 | Logout, cambio de cuenta, desmontaje y recarga cancelan la señal de la ejecución anterior, detienen su paginación y descartan respuestas tardías. La cancelación externa no inicia fallback ni se confunde con un timeout. |
| CA9 | Volver a la pestaña tras crear una incidencia actualiza el mapa global; no introduce duplicados. |
| CA10 | Las peticiones sin JWT o sin perfil autorizado se rechazan. El listado y las mutaciones privadas no amplían permisos. |
| CA11 | Unitarias, tipos y lint aplicables pasan; Expo Go Android verifica el flujo A/B y la visualización real de marcadores. |

## Límites operativos y verificación

No hay límite funcional del total, pero cargarlo todo consume memoria, red y tiempo proporcionales a los datos. El índice local se construye cuando termina la carga y no se reconstruye por cada página. Si el dispositivo no puede completarla, se informa del fallo; no se recorta el resultado silenciosamente. Una estrategia futura por viewport requeriría otra decisión y no cumpliría este requisito sin modificarlo.

La paginación no garantiza una instantánea transaccional entre solicitudes. Con datos estables entrega todos los puntos; los cambios concurrentes se actualizan en la siguiente recarga por foco o reintento. Esto debe constar al interpretar las pruebas.

La verificación de implementación está pendiente. Las pruebas diagnósticas previas pasaron con dobles de red y base de datos y no prueban este cambio ni el servidor local del usuario.

## Referencias

- [Especificación histórica del mapa propio](../26-11-26-mapa-incidencias/spec.md): se sustituye su alcance de autoría y exclusión automática de estados; no se reescribe su historia.
- [Filtros y acceso ciudadano existentes en backend](../../../../../backend/docs/spec/features/26-12-04-mapa-incidencias-ciudadania/spec.md).
- [Contrato vigente del mapa](../../../../../backend/docs/spec/endpoint/get-incidents-map/README.md).
- [Contrato privado del detalle](../../../../../backend/docs/spec/endpoint/get-incidents-id/README.md).
