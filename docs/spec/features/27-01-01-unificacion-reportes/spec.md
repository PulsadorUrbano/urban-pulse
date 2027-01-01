# Especificación — Unificación de reportes en una incidencia normalizada

- Fecha: 2027-01-01. Estado: propuesta para revisión; no implementada.
- Macro-issue: #337. Requisito: #16. Ramas de trabajo según CONTRIBUTING.md.
- Decisión arquitectónica: [ADR 0008](../../../adr/0008-unificacion-incidencias.md).
- Plan: [plan.md](plan.md).
- Base contrastada: esquema Prisma de dev, diseño general, contratos de auditoría v1 y comunicación de notificaciones #302.

## 1. Objetivo y alcance

Distinguir la aportación original de cada ciudadano (reporte) del problema urbano operativo (incidencia normalizada). Una incidencia puede agrupar múltiples reportes; cada reporte pertenece exactamente a una incidencia activa. El personal municipal resuelve el problema una vez y cada ciudadano conserva acceso al suyo. El servicio de incidencias es propietario exclusivo de estos datos, reglas y transacciones; no se crea un microservicio de duplicados ni se comparten sus tablas con otros servicios.

Incluye detección asistida de coincidencias (RF16), confirmación humana, separación corregible, migración, API, web, móvil, mapas, métricas, auditoría y notificaciones. No incluye borrado de originales, fusión automática, reconocimiento visual, entrenamiento de modelos, servicios externos de IA, rediseño global de UI o cambios de infraestructura ajenos. El despliegue no forma parte de este documento.

## 2. Estado actual y restricciones

