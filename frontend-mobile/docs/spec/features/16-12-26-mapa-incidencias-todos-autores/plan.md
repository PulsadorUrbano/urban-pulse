# 2026-12-16 — Plan: cargar todas las incidencias en el mapa ciudadano

- Desarrollador responsable: pendiente de asignar.
- Asistente de IA: Codex. Modelo exacto no disponible en la sesión.
- Especificación: [Contrato y criterios](spec.md).
- Base revisada: `dev`, commit `d9e2832be6b0a5919ae81cc6ff1b5850b67e6404`.
- Rama: `feature/mapa-incidencias-ajena-frontend-movil`, creada desde `dev` conforme a `CONTRIBUTING.md`.
- Estado: documentación ajustada tras revisión; implementación y validación del cambio pendientes.
- Objetivo: al abrir `/map`, recuperar todas las incidencias de todos los autores, sin máximo total de elementos ni de páginas.
- Arquitectura: reutilizar endpoint geográfico, servicio HTTP, hook de carga, filtros, clustering y fichas existentes. Incorporar continuación de puntos en backend como dependencia del requisito de carga completa.

## Restricciones generales

- Esta entrega aplica los ajustes de revisión al spec y al plan y los prepara en la rama solicitada; no cambia código, migraciones, dependencias, configuración ni contratos implementados.
- No crear commits, push, PR ni despliegue sin petición. No modificar la base real para verificar documentos.
- La implementación móvil conserva TypeScript estricto y la lógica de datos fuera de `src/app/`. El backend sigue sus instrucciones de idioma, organización y unitarias.
- No añadir paquetes ni copiar datos personales a fixtures. No borrar lógica mock pendiente de cobertura ni versionar credenciales.
- No limitar el total con `MAX_INCIDENT_PAGES`, un número máximo de marcadores, un radio, el viewport, un `slice` o la primera página. Cada página tendrá un tamaño acotado y se continuará hasta terminar.
- Mantener «Mis incidencias», permisos privados y ámbito municipal. El mapa ciudadano compartido no es una autorización de acceso al detalle ajeno.
- Mantener la política de fallback de red con aviso; nunca mezclar un conjunto parcial del backend con el mock.

## Preparación y diagnóstico realizado

- [x] Revisar hook, servicio, pantalla, clustering, filtros y carga de fotos/miniaturas.
- [x] Revisar controlador, servicio, tipos, pipe y ficha del endpoint geográfico.
- [x] Confirmar que civic vinculado tiene ámbito global en backend y el móvil filtra por su `civicId`.
- [x] Identificar el límite de respuesta sin cursor como dependencia adicional para la carga completa.
- [x] Registrar el requisito posterior del usuario: sin máximo total de elementos.
- [x] Aplicar la revisión de simplicidad: sustituir el flujo del mapa propio y retirar sus adaptadores sin consumidores, conservando el listado personal y la utilidad de concurrencia de grupos.
- [x] Aplicar el ajuste de corrección: señal opcional de cancelación desde el hook hasta HTTP y separación entre cancelación externa y timeout interno.
- [x] Revisar `CONTRIBUTING.md`: prefijo `feature/`, base `dev` y nombre solicitado `mapa-incidencias-ajena-frontend-movil`.
- [ ] Antes de implementar, comprobar la rama definitiva y preservar los cambios locales del usuario, especialmente la configuración de Expo corregida en su máquina.
- [ ] Revisar versiones y documentación oficial/Context7 si la implementación utiliza una API de biblioteca nueva. No actualizar dependencias por este cambio.

### Evidencia diagnóstica previa, sin cambios funcionales

| Comprobación realizada el 2026-12-16 | Resultado | Alcance real |
| --- | --- | --- |
| Vitest: servicio, controlador y pipe del mapa | 88 pruebas correctas | Incluye ciudadanos distintos y ausencia de filtro SQL por autor. Dobles de PostgreSQL. |
| Jest: servicio de incidencias móvil | 146 pruebas correctas | Contrato actual; el servicio del mapa sigue usando el listado propio. Red simulada. |
| Jest: hook del mapa móvil | 29 pruebas correctas | Flujo actual de identidad, carga y recarga. Red simulada. |
| Acceso al backend del usuario | No accesible desde este entorno | No se ha validado HTTP ni PostGIS contra su base real. |

