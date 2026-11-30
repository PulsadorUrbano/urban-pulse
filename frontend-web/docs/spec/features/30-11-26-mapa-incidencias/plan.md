# 2026-11-30 - Plan de implementación: mapa de incidencias en frontend web

- Desarrollador responsable: Artina (`artina09`).
- Asistente de IA: Codex.
- Modelo de IA: GPT-6. Identificador exacto de la sesión no disponible.
- Objetivo: incorporar un mapa interactivo junto al listado municipal, con filtros compartidos, agrupaciones y acceso al detalle existente.
- Arquitectura: componentes React para la presentación, Leaflet para el mapa, un hook para sus consultas y un servicio HTTP para el endpoint geográfico. El backend filtra y agrupa los datos.
- Herramientas: React, TypeScript estricto, Vite, Tailwind y Vitest existentes; añadir Leaflet y los tipos que requiera su versión estable compatible.
- Especificación: [Contrato y criterios de aceptación](./spec.md).
- Referencias: [Diseño del dashboard](../../../../../docs/disenyo/disenyo-dashboard.md) y [ADR 0009](../../../../../docs/adr/0009-arquitectura-dashboard-mapa-indicadores.md), ambos propuestos y pendientes de aprobación.
- Issue: [#230](https://github.com/PulsadorUrbano/urban-pulse/issues/230).
- Rama: `feature/mapa-incidencias-web`, creada desde `dev` local (`07b9838`). La comprobación remota falló por DNS.
- Estado: fase visual implementada y verificada, lista para el primer commit de Artina. Integración con backend pendiente de contrato y API.

## Restricciones generales

- Artina ha solicitado comenzar la fase visual del plan. La instalación de Leaflet y sus tipos forma parte de ese bloque; no crear commits automáticamente.
- Priorizar trabajo que se conserve al conectar la API. Antes de confirmar su contrato, preparar únicamente la base cartográfica y la presentación de un marcador y su ficha. Posponer agrupaciones, filtros compartidos, navegación y consultas.
- Limitar la implementación a `frontend-web/`. Backend, permisos e índices espaciales se coordinan con sus responsables.
- Mantener los identificadores en inglés y la interfaz y documentación en español. Seguir las convenciones existentes de componentes, hooks, servicios y pruebas.
- Reutilizar sesión, JWT, filtros, catálogo de categorías, etiquetas y detalle de incidencias existentes.
- No descargar todas las páginas del listado ni pedir el detalle de cada incidencia para obtener sus coordenadas.
- Antes del contrato solo usar unos pocos datos estáticos para revisar la presentación. No crear un servidor simulado, servicio HTTP ficticio ni lógica provisional de filtros o agrupación. No sustituir silenciosamente un error de la API real por datos simulados.
- No trasladar las restricciones del mapa ciudadano: el mapa municipal no se limita a incidencias propias ni oculta por defecto las resueltas y cerradas. La visibilidad la determina el backend y los filtros activos.
- Artina realiza los commits. Preparar bloques atómicos con sus archivos, verificación y mensaje propuesto; no hacer commit, push ni abrir PR sin solicitud.

## Alcance y dependencias

El trabajo incluye mapa, marcadores, agrupaciones, ficha de selección, filtros compartidos, conservación del contexto y estados de carga, vacío y error.

Quedan fuera los indicadores del dashboard, nuevos filtros por distrito o departamento, ampliación de roles, cambios en mobile, geocodificación y botón de ubicación personal. Este último puede valorarse después como mejora.

**Dependencia de backend:** confirmar el contrato de `GET /incidents/map`, sus roles iniciales, los filtros admitidos, las reglas de agrupación y la representación de resultados truncados. La propuesta actual contempla:

| Elemento | Propuesta pendiente de confirmar |
| --- | --- |
| Consulta | `bbox=minLon,minLat,maxLon,maxLat`, `zoom`, `maxPoints` opcional y filtros de estado, prioridad, categoría y fechas |
| Respuesta | `mode`, `totalInBounds`, `truncated`, `clusters` y `points` |
| Punto | `id`, `title`, `status`, `priority`, `categoryId`, `latitude`, `longitude`, `createdAt` |
| Agrupación | Identificador, coordenadas, cantidad y límites geográficos para acercar el mapa |
| Seguridad | JWT y restricciones de ámbito aplicadas por el servidor |

Los nombres y umbrales del diseño son provisionales hasta que backend confirme el contrato. Las fotos se mantienen en el detalle; no se requieren para cargar el mapa.

**Dos momentos distintos:** con un contrato confirmado y ejemplos de respuesta ya se pueden preparar tipos, servicio y pruebas aunque el endpoint aún no esté desplegado. La integración y verificación real requieren la API operativa. Mientras tampoco esté confirmado el contrato, limitarse a la presentación indicada en la fase 1.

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

Rutas relativas a `frontend-web/`. Los nombres son propuestos y se ajustarán si la revisión encuentra componentes equivalentes. Antes del contrato solo se prepararán la dependencia cartográfica, el componente visual, su ficha y ejemplos estáticos mínimos. El resto de esta tabla corresponde a la fase 2.

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| Modificar | `package.json` y archivo de bloqueo existente | Dependencia de Leaflet y tipos compatibles |
| Crear | `src/components/incident-map-panel.tsx` | Mapa, capa cartográfica, marcadores, agrupaciones y eventos de zona/zoom |
| Crear | `src/components/incident-map-card.tsx` | Ficha accesible de selección y botón «Ver detalle» |
| Crear tras confirmar contrato | `src/types/incident-map.ts` | Contrato HTTP y modelo de presentación; adaptar la respuesta en el servicio cuando haga falta |
| Crear | `src/services/incident-map.service.ts` | Consulta autenticada, validación y errores del endpoint geográfico |
| Crear | `src/hooks/use-map-incidents.ts` | Carga por zona/filtros, cancelación, recarga y reintento |
| Adaptar | `src/hooks/use-incident-filters.ts` y `src/components/incident-list-view.tsx` | Compartir filtros entre mapa y listado sin duplicar su estado |
| Adaptar | `src/App.tsx` | Conservar el contexto al abrir el detalle y volver |
| Adaptar si hace falta | `src/services/http.ts` y `src/constants/config.ts` | Propagar cancelación y configurar proveedor cartográfico |
| Preparar | Ejemplos estáticos junto a las pruebas del componente | Unos pocos marcadores para revisar la presentación; sin reproducir una API provisional |
| Crear o ampliar | `src/__tests__/components/`, `src/__tests__/hooks/`, `src/__tests__/services/` | Comportamientos relevantes de consulta, integración y navegación |

## Preparación

- [x] Revisar el mapa móvil, el frontend web y la propuesta de diseño del dashboard.
- [x] Comprobar en el backend local que el listado no devuelve coordenadas y que todavía no existe la ruta de mapa.
- [x] Revisar el nombre de las carpetas y el estilo de los planes existentes.
- [x] Revisar este plan con Artina y limitar el trabajo previo al contrato a la preparación visual.
- [x] Incorporar el enlace de la issue #230.
- [x] Artina solicita iniciar el trabajo después de crear `spec.md`.
- [x] Crear la rama de trabajo desde `dev` local; comprobación remota bloqueada por DNS.
- [x] Registrar el estado inicial: tipos, lint, 132 pruebas y compilación correctos desde `frontend-web/`.

## Fase 1. Trabajo que se puede avanzar sin la API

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

## Fase 2. Trabajo que depende del contrato y de la API

Esta fase empieza cuando backend confirme el contrato y facilite ejemplos de puntos y agrupaciones. No es necesario esperar al despliegue para preparar la integración contra ese contrato; las comprobaciones reales sí quedan pendientes del endpoint operativo.

### Tarea 3. Integrar agrupaciones, filtros y conservación del contexto

- [ ] Añadir la representación de agrupaciones y su acercamiento según los campos y límites confirmados por backend.
- [ ] Preparar carga, error con reintento, vacío y resultado truncado según la respuesta acordada.
- [ ] Extraer o elevar solo el estado necesario para que mapa y listado consuman los mismos filtros existentes.
- [ ] Mantener la paginación del listado y reiniciarla al cambiar filtros como ocurre actualmente.
- [ ] Guardar filtros, centro y zoom fuera de los componentes que se desmontan al abrir el detalle.
- [ ] Conectar «Ver detalle» con la navegación existente y restaurar la posición al volver.
- [ ] Preparar la invalidación de los datos al regresar del detalle para reflejar cambios de estado, prioridad o asignación.
- [ ] Si la API todavía no está operativa, verificar con ejemplos del contrato confirmado dentro de las pruebas, sin crear un flujo alternativo de producto.

**Resultado revisable:** integración preparada para el contrato acordado, conservando listado y navegación actuales.

### Tarea 4. Conectar el servicio y el hook

- [ ] Crear los tipos HTTP y validadores a partir del contrato confirmado. Concentrar en el servicio la adaptación al modelo visual cuando sea necesaria.
- [ ] Implementar `GET /incidents/map` con JWT, `URLSearchParams`, validación de respuesta y utilidades HTTP existentes.
- [ ] Consultar al terminar el movimiento/zoom, con debounce de 300 ms, y al cambiar filtros.
- [ ] Cancelar peticiones anteriores con `AbortController`, conservar la distinción entre cancelación, timeout y errores reales, y evitar respuestas fuera de orden.
- [ ] Gestionar sesión ausente/caducada, permisos insuficientes, errores de red y reintento sin sustituir los resultados por el mock.
- [ ] Representar los puntos y agrupaciones reales y mostrar un aviso si la respuesta está truncada.

### Tarea 5. Integrar y verificar el recorrido real

- [ ] Activar el mapa para los roles que backend haya habilitado, sin ampliar permisos solo desde la interfaz.
- [ ] Comprobar que filtros, selección y navegación funcionan con incidencias reales.
- [ ] Comprobar la recarga al volver del detalle conservando filtros y posición.
- [ ] Comprobar que un fallo del endpoint o de la capa cartográfica no bloquea el listado.
- [ ] Verificar que los ejemplos estáticos de preparación no aparecen en el flujo real.
- [ ] Actualizar este plan con resultados reales y limitaciones; no dar por completada la funcionalidad con pruebas simuladas únicamente.

## Puntos de commit

Cada bloque incluirá sus pruebas pertinentes. Artina decide cuándo realizar cada commit.

| Bloque | Mensaje propuesto |
| --- | --- |
| Plan revisado | `docs: planificar el mapa de incidencias web` |
| Mapa y presentación con datos ficticios | `feat: preparar el mapa interactivo de incidencias web` |
| Filtros y navegación | `refactor: compartir filtros y conservar el contexto del mapa` |
| Servicio y hook reales | `feat: conectar el mapa web con la API de incidencias` |
| Integración y cierre | `feat: integrar el mapa de incidencias en el panel web` |

El primer bloque visual incorpora también la documentación todavía sin commit. Mensaje propuesto: `feat: preparar el mapa interactivo de incidencias web`. Incluye componentes, configuración, dependencia y bloqueo, entrada de desarrollo, cinco pruebas nuevas, README, plan, especificación y nota de sesión. No se han creado commits automáticamente.

## Comprobaciones finales

| Comprobación | Comando o recorrido | Estado |
| --- | --- | --- |
| Pruebas pertinentes y suite web | `npm run test` | 137 pruebas correctas en 15 archivos; cinco nuevas |
| Tipos | `npm run typecheck` | Correcto tras instalar dependencias |
| Lint | `npm run lint` | Correcto |
| Compilación | `npm run build` | Correcto; ejemplos y entrada de desarrollo ausentes de dist |
| Diff desde la raíz | `git diff --check` | Correcto |
| Presentación sin contrato | Mapa base, marcadores estáticos, selección y ficha visual | Verificada en Chrome: OSM, dos marcadores, callback, cierre y foco, Enter/espacio, tema claro/oscuro y 375 px |
| Integración con contrato confirmado | Pruebas con ejemplos acordados de puntos, agrupaciones y errores | Pendiente de contrato |
| Recorrido real | Login, mapa, desplazar/zoom, filtrar, abrir detalle, modificar y volver | Bloqueado por API |
| Resiliencia | Error de mapa o teselas con listado operativo; reintento y cambios rápidos de filtros | Pendiente |

Las pruebas deben cubrir serialización de parámetros, coordenadas válidas, respuesta vacía/inválida, JWT, cancelación, respuestas antiguas, cambios de sesión y conservación del contexto. La interacción de Leaflet y la carga de teselas se comprobarán también en navegador; las pruebas con el mapa simulado no sustituyen ese recorrido.

## Confirmación de implementación

- Estado: fase visual implementada y verificada. Sin commits creados; funcionalidad completa pendiente de backend.
- Cambios realizados: mapa, ficha, configuración cartográfica, entrada aislada de desarrollo y cinco pruebas nuevas; documentación en la nota [de sesión](../../../2026-11-30-001-mapa-incidencias-web.md).
- Verificación: 137 pruebas, tipos, lint, compilación y diff correctos; recorrido visual confirmado en Chrome. Cinco pruebas nuevas comprueban representación, escape de contenido, categoría ausente y configuración del proveedor.
- Bloqueos resueltos: Artina instaló Leaflet y tipos y arrancó Vite desde su terminal, porque el servidor iniciado desde el entorno del asistente no era accesible desde Chrome. Las teselas OSM tardaron en cargar y finalmente se visualizaron.
- Pendiente inmediato: Artina revisa la vista en `http://localhost:5173/map-preview.html` y realiza el primer commit.
- Pendiente posterior: contrato confirmado, integración y recorrido con API real.