En dev, `Incident` tiene `civicId` obligatorio, título, descripción, categoría/activo urbano opcionales, estado, prioridad, asignaciones, localización, fotos e historiales de estado/prioridad/asignación. Las imágenes se suben en una operación aparte, con referencias a S3 y URLs autorizadas. Se deben respetar límites de título/fotos, restricciones de asignación, contratos de permisos y reglas actuales de no borrado. Estado de negocio: reported, validated, rejected, assigned, in_progress, resolved, reopened, closed. Prioridad: low, medium, high. La auditoría usa versión por incidencia y outbox transaccional; su consumidor v1 rechaza acciones/campos/versiones desconocidos. Notificaciones (#302) tiene cola propia e idempotencia por evento; la propuesta vigente de resolución contempla al creador de una incidencia, no múltiples autores.

## 3. Modelo propuesto (#338)

| Entidad | Responsabilidad |
| --- | --- |
| Incident (existente) | Mantener UUID operativo, título y descripción de trabajo, categoría, activo, ubicación canónica, estado, prioridad, asignaciones, historiales y versionAuditoria. Añadir ciclo de agrupación independiente ACTIVE / MERGED; no usar rejected para una fusión. |
| Report (nuevo) | UUID estable, autor, título, descripción, categoría/activo, ubicación y precisión, fecha y procedencia aportadas. Fotos asociadas al reporte. No contiene estado operativo duplicado. |
| ReportMembership (nuevo) | Relación actual reporte → incidencia, PK/unique por reportId, FK no eliminables. Cada Report tiene una relación obligatoria al confirmar la transacción; preferir FK activa NOT NULL en Report y una tabla de historial si simplifica las invariantes. No mantener dos fuentes de verdad de pertenencia. |
| ReportAssociationHistory (nuevo) | Registros append-only: reportId, caso anterior/nuevo, actor verificado (o servicio de migración), fecha, motivo, operationId y tipo. Conservar también alta y migración. No modificar historiales anteriores. |
| GroupingOperation (nuevo) | Identidad de operación y clave de idempotencia asociada a actor, acción, hash de petición y resultado. Registro de cambios de casos absorbidos y separación; permite recuperar resultado si falla respuesta. |

La propuesta mantiene Incident como caso operativo, no renombra las tablas actuales. En la primera fase se conserva el civicId existente como dato histórico, nunca como autorización del caso agrupado; no rellenar autores ficticios en un caso creado por separación. Definir su futura nulabilidad/semántica en migración. Report original mantiene las modificaciones legítimas que permita el contrato vigente (por ejemplo adición de fotos del propietario), no se sobrescribe durante una agrupación. Los datos normalizados del caso no destruyen las aportaciones originales.

Cada alta crea atómicamente un Report y su Incident inicial; ambos UUID pueden coincidir en espacios de entidades distintos para preservar el identificador de clientes existentes, sin confundir su semántica. Para registros anteriores se propone reportId = UUID Incident existente, conservando el caso y su UUID. No recrear una versión pasada de datos que no esté almacenada: el backfill captura los datos disponibles y mantiene los cambios históricos. Localizaciones originales se copian o se referencian de modo inmutable independiente de la ubicación operativa; no mover archivos S3 ni regenerar fotos. Añadir asociación de foto a Report y conservar referencias y claves de idempotencia históricas hasta retirada autorizada del contrato anterior.

Invariantes: no reporte huérfano ni vinculado a dos casos activos; caso ACTIVE tiene al menos un reporte; MERGED no tiene miembros activos ni admite mutaciones operativas; nunca borrar caso/reportes/historiales, ni permitir fusiones cíclicas. Una separación crea un nuevo caso (no reactiva un absorbido). Los IDs antiguos de reportes siempre resuelven a su asociación actual; el detalle municipal de caso absorbido devuelve historial y enlaces autorizados a sus destinos actuales, sin cadena de redirección mutable ni escritura sobre otro caso por sorpresa. Impedir acceso al caso destino si está fuera del ámbito. Los registros de auditoría previos siguen ligados a su UUID original.

## 4. Flujos y reglas de negocio (#340)

### 4.1 Alta y consulta
Ciudadano crea reporte con el contrato actual; recibe el identificador estable de reporte y el caso inicial. La carga de fotos sigue autenticada y ligada al reporte aunque este se agrupe entre el alta y la subida. El sistema puede sugerir similares de forma independiente, pero nunca bloquea el alta si falla.

### 4.2 Unificación
Personal autorizado selecciona caso destino y uno o más candidatos; el MVP ejecuta una fuente por operación. Vista previa muestra reportes, diferencias de estado, prioridad/asignación, ubicaciones y cantidad de fotos, sin revelar contactos. Confirmación requiere motivo y versiones esperadas de ambos casos; transacción revalida autorización/estado, mueve todos los reportes de fuente a destino, registra historial por reporte, marca fuente MERGED, conserva historiales de ambos y registra auditoría. Destino mantiene UUID, título, ubicación, estado y asignación. Regla conservadora propuesta para MVP: solo absorber fuentes reported/validated sin asignación en destinos activos no terminales (reported, validated, assigned, in_progress, reopened); no fusionar casos rechazados, resueltos, cerrados ni fuentes con trabajo en curso/asignaciones. Rechazar si prioridad destino es inferior a la fuente; antes de unir, personal autorizado puede elevarla por la API existente con motivo. Restricción impide perder una prioridad alta silenciosamente. Si activos urbanos conocidos son incompatibles, bloquear; categoría/ubicación discrepantes requieren advertencia explícita. No rebajar automáticamente ninguna prioridad ni trasladar asignaciones. Los casos complejos quedan para posterior revisión del equipo.

### 4.3 Separación
Personal autorizado selecciona un reporte de un caso con al menos dos reportes, proporciona motivo y confirma versión esperada. Si el caso es activo y no terminal, crear un nuevo Incident con ubicación/categoría/activo/título del reporte, estado reported, sin asignación y prioridad heredada provisionalmente (revisable por reglas existentes). Mover solo el reporte seleccionado; el caso original permanece operativo. El nuevo caso recibe UUID nuevo y evento inicial compatible con el nuevo contrato. No perder fotos, versiones ni trazas anteriores; no prometer deshacer acciones operativas pasadas. No separar último reporte ni casos terminales en MVP. La reasignación a otro caso se puede resolver mediante separación y posterior unión, no una mutación silenciosa.

### 4.4 Concurrencia y reintentos
Bloquear filas de casos en orden de UUID y miembros afectados, o serialización equivalente; coordinar también cambios de estado/asignación/prioridad y escritura de imágenes que afecten versiones. Todas las restricciones, historial y outbox se validan/guardan en una única transacción. Precondiciones de versión se basan en versión de agrupación/operativa que cubra cambios relevantes; documentar su incremento independiente de versión de auditoría si procede. Repetir misma clave idempotente/cuerpo devuelve mismo resultado sin nuevas versiones; misma clave y distinto cuerpo devuelve 409. Si una operación concurrente cambió la pertenencia, 409 con instrucción de recargar. Reintento transitorio acotado solo cuando no hubo commit; resultado incierto se reconcilia mediante la clave. Sin llamadas a RabbitMQ, S3 o HTTP en transacción.

## 5. Detección de similares (#339)

Candidatos de casos ACTIVE no terminales y dentro del ámbito del solicitante. Buscar mediante activo urbano compartido o distancia geográfica + ventana temporal; combinar categoría (si existe), diferencia de fechas y similitud de título/descripción. Propuesta MVP sin servicios externos: búsqueda SQL parametrizada con filtro geográfico (bounding box y distancia exacta), texto normalizado mediante palabras compartidas/trigramas según capacidades verificadas de PostgreSQL, y orden compuesto determinista. No comparar nombres, contactos ni fotos. Trato explícito de valores ausentes: omitir señal no disponible, renormalizar pesos y no asumir coincidencia. Activo conocido distinto impide sugerencia como mismo problema salvo revisión futura.

Valores iniciales solo para calibración: 100 m y 7 días, nunca reglas universales; configurar por categoría/activo, acordar con equipo. Priorizar mismo activo, luego distancia, tiempo y relevancia textual; devolver score explicable y razones, no probabilidad de equivalencia. Paginación estable con límite, sin consulta N+1, índices y EXPLAIN con volumen representativo. Medir precisión@k y cobertura por categoría sobre conjunto anotado con positivos/negativos (problemas próximos pero distintos, recurrencias, campos faltantes); acordar umbrales de aceptación antes de activar. Sin unión automática ni dependencia del servicio de candidatos para crear reportes.

## 6. API propuesta y compatibilidad

Rutas orientativas a ratificar conforme a los contratos del repositorio. Validar UUID, paginación, límites y propiedades desconocidas; documentar DTO/OpenAPI y respuestas de error (400/401/403/404/409). Para evitar enumeración, ofrecer 404 para recursos no visibles conforme a la política existente.

| Endpoint | Finalidad |
| --- | --- |
| POST /incidents (existente) | Alta transaccional de reporte y caso, respuesta anterior compatible más reportId/incidentId cuando permita negociación. |
| GET /reports/mine | Reportes propios paginados, con resumen de caso actual. |
| GET /reports/:reportId | Reporte propio o personal autorizado y resumen del caso. |
| POST /reports/:reportId/images | Incorporación de fotos al reporte; conservar adaptador de POST /incidents/:id/images y sus límites/idempotencia. |
| GET /incidents/:id/reports | Reportes del caso, paginados; solo personal autorizado. |
| GET /incidents/:id/duplicate-candidates | Sugerencias dentro del ámbito, razones, paginación. |
| POST /incidents/:targetId/merge | {sourceIncidentId, expectedTargetVersion, expectedSourceVersion, reason}; Idempotency-Key; devuelve resultado y versiones. |
| POST /incidents/:id/reports/:reportId/split | {expectedVersion, reason}; Idempotency-Key; devuelve reporte y nuevo caso. |

GET /incidents y el mapa municipal devuelven casos ACTIVE sin duplicados. GET detalle municipal de MERGED es histórico de solo lectura y no acepta PATCH; detalle de ciudadano histórico con ID de su reporte resuelve asociación mediante permiso del reporte, nunca por ser autor del caso destino. Mantener el contrato de Mis incidencias y las URLs móviles actuales mediante adaptadores documentados y pruebas con versiones anteriores, con fecha de retirada posterior acordada. Si GET /incidents/:id cambia de semántica según autenticación, separar claramente DTO/proyección y documentar; nunca entregar el DTO municipal completo a ciudadanía.

## 7. Seguridad y privacidad

MVP propuesto: admin/administrative autorizados a fusionar/separar dentro del ámbito que ya tengan, department/team/technician solo consulta según su ámbito existente; auditor consulta eventos según permiso y no muta; civic solo su propio reporte y resumen público/permitido del caso. Validar permisos de fuente y destino independientemente en cada petición, no confiar en IDs o roles proporcionados en cuerpo ni en botones de UI. El mapa y las estadísticas filtran ámbito antes de agrupar. No exponer contactos, autores de terceros, descripción original privada, fotos ajenas sin permiso, o listas/contadores que revelen casos fuera de ámbito. URLs firmadas preservan autorización y caducidad; no hacer público S3. Registrar actor real del JWT, motivo obligatorio acotado y correlación; no registrar texto libre personal en logs. Validar sin DEV_MODE.

## 8. Auditoría y notificaciones (#341–#342)

Auditoría: acordar contrato v2 o nueva acción compatible únicamente tras desplegar soporte de consumidores, conservando lectura v1 sin reinterpretación. Propuesta: acciones de caso absorbido, membresías movidas y nuevo caso por separación con IDs, actor, motivo, before/after, operationId/correlationId y versión de cada incidencia afectada. Un evento por modificación relevante de caso (o lotes acotados deterministas si membresías superan tamaño), sin exceder 64 KiB; versionar por caso y ordenar bloqueo. Mantener historial de membresía en origen incluso si auditoría cae. Guardar evento y cambios SQL en misma transacción; publicar asincrónicamente con el mecanismo outbox existente, replay idempotente y DLQ; nunca enviar datos de contacto, ubicación precisa, fotos, URLs o payload HTTP. Pruebas de retrocompatibilidad, entrega duplicada/desordenada y consulta histórica de casos absorbidos.

Notificaciones: coordinar #302. La resolución de un caso genera avisos a los distintos ciudadanos con reportes asociados en el momento de la transición, no a los miembros actuales consultados tardíamente. Mantener snapshot mínimo de destinatarios (IDs) en incidencias ligado al eventId, accesible solo por contrato HTTP interno autenticado de notificaciones; no incluirlo en contrato estricto de auditoría. Capturar membresía y evento en la misma transacción, resolver destinatarios sin acceso directo a la DB de incidencias, excluir usuarios no elegibles conforme al contrato. Deduplicar por (eventId, destinatario, canal según contrato) incluso si el mismo autor aportó varios reportes; deep link al caso/reporte autorizado, preferir identificador de reporte propio determinista. No emitir avisos de alta ordinaria al crear por separación ni avisos de resolución para fusiones, no notificar fusión/separación por defecto. Si se amplía esa política, acordar acciones y plantillas sin datos ajenos. Entrega al proveedor puede repetir si cae después del envío: no prometer exactamente una vez.

## 9. Web, móvil y métricas (#343–#344)

Web: caso operativo único en lista y mapa; mostrar cantidad de reportes, acceso a cada original según rol, candidatos explicados y vista previa antes de unir o separar; motivo, estado de operación, errores, recarga tras 409 y enlace histórico. Mantener orden prioridad/pendientes y colores de clusters por máxima prioridad de casos activos según política vigente. No contar casos absorbidos ni repetir por joins. Móvil: Mis incidencias se centra en aportaciones propias, cada reporte muestra estado/prioridad permitidos del caso relacionado y referencia estable. Si dos reportes propios pertenecen al mismo caso, etiquetarlos como relacionados sin perderlos. Mapa público muestra casos visibles; preservar enlaces de notificaciones y navegación de fotos. Estados loading, vacío, error y ausencia de permiso; accesibilidad y pruebas en móvil y web.

Métricas separadas: casos activos por estado/prioridad/asignación, reportes recibidos por fecha/autor permitido, reportes por caso y casos absorbidos (auditoría, no carga operativa). Fecha de reporte no equivale a fecha del caso; filtros sobre entidad correcta; evitar doble conteo por joins. Las series históricas distinguen antes/después de migración y no inventan agrupaciones retrospectivas.

## 10. Migración y operación

Migración expandir–backfill–validar–activar; no resetear Prisma ni DB. Tablas/columnas primero aditivas; conservar FKs, triggers anti-borrado, UUID, imágenes y eventos existentes. Backfill por lote reanudable e idempotente: un Incident original → un Report y asociación original; registrar actor de migración y fecha real del backfill, sin publicar avisos/altas históricas ni fingir eventos previos. Validar recuentos, referencias, checksums de campos relevantes, localizaciones/fotos/historias, casos sin reporte, IDs y consultas; resolver anomalías sin borrar. Coordinar escrituras durante backfill con doble escritura transaccional validada o ventana de mantenimiento acordada; no mezclar versiones incompatibles. Activar agrupación y nuevos eventos mediante flag apagada inicialmente, después de desplegar consumidores compatibles. Copia de datos anonimizada, backup probado y runbook de reanudación. Tras primeras fusiones volver a código antiguo no es rollback seguro: desactivar mutaciones, conservar esquema y datos, aplicar corrección hacia delante o recuperación validada con conciliación de escrituras posteriores; no restaurar ciegamente perdiendo actividad. Retirada de columnas/contratos antiguos fuera de MVP.

## 11. Criterios de aceptación verificables (#345)

| ID | Evidencia esperada |
| --- | --- |
| AC01 | Dos ciudadanos crean reportes y se unen: exactamente un caso visible en cola/mapa, dos reportes originales con fotos, autor y fecha conservados. |
| AC02 | Ambos consultan estado del caso desde su reporte; ciudadano A nunca ve fotos/autor privado de B. |
| AC03 | Separación crea nuevo caso, mueve solo reporte elegido, conserva historial y deja ambos visibles. |
| AC04 | Fusión prohibida por estado/asignación/prioridad/ámbito devuelve error sin mutación ni evento; no se borra fuente. |
| AC05 | Dos uniones concurrentes de misma fuente, transición de estado simultánea y reintento idempotente: una operación válida, ningún huérfano/doble relación y versiones coherentes. |
| AC06 | Candidatos deterministas, razones, paginación, ámbito y ausencia de coincidencias; fallo del detector no impide alta. |
| AC07 | Migración reanudable preserva IDs, fotos, localizaciones, históricos y contratos previos; validación en copia representativa. |
| AC08 | Broker/consumidor caídos no impiden operación; outbox recupera, audit-db ingiere v1/v2, reentregas sin duplicados lógicos, correlación y versiones visibles. |
| AC09 | Resolver caso agrupado notifica una vez por ciudadano elegible y evento aunque tenga varios reportes; cambio de membresía posterior no cambia snapshot; enlace funcional. |
| AC10 | Web y móvil presentan conteos correctos, estados y errores; pruebas E2E sin bypass. |
| AC11 | Rendimiento sobre volumen objetivo documentado (incluida muestra de 50.000 casos), planes SQL, latencia p95 y presupuesto fijados tras baseline; sin regresiones acordadas. |

## 12. Decisiones pendientes de aprobación

D1 creación inicial por cada reporte y IDs compatibles (propuesta anterior); D2 roles y ámbitos exactos; D3 restricciones conservadoras de estados/priority y separación; D4 scoring y umbrales por categoría; D5 contratos v2 de auditoría/notificaciones y política de avisos; D6 estrategia de migración/ventana, conservación de datos operativos históricos y desactivación; D7 métricas, objetivos de latencia y retirada de adaptadores. La aplicación de cambios de esquema, permisos o despliegue requiere revisión del equipo. No se afirma que estas decisiones estén aprobadas.