Esas cifras son evidencia del diagnóstico, no validación de la implementación propuesta. No se ejecutan nuevas suites solo por escribir estos documentos.

## Mapa de archivos previstos

Rutas desde la raíz del repositorio. La lista es un plan y no implica archivos ya modificados.

| Área | Archivos | Responsabilidad |
| --- | --- | --- |
| Backend | `backend/src/incidents/types/mapa-incidencias.ts`, `pipes/mapa-incidencias.pipe.ts`, `controllers/mapa-incidencias.controller.ts`, `services/mapa-incidencias.service.ts` | Continuación de puntos, validación y permiso público de detalle. |
| Contrato | `backend/docs/spec/endpoint/get-incidents-map/README.md` | Documentar la ampliación cuando se implemente. |
| Servicio móvil | `frontend-mobile/src/services/incident.service.ts`, `src/types/incident-map.ts` | Carga global paginada, desduplicación y bandera de permiso. |
| Estado móvil | `frontend-mobile/src/hooks/use-map-incidents.ts` | Identidad, carga completa, `AbortController` por ejecución, recarga y errores. |
| HTTP compartido | `frontend-mobile/src/services/http.ts`, `src/__tests__/services/http.test.ts` | Respetar `init.signal`, distinguir cancelación de timeout y comprobar regresiones de consumidores existentes. |
| Fotos y grupos | `frontend-mobile/src/hooks/use-incident-map-detail.ts`, `use-incident-group-thumbnails.ts` | Evitar peticiones privadas sin permiso y mantener aislamiento. |
| UI | `frontend-mobile/src/app/(tabs)/map.tsx`, `src/components/incident-map-sheet.tsx`, `incident-map-group-sheet.tsx` | Conectar carga, categorías, ficha pública y estados de carga/vacío. |
| Filtros | `frontend-mobile/src/utils/map/incident-map-filters.ts` | Incluir todos los estados por defecto, conservar filtros explícitos. |
| Mock | `frontend-mobile/db.example.json` | Fixtures ficticios de dos autores si falta cobertura representativa. |
| Pruebas backend | `backend/test/incidents/{services,controllers,pipes}/mapa-incidencias.*.spec.ts` | Paginación y autorización. |
| Pruebas móviles | `frontend-mobile/src/__tests__/{services,hooks,components,app/tabs,utils/map}/` | Carga completa, permisos, filtros y regresiones. |

## Tarea 1: ampliar la continuación del recurso ligero en backend

**Criterios:** CA1, CA3, CA6, CA10. Dependencia previa de la carga completa móvil.

- [ ] Implementar la ampliación propuesta en la especificación dentro del área backend; no inventar este contrato en el consumidor ni presentarlo como ya desplegado.
- [ ] Añadir `after` opcional solo para puntos, validación UUID y `nextAfter` cuando queden resultados. Conservar ámbito, bbox y filtros antes del límite.
- [ ] Mantener ID ascendente con comparación estricta `id > after`; consultar una fila adicional por página para detectar continuación. No usar offset ni depender de que el cursor exista todavía.
- [ ] Calcular `canViewDetail` con la autorización efectiva del detalle; no devolver autor, credenciales, dirección ni historial. Mantener las comprobaciones en el propio endpoint privado.
- [ ] Probar páginas consecutivas con autores mezclados, agotamiento, cursor eliminado, ventanas vacías, UUID inválido, parámetros repetidos, cursor con clusters y todos los roles actuales.
- [ ] Verificar que cambiar de ciudadano no cambia el conjunto público, aunque sí el permiso de detalle de cada punto.
- [ ] Actualizar la ficha vigente y ejemplos. No se prevén migraciones ni cambios Prisma: solo consulta y serialización.

