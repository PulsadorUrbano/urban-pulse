# 2026-11-30 - Plan de implementación: mapa de incidencias en frontend web

- Desarrollador responsable: Artina (`artina09`).
- Asistente de IA: Codex.
- Modelo de IA: GPT-6. Identificador exacto de la sesión no disponible.
- Objetivo: incorporar un mapa interactivo junto al listado municipal, con filtros compartidos, agrupaciones y acceso al detalle existente.
- Arquitectura: componentes React para la presentación, Leaflet para el mapa, un hook para sus consultas y un servicio HTTP para el endpoint geográfico. El backend filtra y agrupa los datos.
- Herramientas: React, TypeScript estricto, Vite, Tailwind y Vitest existentes; Leaflet 1.9.4 y @types/leaflet 1.9.21 ya instalados.
- Especificación: [Contrato y criterios de aceptación](./spec.md).
- Referencias: [Diseño del dashboard](../../../../../docs/disenyo/disenyo-dashboard.md) y [ADR 0009](../../../../../docs/adr/0009-arquitectura-dashboard-mapa-indicadores.md), ambos propuestos y pendientes de aprobación.
- Issue: [#230](https://github.com/PulsadorUrbano/urban-pulse/issues/230).
- Rama: `feature/mapa-incidencias-web`, creada desde `dev` local (`07b9838`). La comprobación remota falló por DNS.
- Estado: agrupaciones guardadas en `48aae8b`; integración del mapa con panel, filtros y detalle implementada y verificada con pruebas unitarias, pendiente de commit. Recorrido real con Docker aplazado por Artina.

## Restricciones generales

- Consumir el backend de la [PR #232](https://github.com/PulsadorUrbano/urban-pulse/pull/232), integrada en `dev` el 2026-11-30 mediante `b3bb797de4d331a14f1cf494ec50676d9eaa0c1f`. La rama local ya lo incorpora mediante `913adb2`; la prueba real del endpoint sigue pendiente.
- Consumir el contrato existente sin crear una API provisional ni rehacer el componente visual. La siguiente implementación se organiza en bloques comprobables con aviso antes de cada commit.
- Limitar la implementación a `frontend-web/`. Backend, permisos e índices espaciales se coordinan con sus responsables.
- Mantener los identificadores en inglés y la interfaz y documentación en español. Seguir las convenciones existentes de componentes, hooks, servicios y pruebas.
- Reutilizar sesión, JWT, filtros, catálogo de categorías, etiquetas y detalle de incidencias existentes.
- No descargar todas las páginas del listado ni pedir el detalle de cada incidencia para obtener sus coordenadas.
- Usar ejemplos del contrato de #232 en las pruebas. Mantener los ejemplos visuales aislados del flujo real, sin servidor simulado ni agrupación local. No sustituir errores de la API por datos ficticios.
- Integrar el mapa en el panel solo para `admin` y `administrative` en esta entrega; no ampliar el panel a otros roles por el hecho de que el endpoint los admita.
- No trasladar las restricciones del mapa ciudadano: el mapa municipal no se limita a incidencias propias ni oculta por defecto las resueltas y cerradas. La visibilidad la determina el backend y los filtros activos.
- Artina realiza los commits. Preparar bloques atómicos con sus archivos, verificación y mensaje propuesto; no hacer commit, push ni abrir PR sin solicitud.

## Alcance y dependencias

El trabajo incluye mapa, marcadores, agrupaciones, ficha de selección, filtros compartidos, conservación del contexto y estados de carga, vacío y error.

Quedan fuera los indicadores del dashboard, nuevos filtros por distrito o departamento, ampliación de roles, cambios en mobile, geocodificación y botón de ubicación personal. Este último puede valorarse después como mejora.

**Base de backend:** `GET /incidents/map` de la PR #232. La [especificación](./spec.md#contrato-de-datos-y-dependencia-de-backend) recoge el contrato y los permisos exactos. Sustituye la propuesta inicial del diseño:

| Elemento | Contrato de consumo |
| --- | --- |
| Consulta | `bbox=minLon,minLat,maxLon,maxLat`, `zoom` de 0 a 22 y `limit` opcional de 1 a 1000 (500 por defecto); `status`, `priority`, `categoryId`, `from`, `to` |
| Respuesta | `{ mode, items, limit, truncated }`, sin total global ni cursor |
| Punto | `type: 'point'`, `id`, `title`, `status`, `priority`, `categoryId` nullable, `latitude`, `longitude`, `createdAt` |
| Agrupación | `type: 'cluster'`, `id`, `latitude`, `longitude`, `count` y `bbox`; puede tener un solo miembro o límites coincidentes |
| Zoom | Agrupaciones con zoom < 16; puntos desde zoom 16 |
| Seguridad | JWT y restricciones de ámbito aplicadas por el servidor |

No enviar `maxPoints`, `order`, `cursor`, `civicId`, `district` ni `departmentId`. Resolver el nombre de categoría con el catálogo existente: el punto solo devuelve `categoryId`. Las fotos se mantienen en el detalle.

No queda pendiente diseñar ni confirmar la API para empezar el frontend. Antes del recorrido real, comprobar que la rama de trabajo contiene el `dev` con #232 y que el entorno de backend dispone de su migración espacial aplicada. No aplicar migraciones desde esta tarea ni marcar esa preparación como verificada sin evidencia.

## Focos de revisión

- El mapa representa el conjunto filtrado del área visible, aunque el listado solo haya cargado una página. No representar únicamente las filas cargadas.
- Mapa y listado comparten estado, prioridad, categoría y fechas. El orden del listado y su cursor no afectan a la consulta geográfica.
- Mover el mapa solo actualiza su consulta; no restringe el listado por zona en esta iteración.
- Conservar la semántica UTC actual de las fechas y los identificadores reales del catálogo.
- Separar los fallos de mapa y listado, y distinguir un error de teselas de un error al cargar incidencias.
- Cancelar peticiones anteriores y descartar respuestas obsoletas al cambiar filtros, zona o sesión. Limpiar los datos de la cuenta anterior.
- No presentar resultados truncados ni contadores de agrupaciones como si fueran todos los puntos visibles disponibles.
- Renderizar los textos de incidencias sin insertar HTML sin escapar en las ventanas de Leaflet.

## Mapa de archivos

Rutas relativas a `frontend-web/`. Reutilizar los componentes de la fase visual y las utilidades existentes. Crear únicamente los archivos de integración necesarios.

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| Completado | `package.json` y `package-lock.json` | Leaflet y tipos instalados |
| Ampliar | `src/components/incident-map-panel.tsx` | Agrupaciones, eventos de zona/zoom y estados de consulta sobre el mapa existente |
| Crear | `src/hooks/use-incident-map-canvas.ts` | Ciclo de Leaflet, marcadores, acercamiento, eventos de ventana, teselas y limpieza de recursos |
| Crear | `src/components/incident-map-status.tsx` | Carga, error de consulta, fallo cartográfico, vacío y truncamiento |
| Crear | `src/utils/incident-map.ts` | Normalización de ventana, acercamiento de agrupaciones y nombre de categoría |
| Reutilizar o adaptar | `src/components/incident-map-card.tsx` | Ficha existente, categoría resuelta y apertura de detalle |
| Crear | `src/types/incident-map.ts` | Tipos HTTP de #232 y modelo visual compartido, sin duplicar estados ni prioridades |
| Crear | `src/services/incident-map.service.ts` | Consulta autenticada, validación y errores del endpoint geográfico |
| Crear | `src/hooks/use-map-incidents.ts` | Carga por zona/filtros, cancelación, recarga y reintento |
| Adaptar | `src/hooks/use-incident-filters.ts` y `src/components/incident-list-view.tsx` | Compartir filtros entre mapa y listado sin duplicar su estado |
| Adaptar | `src/App.tsx` | Conservar el contexto al abrir el detalle y volver |
| Adaptar si hace falta | `src/services/http.ts` | Propagar cancelación sin confundirla con timeout o fallo de red |
| Conservar | `src/constants/map.ts` y entrada `/map-preview.html` | Proveedor configurable y revisión visual independiente ya disponibles |
| Añadir a pruebas | Ejemplos del contrato de #232 | Puntos, agrupaciones, vacío y truncamiento, sin fallback de producto |
| Crear o ampliar | `src/__tests__/components/`, `src/__tests__/hooks/`, `src/__tests__/services/` | Comportamientos relevantes de consulta, integración y navegación |

## Preparación

- [x] Revisar el mapa móvil, el frontend web y la propuesta de diseño del dashboard.
- [x] Comprobar al inicio que el listado no devuelve coordenadas y que faltaba la ruta de mapa. La PR #232 cubre después esa dependencia.
- [x] Revisar el nombre de las carpetas y el estilo de los planes existentes.
- [x] Revisar este plan con Artina y limitar el trabajo previo al contrato a la preparación visual.
- [x] Incorporar el enlace de la issue #230.
- [x] Artina solicita iniciar el trabajo después de crear `spec.md`.
- [x] Crear la rama de trabajo desde `dev` local; comprobación remota bloqueada por DNS.
- [x] Registrar el estado inicial: tipos, lint, 132 pruebas y compilación correctos desde `frontend-web/`.
- [x] Revisar el contrato, código y CI de la PR #232 y adoptarlos como base de la integración.
- [x] Confirmar el primer commit visual de Artina: `9631655` y rama limpia.
- [x] Confirmar en GitHub la integración de #232 en `dev` mediante `b3bb797`.
- [x] Ejecutar `git fetch origin dev`: referencia actualizada a `756780a`, que contiene `b3bb797`. Leer el contrato integrado mediante `git show origin/dev:backend/docs/spec/endpoint/get-incidents-map/README.md`.
- [x] Comprobar `git diff HEAD...origin/dev -- frontend-web`: no hay cambios remotos del frontend desde la base común. Se puede preparar el servicio contra el contrato integrado sin mezclar los cambios documentales con un merge pendiente de commit.
- [x] Artina guarda el servicio y la documentación en `cec67f7`.
- [x] Artina incorpora `origin/dev` a la rama mediante `913adb2`. Confirmados ambos commits y estado de trabajo limpio antes de comenzar el hook.

## Fase 1. Base visual completada

### Tarea 1. Preparar la base cartográfica

- [x] Integrar Leaflet 1.9.4 y @types/leaflet 1.9.21, su CSS y una capa cartográfica configurable con atribución visible. Artina instaló las dependencias desde su terminal tras el bloqueo DNS del entorno.
- [x] Crear un componente visual sin peticiones HTTP ni conocimiento del formato de respuesta del backend.
- [x] Verificar en Chrome la vista inicial de Málaga y sus controles de zoom y navegación.
- [x] Usar dos marcadores estáticos exclusivamente para comprobar la presentación; sin respuesta simulada del endpoint. Entrada de desarrollo independiente `/map-preview.html`.
- [x] Limpiar instancia, observador de tamaño, capas y manejadores de teclado al desmontar. Verificada la vista con React StrictMode sin errores de consola ni duplicación de controles; ResizeObserver adapta el mapa al pasar a 375 px y volver al tamaño normal.

**Resultado revisable:** mapa centrado en Málaga con zoom y desplazamiento, preparado para recibir posteriormente los datos de la integración.

### Tarea 2. Preparar un marcador y su ficha visual

- [x] Mostrar marcadores seleccionables con coordenadas recibidas por propiedades; omitir coordenadas no finitas o fuera de rango.
- [x] Reutilizar las etiquetas actuales de estado y prioridad y la categoría recibida; mantener la ficha separada de la respuesta HTTP.
- [x] Preparar cierre y callback «Ver detalle», verificados en la entrada de desarrollo sin cambiar la navegación del panel. Al cerrar se devuelve el foco al marcador.
- [x] Comprobar controles y ficha en ambos temas y a 375 px. La capa OSM conserva sus colores originales.
- [x] Verificar selección por Enter y espacio. La comprobación inicial detectó que Enter no seleccionaba; se añadieron manejadores explícitos y se repitió con resultado correcto. Estado, prioridad y categoría tienen etiquetas textuales.

**Resultado revisable:** presentación de marcador y ficha verificable con ejemplos estáticos. La integración posterior transformará la respuesta confirmada en los datos que necesita el componente. No instalar `supercluster` ni implementar agrupaciones provisionales.

## Fase 2. Integración con el backend de #232

Implementar en el orden siguiente. Las pruebas usan respuestas del contrato real; el recorrido manual requiere backend operativo. Cada bloque se revisa y se entrega para commit antes de pasar al siguiente.

### Tarea 3. Tipos, validación y servicio de consulta

- [x] Crear las variantes tipadas de `{ mode, items, limit, truncated }` y validadores para puntos y agrupaciones coherentes con el modo.
- [x] Implementar `fetchMapIncidents(token, query, signal?)` para `GET /incidents/map`, con JWT, `URLSearchParams`, `readJson` y soporte de cancelación.
- [x] Enviar únicamente `bbox`, `zoom`, `limit` opcional y los cinco filtros admitidos. Conservar las fechas UTC y omitir criterios ausentes, incluso si se recibe un objeto de filtros del listado con orden o cursor.
- [x] Validar UUIDs, enums, fechas, coordenadas, cantidades y límites de agrupaciones; admitir coordenadas cero y bbox de agrupación degenerado.
- [x] Conservar la respuesta HTTP y su `categoryId` sin consultar detalles ni catálogo por punto. La resolución del nombre corresponde a la tarea 5, con el catálogo ya cargado por el panel.
- [x] Probar los dos modos, vacío, truncamiento, parámetros, JWT, respuesta inválida, errores y cancelación.

**Verificación del bloque.** 42 pruebas nuevas del servicio y cinco de HTTP. Antes de modificar HTTP, tres casos reprodujeron la cancelación descartada, la petición ya abortada y la ausencia de limpieza esperada; el servicio todavía no existía. La implementación final usa `AbortSignal.any` para conservar también la cancelación después de recibir las cabeceras, mientras se lee el JSON, y mantiene el temporizador existente hasta recibir la respuesta. La suite completa pasa con 184 pruebas en 17 archivos; tipos, lint, compilación y diff correctos. No se ha consultado el endpoint real ni conectado el mapa al panel.

**Archivos del bloque.** Nuevos `src/types/incident-map.ts`, `src/services/incident-map.service.ts`, `src/__tests__/services/incident-map.service.test.ts` y `src/__tests__/services/http.test.ts`; modificación de `src/services/http.ts`. Sin nuevas dependencias. Referencia de la API estándar: [AbortSignal.any](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/any_static).

**Resultado revisable:** servicio tipado y comprobado contra el contrato de #232, sin modificar backend ni conectar todavía el panel.

### Tarea 4. Hook de consultas por ventana

- [x] Crear `useMapIncidents(user, token, viewport, filters)`; exponer `data`, `loading`, `error`, `reload` y `retry`. `viewport` puede ser null hasta que el mapa comunique su zona.
- [x] Carga inicial inmediata al disponer de sesión y zona. Movimientos sucesivos esperan 300 ms desde el último cambio; filtros, sesión y recarga manual consultan inmediatamente la zona más reciente. Objetos equivalentes y orden del listado no repiten consultas.
- [x] Cancelar la consulta anterior y retirar el temporizador con `AbortController` y cleanup; una bandera por ejecución descarta respuestas antiguas aunque el servicio ignore la señal.
- [x] Derivar carga y visibilidad a partir de la petición actual. Ocultar datos y errores de otra sesión, zona o filtro desde el render. No llamar al servicio sin usuario backend de administración, token no vacío y zona disponible.
- [x] Probar cambios rápidos de zona/filtros, sesión, desmontaje, reintento y ausencia de fallback ficticio. `retry` solo actúa ante error resuelto; `reload` permite refrescar explícitamente incluso durante el debounce.

**Archivos del bloque.** Crear `src/hooks/use-map-incidents.ts` y `src/__tests__/hooks/use-map-incidents.test.ts`; añadir el tipo `IncidentMapViewport` a `src/types/incident-map.ts`. Sin cambios en servicios, componentes, navegación ni dependencias.

**Verificación del bloque.** 29 casos nuevos con temporizadores controlados y el doble de hooks existente del proyecto. Cubren carga inicial, roles y origen de sesión, debounce, filtros inmediatos, respuestas fuera de orden, cambios de token/usuario, cancelación, errores, recarga y desmontaje. Suite completa: 213 pruebas en 18 archivos. Tipos, lint, compilación y diff correctos. No hay recorrido nuevo de navegador porque el hook todavía no está conectado al mapa.

**Commit confirmado:** Artina guarda este bloque en `fb4420d`; rama limpia al iniciar la tarea 5.

**Resultado revisable:** consultas del mapa coordinadas y comprobadas, todavía independientes de los cambios de navegación.

### Tarea 5. Agrupaciones y estados del mapa

- [x] Representar puntos y agrupaciones de `items` según su `type`, sin instalar `supercluster` ni recalcular grupos.
- [x] Usar `fitBounds` con padding; para límites coincidentes, centrar en la agrupación y aumentar el zoom hasta al menos 16, con máximo cartográfico 19.
- [x] Emitir ventana, centro y zoom al cargar, terminar movimientos y cambiar tamaño. Recortar los límites al rango admitido, impedir copias de teselas fuera del mundo y no emitir ventanas vacías o invertidas.
- [x] Resolver categorías con el catálogo recibido. Categoría nula: «Sin categoría»; ID sin nombre disponible: «Categoría no disponible».
- [x] Mostrar carga, error con reintento, vacío y aviso de truncamiento sin totales inventados. Durante carga/error se retiran los marcadores antiguos.
- [x] Separar el fallo de teselas del de consulta, con acciones de reintento independientes. Conservar selección por teclado y retirar eventos, capas y observador al desmontar.
- [x] Probar agrupaciones de un miembro, límites coincidentes, transición de modo, selección obsoleta y fallos parciales.

**Resultado revisable:** componente visual que recibe directamente `data`, `loading`, `error` y reintento compatibles con `useMapIncidents`; comunica ventana y vista para las consultas y la restauración. El montaje conjunto con sesión y filtros se realiza en la tarea 6 al incorporarlo al panel, sin añadir una pantalla intermedia de producto.

**Archivos del bloque.** Adaptar `incident-map-panel.tsx`, extraer el manejo de Leaflet a `use-incident-map-canvas.ts`, crear `incident-map-status.tsx` y utilidades de presentación. Añadir `IncidentMapViewState`, constantes de zoom y escenarios del contrato en la vista de desarrollo; actualizar README. Sin cambios de backend, servicio HTTP o dependencias.

**Verificación del bloque.** 32 casos nuevos: 15 de utilidades, siete del panel, cuatro de estados y seis del ciclo de Leaflet. Suite completa: 245 pruebas en 22 archivos; tipos, lint, compilación y diff correctos. Recorrido manual en Chrome con datos ficticios: grupos de dos y un miembro pasan a puntos al acercar, teclado, error y reintento, carga, vacío, aviso parcial y categoría sin catálogo. Vista revisada en ambos temas y a 375 px; consola consultada sin errores ni advertencias. No acredita todavía la consulta real con backend ni el funcionamiento del listado junto al mapa. Referencia de Leaflet consultada: [API 1.9.4](https://leafletjs.com/reference-1.9.4.html).

**Commit confirmado:** Artina guarda este bloque en `48aae8b`; rama limpia al iniciar la tarea 6.

### Tarea 6. Filtros compartidos, navegación y panel

- [x] Incorporar `IncidentMapPanel` junto al listado para `admin` y `administrative`; conservar los avisos y acceso actual del resto de roles.
- [x] Usar `useIncidentFilters` como único estado de controles y conectar `useMapIncidents` con sesión, ventana y criterios convertidos por `toPageFilters`. El hook y servicio excluyen orden/cursor de la consulta geográfica.
- [x] Mantener el reinicio y continuación de páginas existentes. Los cambios de ventana no modifican filtros ni llaman a la recarga del listado.
- [x] Mantener `IncidentListView` montado y oculto durante el detalle para conservar controles, ventana, centro y zoom. Suspender consultas de incidencias mediante `active=false` y token nulo para sus hooks.
- [x] Compartir `onOpenIncident` entre filas y marcadores. Al volver, restaurar la vista inicial de Leaflet y reactivar los hooks, que solicitan resultados actualizados; el mapa elimina selecciones de respuestas anteriores.
- [x] Usar una clave por origen/ID de usuario en `App` para reiniciar el contexto al cambiar de cuenta. Cerrar sesión retira el panel completo.
- [x] Mantener fallos independientes de mapa, listado y categorías. El flujo real no importa el selector ni datos ficticios de la vista de desarrollo.
- [x] Añadir pruebas de filtros compartidos, ventana, reset, suspensión/restauración del panel, paginación, acceso, navegación y fallos independientes.

**Archivos del bloque.** `src/App.tsx`, `src/components/incident-list-view.tsx` y `src/components/incident-filters.tsx`; ampliación de la suite del listado y nuevos `incident-list-view-flow.test.tsx` y `app-navigation.test.tsx` bajo `src/__tests__/components/`. README actualizado para distinguir el mapa real de `/map-preview.html`.

**Verificación del bloque.** 11 casos nuevos y ampliación de los casos existentes de acceso: dos de errores independientes, cinco de orquestación del panel y cuatro de navegación. Suite completa: 256 pruebas en 24 archivos; tipos, lint, compilación y diff correctos. Las pruebas de componentes utilizan dobles de hooks y el renderizado estático existente; no equivalen a un recorrido con backend real. Docker Desktop estaba apagado y `/categories` en localhost:3000 no respondía; Artina solicita aplazar la prueba con Docker. No se arrancan servicios ni se aplican migraciones.

**Resultado revisable:** mapa integrado en el flujo municipal actual, sin ampliar permisos ni incluir indicadores.

### Tarea 7. Verificar el recorrido real y cerrar

Prueba aplazada por indicación de Artina. La implementación puede revisarse y guardarse con su validación automática; no marcar el recorrido real como completado ni solicitar arrancar Docker de nuevo hasta que se retome esta fase.

- [x] Confirmar que la base local incluye #232 mediante el merge `913adb2`.
- [ ] Confirmar que el backend preparado por sus responsables tiene la migración espacial aplicada.
- [ ] Comprobar que filtros, selección y navegación funcionan con incidencias reales.
- [ ] Comprobar la recarga al volver del detalle conservando filtros y posición.
- [ ] Comprobar que un fallo del endpoint o de la capa cartográfica no bloquea el listado.
- [x] Ejecutar pruebas pertinentes, tipos, lint, compilación y revisión de diff: 256 pruebas correctas. Recorrido real todavía pendiente.
- [ ] Actualizar este plan con resultados reales y limitaciones; no dar por completada la funcionalidad con pruebas simuladas únicamente.

## Puntos de commit

Cada bloque incluirá sus pruebas pertinentes. Artina decide cuándo realizar cada commit.

| Bloque | Mensaje propuesto |
| --- | --- |
| Base visual completada | `9631655 feat: preparar el mapa interactivo de incidencias web` |
| Actualización documental | `docs: adaptar el mapa web al contrato del backend` |
| Tarea 3 completada | `cec67f7 feat: añadir el servicio del mapa de incidencias web` |
| Tarea 4 completada | `fb4420d feat: coordinar consultas del mapa por zona y filtros` |
| Tarea 5 completada | `48aae8b feat: mostrar agrupaciones y estados del mapa web` |
| Tarea 6 | `feat: integrar el mapa con filtros y detalle de incidencias` |
| Cierre si requiere cambios adicionales | `docs: registrar la verificación del mapa web` |

Artina ha guardado base visual, servicio, merge, hook y agrupaciones. El siguiente commit propuesto es `feat: integrar el mapa con filtros y detalle de incidencias`, con conexión del panel, navegación, pruebas y documentación. El asistente no crea commits automáticamente.

## Comprobaciones finales

| Comprobación | Comando o recorrido | Estado |
| --- | --- | --- |
| Pruebas pertinentes y suite web | `npm run test` | 256 pruebas correctas en 24 archivos; 11 nuevas en la integración del panel |
| Tipos | `npm run typecheck` | Correcto tras instalar dependencias |
| Lint | `npm run lint` | Correcto |
| Compilación | `npm run build` | Correcto; ejemplos y entrada de desarrollo ausentes de dist |
| Diff desde la raíz | `git diff --check` | Correcto |
| Presentación sin contrato | Mapa base, marcadores estáticos, selección y ficha visual | Verificada en Chrome: OSM, dos marcadores, callback, cierre y foco, Enter/espacio, tema claro/oscuro y 375 px |
| Servicio de #232 | Pruebas con ejemplos del contrato de puntos, agrupaciones y errores | Correcto con dobles de fetch |
| Hook de consulta | Sesión, zona, filtros, concurrencia y temporizadores controlados | 29 casos correctos y conexión al panel implementada |
| Agrupaciones y estados visuales | Utilidades, panel, ciclo de Leaflet y revisión de desarrollo | 32 casos nuevos y recorrido manual correctos |
| Panel y navegación | Filtros, zona, vuelta del detalle y fallos independientes con dobles | 11 casos nuevos correctos; sin prueba de backend |
| Recorrido real | Login, mapa, desplazar/zoom, filtrar, abrir detalle, modificar y volver | Aplazado por Artina para otro momento con Docker |
| Resiliencia | Errores de mapa/listado y cambios rápidos de filtros | Cubierta por unitarias; inyección de fallos con backend pendiente |

Las pruebas deben cubrir serialización de parámetros, coordenadas válidas, respuesta vacía/inválida, JWT, cancelación, respuestas antiguas, cambios de sesión y conservación del contexto. La interacción de Leaflet y la carga de teselas se comprobarán también en navegador; las pruebas con el mapa simulado no sustituyen ese recorrido.

La base visual pasó 137 pruebas, el servicio 184, el hook 213 y las agrupaciones 245. Los resultados actuales de 256 pruebas incluyen la integración con listado y navegación. No acreditan todavía las consultas ni el recorrido con datos reales.

## Confirmación de implementación

- Estado: implementación frontend completada y verificada mediante pruebas automatizadas. Bloque del panel pendiente de commit; recorrido real con Docker aplazado por Artina.
- Cambios realizados: mapa, ficha, configuración cartográfica, entrada aislada de desarrollo y cinco pruebas nuevas; documentación en la nota [de sesión](../../../2026-11-30-001-mapa-incidencias-web.md).
- Verificación actual: 256 pruebas, tipos, lint, compilación y diff correctos. Revisión previa de agrupaciones y avisos en Chrome con ejemplos de desarrollo. Sin recorrido del panel conectado a backend real.
- Bloqueos resueltos: Artina instaló Leaflet y tipos y arrancó Vite desde su terminal, porque el servidor iniciado desde el entorno del asistente no era accesible desde Chrome. Las teselas OSM tardaron en cargar y finalmente se visualizaron.
- Actualización documental: sustituir la propuesta de API por el contrato de #232, fijar el alcance web a administración y ordenar servicio, hook, agrupaciones, panel y recorrido real.
- Pendiente inmediato: commit de integración del panel por Artina.
- Pendiente posterior: retomar la tarea 7 cuando Artina decida probar con Docker, con la migración espacial preparada por backend.
