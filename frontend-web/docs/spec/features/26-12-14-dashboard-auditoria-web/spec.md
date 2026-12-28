# 2026-12-14 - Especificación: incorporar el dashboard de auditoría a la web

- Desarrollador responsable: Artina (`artina09`).
- Asistente de IA: Codex.
- Modelo de IA que creó la especificación: GPT-6; identificador técnico exacto no expuesto por el entorno.

- Rama: `feature/dashboard-auditoria-web`.
- Última actualización: 2026-12-14.
- Estado: aprobado expresamente por Artina el 2026-12-14; implementado y verificado según las evidencias del plan.
- Plan: [Plan de implementación](./plan.md).
- Referencias: [#273](https://github.com/PulsadorUrbano/urban-pulse/issues/273), subissues #274–#278, [diseño](../../../../../docs/disenyo/disenyo.md), [ADR 0011](../../../../../docs/adr/0011-microservicio-auditoria.md), [contratos](../../../../../docs/auditoria/contratos.md).

## Objetivo y decisiones vigentes

Permitir a administradores y auditores consultar las operaciones conservadas en auditoría, sus cambios y sus indicadores desde el panel web. El lector auditor es independiente de analyst y no adquiere permisos de gestión de incidencias.

- Alcance confirmado: acceso, cliente de consultas, historial, filtros, cursores, detalle, indicadores y estados de interfaz de #274–#278. Todos los cambios se limitan a `frontend-web/`.
- Decisiones propuestas para aprobación: entrada `?vista=auditoria`, auditor dirigido al dashboard al iniciar sesión, rango común obligatorio y visible de 30 días UTC inicialmente, detalle modal y navegación de historial mediante «Siguiente» y «Volver al inicio».
- No se ofrece historial sin rango temporal en esta fase: ambos extremos son obligatorios y el máximo común es 366 días naturales inclusivos. Evita que indicadores e historial representen rangos distintos.
- «Limpiar filtros» restablece los últimos 30 días UTC y elimina incidencia, actor y acción; no elimina el límite temporal. El rango no cambia automáticamente a medianoche; el botón vuelve a calcularlo al usarse.
- Fuera de alcance: backend, móvil, migraciones, nuevas acciones, exportación, carga, objetivos de latencia, operación general, cloud y recorrido completo de negocio #279. No se modifican los verificadores anteriores.
- Suposiciones por validar: decisiones de navegación y representación de esta propuesta. No se presupone que los servicios estén disponibles.

## Contexto verificado

- Árbol inicial limpio en `feature/consultas-auditoria`, punta `03b355f6d83af609385618b747adb3abc04b7e23`; contiene `ae0de8f` y los cinco commits de #267 indicados en la petición.
- Comprobación nueva en GitHub del 2026-12-14: #292, #293 y #295 integradas; #296 y #297 abiertas, con puntas `ae0de8f` y `03b355f` respectivamente. Rama de esta tarea creada desde #297; conserva su dependencia.
- `git fetch origin` falla por DNS (`Could not resolve host: github.com`); no se considera actualizada `origin/dev`. Su referencia local apunta a `e13ded05`. Revalidar referencias antes de entregar la PR.
- `App.tsx` selecciona pantallas mediante estado local y `?incidencia=...`; monta el listado para todo usuario admitido. `AppHeader` admite acciones adicionales. El auditor requiere una rama de navegación propia que no monte el listado ni consulte categorías/mapa/incidencias.
- `UserRole`, el validador de roles y `WEB_PANEL_ROLES` todavía no reconocen auditor. Se ampliarán de forma explícita sin cambiar `isAdministrativeRole`.
- `useAuth`, `auth.service.ts`, `session-storage.service.ts` y `token.service.ts` gestionan la sesión existente. El cliente nuevo reutilizará sus JWT y las utilidades de `http.ts` (timeout, Bearer, `readJson`, `isRecord`).
- React `^19.2.8`, Vite `^8.3.0`, TypeScript `^5.7.0`, Vitest `^5.0.5`, Tailwind `^3.4.19`, lucide-react `^1.55.0`, npm y `package-lock.json`. Sin librería de gráficos: no se necesita incorporar ninguna.
- Se han leído las fichas públicas y el controlador, guard, validación de consultas y validación de respuestas reales del backend. Los documentos históricos de diseño no sustituyen estos contratos implementados.

## Contrato de datos (backend real + mock)

### Backend real (consumo)

| Método y ruta | Entrada y formato | Respuesta correcta | Referencia |
| --- | --- | --- | --- |
| `GET /audit/events` | Filtros comunes, `limit` y cursor opcional | `{items, limit, nextCursor, coverageStartedAt, consistency}` | [Listado](../../../../../backend/docs/spec/endpoint/get-audit-events/README.md) |
| `GET /audit/events/:eventId` | UUID v4, sin query | Evento v1 original más `receivedAt` | [Detalle](../../../../../backend/docs/spec/endpoint/get-audit-events-eventid/README.md) |
| `GET /audit/statistics` | Filtros comunes y `granularity` | `{total, byAction, series, from, to, granularity, coverageStartedAt, consistency}` | [Indicadores](../../../../../backend/docs/spec/endpoint/get-audit-statistics/README.md) |

Identidad: Bearer real y usuario existente, activo y con rol actual admin/auditor según la base principal, incluso con DEV_MODE. La interfaz no sustituye la autorización del servidor. No incorpora credenciales internas ni consulta directamente audit-service.

| Parámetro | Validación de formulario y serialización |
| --- | --- |
| `incidentId` | Opcional, UUID con versión 1–8 y variante válida; normalizado a minúsculas |
| `actorType` | Opcional, `user` o `service` |
| `actorId` | Opcional; requiere tipo. UUID para usuario; exactamente `backend.priority` para servicio |
| `action` | Opcional; una de las cinco acciones v1 |
| `from`, `to` | Días reales `YYYY-MM-DD`, años 0001–9999, UTC, ambos obligatorios en esta UI, orden válido, máximo 366 días inclusivos |
| `limit` | 20 inicialmente; selector 20/50/100, solo listado; cambiarlo reinicia la navegación por decisión de UI |
| `cursor` | Solo el valor opaco devuelto por el servidor, hasta 4096 caracteres; nunca se interpreta ni construye |
| `granularity` | `day` inicialmente; `day`, `week` o `month`, solo estadísticas |

Los filtros se combinan por intersección. Se mantienen borrador y filtros aplicados separados: editar no consulta; «Aplicar» valida y actualiza ambos recursos. Los campos opcionales vacíos se omiten mediante una lista explícita de parámetros con una única aparición. No se transforma una fecha de formulario desde la zona local.

El listado está ordenado por `occurredAt DESC, eventId DESC`. `incidentVersion` es entero JSON seguro positivo. Sus resúmenes no incluyen motivo ni cambios. No hay instantánea entre páginas ni garantía de completitud cuando `nextCursor=null`; las entregas tardías pueden necesitar «Actualizar» desde el inicio. Incidencia sin eventos es vacío válido, sin comprobar su existencia.

Las estadísticas se calculan sobre todos los eventos filtrados, nunca sobre la página descargada. Incluyen cinco acciones y períodos con cero; total y sumas coherentes en una misma respuesta. Intervalos UTC `[start,end)`, semanas desde lunes y meses desde día 1, con extremos recortados al rango. Listado e indicadores son consultas independientes y pueden observar entregas diferentes.

Errores públicos: 400 `AUDIT_INVALID_QUERY`, 401 `AUDIT_UNAUTHENTICATED`, 403 `AUDIT_FORBIDDEN`, 404 `AUDIT_EVENT_NOT_FOUND` en detalle y 503 `AUDIT_UNAVAILABLE`. Cuerpo `{statusCode, code, message, correlationId}`. Error de red, timeout o 502/504 del proxy se muestra como indisponibilidad. Una respuesta mal formada es error de contrato, nunca vacío. Correlación de error y correlación histórica se etiquetan por separado.

### Mock (`src/mocks/`)

No se añade respaldo simulado a auditoría, ni siquiera en desarrollo. Una sesión mock no accede al dashboard ni envía consultas. Los dobles de Vitest comprueban casos aislados y no acreditan integración real. El fallback del login existente se conserva.

| Campo | Tipo | Obligatorio | Validación y normalización | Omisión y null |
| --- | --- | --- | --- | --- |
| `actor` | Usuario `{type,id,role}` o servicio `{type,id}` | Sí | Roles históricos v1, sin incorporar auditor como productor; servicio `backend.priority` | Servicio sin rol |
| `reason` | `{text,truncated}` | Sí en detalle, nullable | Texto plano, hasta 1000 puntos de código, indicador de truncado | null: «Sin motivo registrado» |
| `changes` | Campos permitidos con `{before,after}` | Sí en detalle | Valores según acción, identificadores, estados, prioridades o arrays de UUID | null: «Sin valor»; clave no aplicable no inventada |
| `coverageStartedAt` | Instante UTC o null | Sí en listado/estadísticas | Se respeta el valor del servidor | Actualmente null: inicio de cobertura no confirmado |
| `consistency` | `eventual` | Sí | Literal del contrato | No admite ausencia |
| `nextCursor` | string o null | Sí en listado | Cursor opaco | null deshabilita siguiente, sin afirmar historial completo |

## Contrato de UI y navegación

- Acceso «Auditoría» solo para admin/auditor con sesión backend. Admin conserva la entrada habitual a incidencias y puede alternar con auditoría; auditor entra directamente a auditoría. Otros roles con enlace directo reciben acceso denegado sin lanzar consultas de auditoría. Ciudadanía conserva su rechazo de acceso al panel.
- La navegación reconoce `?vista=auditoria` al cargar y al navegar atrás/adelante. No incluye filtros, cursores, motivos ni eventos en la URL. La vista explícita de auditoría tiene prioridad sobre `?incidencia` para no iniciar consultas ajenas.
- Se reutilizan cabecera, tema, confirmación de logout y tokens visuales. Se mantiene la identidad existente con acentos azules, superficies zinc y equivalentes claros/oscuros; diseño desde 375 px y controles con foco visible.
- Formulario etiquetado, resumen visible de filtros aplicados y aviso «Fechas en UTC». Errores junto al campo y foco en el primer inválido. Al cambiar tipo de actor se limpia su identificador incompatible.
- Historial con acción traducida, UUID de incidencia, tipo/identidad de actor, rol histórico cuando exista, versión, fecha de operación y primera recepción en UTC. No se inventan nombres ni se resuelven entidades mediante otras rutas.
- «Siguiente» reemplaza la página usando `nextCursor`; «Volver al inicio» repite la primera consulta. No hay número de página, total de páginas, offset ni botón anterior. No se acumula historial de páginas en memoria. Filtros, límite y actualización manual reinician cursor; granularidad solo cambia estadísticas.
- Detalle modal con `useDialogDismiss`, título accesible, foco inicial, trampa de Tab, Escape, cierre visible y retorno al disparador. Abrir/cerrar conserva filtros, página y desplazamiento del historial. Cerrar cancela la petición pendiente y descarta el detalle.
- Detalle: schemaVersion, UUID de evento/incidencia, versión, acción, actor, rol histórico, occurredAt, receivedAt, correlationId, motivo y comparación antes/después. Renderizado React como texto, nunca HTML; UUID largos con salto de línea. Arrays como listas, array vacío como «Lista vacía», null como «Sin valor», campo opcional no presente como «No incluido» cuando corresponda y pares iguales como «Sin cambio». Motivo truncado con aviso visible.
- Indicadores: total y cinco contadores por acción, evolución temporal con barras SVG sencillas y tabla accesible con los mismos intervalos y ceros. Selector día/semana/mes; intervalos identificados como inicio incluido y fin excluido. Sin dependencias nuevas.

## Tipos y datos mock

| Tipo nuevo o reutilizado | Campos y tipos | Relaciones, nulabilidad y valores iniciales |
| --- | --- | --- |
| `UserRole`, `SessionUser` | Unión existente más `auditor` | Roles de gestión existentes sin ampliación |
| Tipos de auditoría | Acción, actor discriminado, resumen, evento v1, pares de cambio | Nombres públicos del contrato sin traducir; campos obligatorios validados en ejecución |
| Filtros y consulta | Filtros comunes; listado con límite/cursor; estadísticas con rango/granularidad | Inicialmente últimos 30 días UTC, límite 20, día |
| Respuestas y error | Listado, estadísticas, error público tipado | Metadatos de cobertura y consistencia preservados |

- Almacenamiento: exclusivamente backend real. Eventos, respuestas, motivos y cursores solo en memoria de la vista, sin localStorage, sessionStorage, logs ni telemetría. Peticiones con `cache: 'no-store'`; no se introduce caché compartida.
- Ciclo de vida: desmontar y descartar datos al salir de auditoría, logout o cambio de identidad/token/rol. La sesión existente sigue su almacenamiento habitual. Respuestas antiguas se ignoran incluso si el transporte no llega a cancelar.

## Diseño mínimo

Separar componentes de filtros, historial, detalle e indicadores; hooks de dashboard y detalle; servicio HTTP y validadores; tipos y utilidades puras de fechas, filtros y formato. Identificadores nuevos en español por petición, conservando nombres públicos y los de las piezas reutilizadas.

Cada recurso tiene carga/error/resultado propios ligados a identidad y consulta. Cambiar filtros elimina inmediatamente los resultados de la consulta anterior y cierra detalle. Actualizar elimina datos previos y muestra carga: no se conserva información obsoleta durante fallos. Las respuestas fuera de orden se descartan con cancelación y comprobación de solicitud vigente. No hay polling.

Un 401 invalida todas las solicitudes, borra datos y cierra sesión con mensaje de reautenticación; incluye usuario inactivo. Un 403 invalida y vacía toda la vista de auditoría, bloquea consultas y muestra pérdida de permiso; puede ofrecer volver al acceso cerrando sesión para obtener el rol vigente. No reaprovecha datos ni permite reintentos bajo la autorización rechazada. Un 404 afecta solo al detalle y conserva filtros/página. Un 400 muestra consulta rechazada; 503/timeout/red ofrece reintento sin ceros ficticios. El reintento del dashboard refresca ambos recursos desde el inicio; el del detalle repite solo su consulta.

Aviso permanente: «Los cambios pueden tardar en aparecer. El inicio de cobertura no está confirmado; estos resultados no garantizan un historial completo». No se deduce cobertura del primer evento ni retraso de receivedAt−occurredAt. Si el servidor devuelve un inicio de cobertura, se muestra explícitamente su fecha UTC. No se afirma un retraso medido.

## Criterios de aceptación

1. Admin/auditor reales acceden por navegación y enlace directo; auditor entra sin consultar incidencias. Otros roles/mock no acceden ni disparan consultas. El rol auditor no obtiene permisos de analyst o administración.
2. Las tres rutas usan JWT, timeout, cancelación, validación de respuesta y no-store; sin secretos internos, persistencia de auditoría ni fallback simulado.
3. Rango inicial común de 30 días UTC, validaciones de UUID/tipo de actor/acciones/fechas reales y máximo 366 días; filtros aplicados idénticos en listado e indicadores, sin vacíos/repetidos ni límites de listado en estadísticas.
4. Paginación solo mediante cursor del servidor, orden preservado, reinicio al filtrar/limpiar/actualizar/cambiar límite y respuestas antiguas descartadas. Sin totales ni afirmaciones de completitud inventados.
5. Detalle íntegro y seguro, motivo truncado, null/ausencia/listas/igualdad distinguibles; carga, reintento, 404, teclado y retorno de foco sin perder la posición del historial.
6. Total, cinco acciones y serie del servidor con ceros, granularidad y tabla accesible. No se calculan indicadores con las páginas; una respuesta incoherente no se presenta como válida.
7. Carga inicial, actualización, vacío real y error se distinguen; no se muestran datos de filtros o sesiones anteriores, tampoco tras respuestas pendientes. 401/403 limpian todo; 400/404/503 se manejan según contexto.
8. Actualización manual y al aplicar filtros, sin polling; mensajes fieles de cobertura y consistencia eventual, sin retrasos ni completitud inventados.
9. Vista utilizable a 375 px y escritorio, tema claro/oscuro, etiquetas, foco y navegación por teclado; las pantallas anteriores conservan su comportamiento.
10. Comprobaciones automáticas, visuales y conexión real aislada registradas con su procedencia y limitaciones, sin atribuirse verificaciones históricas ni anticipar #279.

## Estrategia de verificación

Vitest en `src/__tests__/` reflejando las nuevas capas: servicio y guards, filtros UTC, hooks con promesas resueltas fuera de orden, acceso y navegación, detalle, indicadores y ciclo de sesión. Casos límite: fecha imposible/bisiesta, 366/367 días, actor incompatible, arrays vacíos, null y campo opcional, texto con etiquetas HTML, motivo truncado y respuestas mal formadas. Probar todos los roles vigentes, no solo un ejemplo denegado.

Ejecutar typecheck, lint, test y build del frontend, revisar diff/enlaces. Comprobar visualmente tema claro/oscuro, escritorio/móvil y teclado. Para conexión real, preparar dentro de frontend-web un entorno desechable de prueba con proyecto Compose único, PostGIS y audit-db independientes, puertos dinámicos, migraciones existentes, JWT/cuentas de prueba por rol y eventos v1 de prueba persistidos; arrancar backend/audit-service reales y Vite con proxy dirigido exclusivamente a ese backend. No reutilizar las bases habituales ni alterar código de los otros componentes. No incorporar RabbitMQ/outbox al recorrido de UI de esta issue.

Verificar login y lectura real para admin/auditor, denegación de otros roles, expiración, cambio de rol/inactividad con token todavía vigente, detalle/filtros/cursores/estadísticas, parada y recuperación de audit-service, logout y cambio de usuario. Las mutaciones de identidad para prueba solo se hacen sobre cuentas aisladas. Los datos se preparan antes de la revisión visual; las capturas y salidas no exponen JWT ni credenciales. Retirar contenedores de prueba conservando volúmenes.

Docker no responde en la comprobación inicial de este chat: no se encuentra el pipe de Docker Desktop. La integración queda pendiente de disponibilidad, no sustituida por dobles. Si los permisos o puertos impiden ejecutarla, proporcionar comandos concretos para Artina y registrar su salida como evidencia de Artina. Resultados y confirmación solo en [el plan](./plan.md#confirmación-de-implementación).