## Tarea 2: servicio de carga global sin máximo total

**Criterios:** CA1–CA4, CA7, CA10. Depende de la tarea 1.

- [ ] Añadir `fetchMapIncidents(civicId, token, signal?: AbortSignal)` y cambiar el consumidor del mapa; conservar `fetchMyIncidents` para el listado personal.
- [ ] Migrar los casos relevantes del servicio, hook y recarga por foco al flujo global. Después de verificar que no quedan consumidores, retirar `fetchMyMapIncidents`, `MAP_DETAIL_CONCURRENCY`, `toMapIncident`, `summaryToMapIncident` y sus imports exclusivos; eliminar solo las pruebas del contrato sustituido, manteniendo cobertura equivalente de errores y coordenadas.
- [ ] Conservar `runWithConcurrency` y las pruebas de la utilidad porque el hook de miniaturas de grupos la utiliza. Retirar `isUnresolvedIncident` solo si queda sin consumidores al eliminar la exclusión de estados; no mantener utilidades productivas únicamente por sus pruebas.
- [ ] Consultar la ventana mundial con zoom de puntos y recorrer toda la continuación, sin filtros iniciales de autor o estado.
- [ ] Reunir por ID todos los puntos y resolver categorías con el catálogo existente; no consultar un detalle por marcador.
- [ ] Validar que el cursor avance y que un resultado truncado tenga continuación válida. Lanzar error si el contrato no permite continuar; no devolver un éxito parcial ni aplicar un máximo fijo de páginas.
- [ ] Preparar pruebas de 2.501 registros, registros duplicados entre páginas, más páginas que el antiguo máximo, última página vacía, cursor repetido/retrocedido/ausente y respuesta inesperada de clusters.
- [ ] Probar 401, 403, 503, fallo de red inicial/intermedio y sesión ausente. El fallback, cuando corresponda por red, reemplaza todo el conjunto con mock y muestra su origen.

## Tarea 3: ciclo de vida y filtros del mapa

**Criterios:** CA4, CA5, CA7–CA9.

- [ ] Cambiar el hook del mapa al servicio global sin usar `civicId` para filtrar resultados.
- [ ] Mantener carga activa hasta completar la colección. Conservar el último resultado completo solo en recargas de la misma sesión y actualizar el índice local una vez por colección completa.
- [ ] Crear un `AbortController` por ejecución del efecto y pasar su señal al servicio. Cancelarlo en el cleanup, por cierre de sesión, cambio de identidad/token, desmontaje o nueva recarga; no basta con ignorar el último `setState`.
- [ ] Adaptar `fetchWithTimeout` para respetar `init.signal` junto a su timeout interno, sin alterar su firma ni añadir otro wrapper. Una cancelación externa debe salir como cancelación, sin traducirse a timeout ni activar fallback. Limpiar timer y listeners al terminar.
- [ ] Propagar la señal a todas las páginas y solicitudes mock de la ejecución; comprobar cancelación antes de cada solicitud y tras cada espera, incluida la lectura del cuerpo.
- [ ] Probar señal ya cancelada, cancelación durante una página y entre páginas, cancelación durante fallback, timeout interno y consumidores sin señal. Verificar que no se solicita la página siguiente ni se inicia fallback tras cancelar.
- [ ] Sustituir la exclusión automática de resueltas/cerradas por filtros explícitos de categoría y antigüedad. Revisar textos y especificaciones históricas afectadas sin borrar su historia.
- [ ] Conservar recarga por foco, colores, clusters, grupos, modo zen y ubicación. Mover la cámara no solicita otro subconjunto.
- [ ] Probar resultados tardíos entre cuentas, reintentos, cancelación, vacío real y filtros sobre todos los estados.

## Tarea 4: resúmenes ajenos y detalles permitidos

**Criterios:** CA6, CA10.

- [ ] Incluir `canViewDetail` en los tipos del mapa; tratar su ausencia como permiso desconocido, sin asumir acceso.
- [ ] Conservar todas las incidencias del grupo, pero pasar al cargador de miniaturas solo IDs autorizados.
- [ ] No llamar al detalle privado para una selección ajena. Mostrar el resumen disponible y omitir la acción «Ver detalle» y el estado engañoso «Sin imágenes».
- [ ] Conservar fotos, reintento y navegación al detalle propio. El permiso de la respuesta es informativo y no sustituye la autorización del servidor.
- [ ] Probar selección propia/ajena, cambios rápidos de selección, grupo mixto y bandera ausente. Comprobar ausencia de llamadas privadas ajenas, no solo el texto de la ficha.

## Tarea 5: mock, regresiones y comprobación manual

**Criterios:** CA1–CA11.

- [ ] Preparar fixtures con dos ciudadanos, puntos propios/ajenos, estados abiertos/resueltos/cerrados, categoría nula y coordenadas incompletas.
- [ ] El mock global no filtra por ciudadano y mantiene el aviso de origen; las rutas privadas y «Mis incidencias» conservan su comportamiento.
- [ ] Ejecutar las suites pertinentes y las comprobaciones finales de cada área modificada. Registrar resultados reales; no reutilizar las cifras del diagnóstico como evidencia nueva.
- [ ] En un entorno de prueba, iniciar sesión con A, comprobar puntos de A/B y luego con B comprobar los mismos puntos. Verificar el propietario correcto de las acciones privadas.
- [ ] En Expo Go Android, mover la cámara a una incidencia lejana, usar filtros y modo zen, abrir un grupo mixto y crear otra incidencia antes de volver al mapa.
- [ ] Verificar una colección superior a una página sin truncamiento total, observando la secuencia de solicitudes y el conjunto final.
- [ ] Revisar tiempos y memoria con un conjunto representativo; documentar la medición sin introducir un recorte silencioso. Si no se completa, el fallo debe ser visible.

## Comprobaciones finales de la futura implementación

| Área | Comando o comprobación | Resultado |
| --- | --- | --- |
| Móvil | `pnpm test -- --runInBand` | Pendiente |
| Móvil | `pnpm run typecheck` | Pendiente |
| Móvil | `pnpm run lint` | Pendiente |
| Backend | `pnpm run build` | Pendiente |
| Backend | `pnpm run lint` | Pendiente |
| Backend | `pnpm test` | Pendiente |
| Funcional | Expo Go Android y cuentas A/B en entorno de prueba | Pendiente |
| Documentación de esta entrega | Rutas relativas, coherencia entre contrato/plan y `git diff --check` | 12 enlaces locales correctos, sin espacios sobrantes; diff revisado |

Los comandos se ejecutan dentro del área correspondiente. El ajuste backend se valida con unitarias; la comprobación HTTP A/B debe realizarse en un entorno disponible y autorizado, sin escribir en la base real del usuario solo para verificar documentación.

## Confirmación de implementación

- Fecha de revisión: 2026-12-16.
- Estado funcional: pendiente de implementación; CA1–CA11 pendientes de validar sobre el cambio.
- Resultado de esta entrega: únicamente especificación y plan con los ajustes de revisión aplicados en la rama solicitada. Ninguna ampliación de endpoint, migración, dependencia o cambio móvil implementado.
- Decisión relevante: carga sin máximo total; páginas internas acotadas, continuación hasta agotar datos y error explícito ante una interrupción.
- Dependencia conocida: el endpoint actual sin cursor no garantiza descargar todas las incidencias. No conectar el nuevo flujo como completo antes de resolver la tarea 1.
- Límite conocido: no hay instantánea transaccional entre páginas; las altas/cambios concurrentes se refrescan en una carga posterior.
- Verificación documental: 12 enlaces locales resueltos, sin marcadores de plantilla ni espacios sobrantes; `git diff --check` y revisión de archivos nuevos correctos. Solo se han creado estos dos documentos. No se repiten suites para un cambio exclusivamente documental.
