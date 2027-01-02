# Documento de diseño — Urban Pulse

| Metadato | Valor |
|---|---|
| Estado | Borrador, pendiente de revisión y validación del cliente |
| Autoría | Equipo 13; responsables de las distintas funcionalidades |
| Fecha / última revisión | Diseño original: 2026-11-30; actualización de auditoría: 2027-01-02 |
| Iteración | Diseño de las funcionalidades de gestión y análisis de incidencias |
| Revisores | Equipo técnico y cliente; pendientes de aprobación |
| Referencias | [Arquitectura actual](../architecture.md), [despliegue](../deployment.md), [esquema de datos](../../backend/prisma/schema.prisma) y ADR enlazados en cada decisión |

## 1. Resumen ejecutivo

**Actualización de auditoría (2027-01-02):** el servicio, outbox, publicación, consumo, consultas y dashboard están implementados. La PR #331 está integrada en `dev`; la limpieza se revisa en la PR #349. Artina acepta el [ADR 0011](../adr/0011-microservicio-auditoria.md) como decisión de arquitectura. Esta actualización no acredita aceptación operativa del cliente ni cambia el estado de aprobación del resto del diseño. Las descripciones de partida de otras funcionalidades se conservan como contexto histórico y deben contrastarse con sus README.

Urban Pulse permite a la ciudadanía comunicar incidencias y al personal municipal gestionarlas. El diseño original plantea un dashboard con mapa e indicadores, almacenamiento externo de imágenes, unificación de reportes relacionados, un servicio de datos externos y otro de auditoría. La solución combina el backend con servicios independientes para contexto y auditoría, cada uno con su propia base de datos. El almacenamiento de imágenes y el flujo de auditoría están implementados; el estado de las demás funcionalidades se consulta en sus documentos vigentes. Los principales riesgos son una unión incorrecta de reportes, la dependencia de servicios externos y la complejidad operativa de los nuevos componentes.

## 2. Contexto y problema

- **Situación actual:** el backend y PostgreSQL gestionan incidencias, ubicaciones e historiales; la web permite consultar y gestionar incidencias, y el móvil permite comunicarlas. Las imágenes se almacenan en S3 y se consultan mediante CloudFront. Véanse la [arquitectura](../architecture.md), el [contrato de consulta](../../backend/docs/spec/endpoint/get-incidents/README.md) y la [guía de imágenes](../conexion-s3-fotos.md).
- **Problema de partida (2026-11-30):** faltaban el dashboard propuesto, el enriquecimiento con datos externos y el servicio independiente de auditoría; varios ciudadanos podían comunicar el mismo problema. Auditoría resuelve actualmente el registro y análisis de cambios mediante su servicio y dashboard; este diagnóstico original no representa el estado actual de las demás funcionalidades.
- **Motivación:** proporcionar al personal municipal una visión de las incidencias y de sus cambios, manteniendo trazables las aportaciones ciudadanas y añadiendo contexto territorial y meteorológico.

## 3. Objetivos, no objetivos y alcance

**Objetivos**

- O1. Mostrar a operadores y técnicos un mapa, indicadores y filtros de incidencias acordes con sus permisos.
- O2. Subir y consultar imágenes de incidencias mediante almacenamiento externo.
- O3. Relacionar reportes de distintos ciudadanos con una incidencia normalizada, conservando su trazabilidad.
- O4. Obtener y actualizar datos abiertos y meteorológicos en un microservicio con base independiente.
- O5. Registrar y analizar los cambios de las incidencias en un servicio de auditoría con base independiente, accesible a auditores y administradores.

**No objetivos**

- N1. Unir reportes automáticamente sin una confirmación municipal previamente acordada.
- N2. Incorporar todas las fuentes del portal de datos abiertos ni usar los datos externos para predecir la urgencia.
- N3. Rediseñar la identidad visual o implantar un sistema de notificaciones.

**Dentro del alcance:** web municipal, contratos y modelo del backend, imágenes en S3, asociación de reportes y los servicios de contexto y auditoría. **Fuera del alcance:** cambios de apariencia de la aplicación móvil, despliegue cloud de los nuevos microservicios y migraciones de imágenes históricas no acordadas.

## 4. Requisitos y drivers arquitectónicos

| ID | Tipo | Necesidad | Criterio de aceptación propuesto | Prioridad |
|---|---|---|---|---|
| RF-1 | Funcional | Dashboard municipal con mapa, indicadores y filtros | Consultar mapa, listado e indicadores con los mismos filtros y permisos. | Alta |
| RF-2 | Funcional | Almacenamiento externo de imágenes | Subir una imagen autorizada y recuperarla mediante un enlace temporal. | Alta |
| RF-3 | Funcional | Unificar reportes relacionados | Asociar dos reportes a una incidencia y consultar la relación en ambos sentidos sin perder sus datos. | Alta |
| RF-4 | Funcional | Contextualizar con datos abiertos y AEMET | Cargar datos de las fuentes seleccionadas y consultar su contexto y fecha. | Alta |
| RF-5 | Funcional | Auditar estados, cambios y actores | Consultar el historial y los indicadores como auditor o administrador; denegar el acceso a otros roles. | Alta |
| RC-1 | Restricción | Independencia de contexto y auditoría | Cada servicio dispone de su propia base de datos. | Alta |
| RQ-1 | Calidad | Evitar pérdida de actividad de auditoría | Interrumpir temporalmente el servicio y comprobar que los eventos pendientes se procesan al recuperarlo. | Alta |

Los umbrales de rendimiento y capacidad se acordarán con el cliente o se establecerán mediante mediciones; no se consideran resultados ya demostrados.

## 5. Arquitectura actual y dependencias

Los clientes móvil y web se comunican con el backend, que gestiona las incidencias en PostgreSQL. El backend guarda las referencias de imágenes y utiliza S3 y CloudFront para almacenarlas y servirlas. El listado y detalle actuales se describen en el [catálogo de endpoints](../../backend/docs/spec/endpoint/README.md).

El diseño añade un servicio que obtiene datos del [portal de Málaga](https://datosabiertos.malaga.eu/) y [AEMET](https://opendata.aemet.es/), y otro que recibe los cambios de incidencias para auditoría. Ambos tienen almacenamiento propio. El dashboard depende del backend y de un proveedor de mapas. Los diagramas existentes y la topología de partida se detallan en [arquitectura](../architecture.md) y [despliegue](../deployment.md).

## 6. Alternativas consideradas

| Decisión | Alternativa | Ventajas | Inconvenientes / evidencia |
|---|---|---|---|
| Dashboard | Descargar incidencias y calcular mapa e indicadores en el navegador | Menos consultas específicas en servidor. | Muchas peticiones y cálculos en el cliente para grandes volúmenes; el [listado actual](../../backend/docs/spec/endpoint/get-incidents/README.md) no incluye coordenadas. |
| Dashboard | **Propuesta:** mapa e indicadores calculados en servidor | Permite aplicar filtros comunes y acotar los datos enviados. | Requiere nuevas consultas y contratos; [ADR 0009](../adr/0009-arquitectura-dashboard-mapa-indicadores.md). |
| Imágenes | Cloudinary | Servicio externo ya utilizado previamente. | Capacidad insuficiente para el volumen previsto según la decisión del equipo. |
| Imágenes | **Elegida:** S3 privado y CloudFront | Almacenamiento externo y enlaces temporales. | Dependencia y costes de AWS; integración existente y [ADR 0007](../adr/0007-almacenamiento-fotos.md). |
| Reportes | Borrar duplicados o enlazar registros existentes | Menos cambios iniciales en el modelo. | Puede perderse información o resultar ambiguo cuál es el caso principal. |
| Reportes | **Propuesta:** separar reportes e incidencia normalizada | Conserva el origen de cada reporte y permite gestionar un solo problema. | Requiere adaptar datos y contratos; [ADR 0008](../adr/0008-unificacion-incidencias.md). |
| Contexto | Integrar las fuentes en el backend principal | Menos servicios que mantener. | No cumple la separación de base de datos del encargo. |
| Contexto | **Propuesta:** servicio independiente con base propia | Aísla la extracción y normalización de las fuentes. | Añade despliegue y operación; [ADR 0010](../adr/0010-microservicio-datos-externos.md). |
| Auditoría | Enviar cambios de forma síncrona o publicar tras guardar | Integración inicial sencilla. | Una caída puede bloquear la operación o dejar cambios sin evento. |
| Auditoría | **Aceptada e implementada:** evento pendiente transaccional y envío asíncrono | Permite reintentar sin perder el cambio registrado. | Añade infraestructura y retraso entre cambio y consulta; [ADR 0011](../adr/0011-microservicio-auditoria.md). |

Se comparan las alternativas por trazabilidad, aislamiento, complejidad y coste. Las elecciones propuestas requieren revisión; los ADR se enlazan como registro de las decisiones, no como prueba de aprobación.

## 7. Diseño propuesto

### 7.1. Visión y diagrama de contenedores

El siguiente diagrama conserva la solución prevista en el diseño original; el tramo de auditoría está implementado. El estado actual de sus componentes se detalla en [arquitectura](../architecture.md) y en los [diagramas C4](../c4/c4.md).

```mermaid
flowchart TB
    C[Ciudadanía] --> M[Aplicación móvil]
    U[Personal municipal] --> W[Web municipal]
    M --> B[Backend de incidencias]
    W --> B
    B --> DB[(Base de incidencias)]
    B --> S3[S3 privado]
    S3 --> CF[CloudFront]
    B -. consulta futura .-> CT[Servicio de contexto]
    CT --> CD[(Base de contexto)]
    CT --> EXT[Datos abiertos y AEMET]
    B --> Q[Mensajería y eventos pendientes]
    Q --> AU[Servicio de auditoría]
    AU --> AD[(Base de auditoría)]
    W -->|consulta autorizada| B
    B -->|consulta interna autenticada| AU
```

La extracción de contexto se plantea independiente; su integración con el backend se propone como fase posterior. La gestión básica de incidencias no depende de que el servicio de contexto esté disponible.

### 7.2. Interfaces y contratos

#### Dashboard municipal

La web compartirá filtros entre mapa, indicadores y listado. Se propone ampliar el contrato de consulta y añadir `GET /incidents/map` y `GET /incidents/summary`; el servidor aplicará el ámbito autorizado antes de calcular los resultados. El mapa podrá agrupar incidencias cuando el área contenga demasiados puntos. Los contratos concretos y los permisos por perfil requieren revisión. Véanse el [contrato actual](../../backend/docs/spec/endpoint/get-incidents/README.md) y el [ADR 0009](../adr/0009-arquitectura-dashboard-mapa-indicadores.md).

#### Servicio de imágenes

El backend recibe imágenes autenticadas mediante `POST /incidents/:id/images`, almacena los archivos en S3 y guarda sus referencias. Para consultarlas genera enlaces temporales de CloudFront. La [guía de conexión](../conexion-s3-fotos.md) y la [ficha del endpoint](../../backend/docs/spec/endpoint/post-incidents-id-images/README.md) describen la integración existente.

#### Unificación de incidencias

Se propone que el personal autorizado revise los posibles duplicados y relacione los reportes con una incidencia normalizada. Se necesitarán operaciones para consultar la relación en ambos sentidos, unir y separar reportes; sus rutas y formato aún deben definirse. Los reportes y su historial se conservarán. La detección de coincidencias, los permisos y la migración del modelo actual quedan pendientes de decisión. [ADR 0008](../adr/0008-unificacion-incidencias.md).

#### Datos externos

Un planificador extraerá y normalizará datos de AEMET y del portal de Málaga. Se proponen observaciones, predicciones y avisos meteorológicos; cortes de tráfico; contenedores y fuentes; barrios y población. La API de lectura propuesta incluirá `GET /v1/context` para consultar contexto por ubicación y tiempo y `GET /v1/sources` para consultar el estado de las fuentes. Cada respuesta indicará la fecha del dato y si está desactualizado. Las frecuencias concretas y las condiciones de uso deben confirmarse. [ADR 0010](../adr/0010-microservicio-datos-externos.md).

#### Auditoría

El backend guarda el cambio, su versión y su evento v1 en la misma transacción; un publicador lo envía con confirmación mediante RabbitMQ al servicio de auditoría, que conserva el historial inmutable en su propia base. El consumidor confirma tras persistir o conciliar un duplicado idéntico; conserva conflictos y agotados en fallidos. La web ofrece historial con filtros y cursor, detalle e indicadores mediante `GET /audit/events`, `GET /audit/events/:eventId` y `GET /audit/statistics` del backend. Este exige JWT real y rol vigente `auditor` o `admin` de un usuario activo; las consultas internas usan Bearer `AUDIT_INTERNAL_TOKEN`, sin acceso directo desde el navegador. Contrato implementado en [eventos y consultas](../auditoria/contratos.md); decisión aceptada en el [ADR 0011](../adr/0011-microservicio-auditoria.md).

### 7.3. Modelo y gestión de datos

- **Incidencias y reportes:** el backend es responsable de las incidencias. La propuesta distingue cada reporte original de la incidencia normalizada y conserva el historial de sus asociaciones. La correspondencia con los registros actuales requiere un plan de migración.
- **Imágenes:** la base principal guarda la referencia a cada imagen; el archivo reside en S3. Las URL de acceso son temporales.
- **Contexto:** la base del servicio almacena las fuentes normalizadas, sus fechas y resultados de extracción. Se decidirán la retención histórica y la posible asociación persistente con incidencias.
- **Auditoría:** la base independiente conserva eventos con incidencia, acción, actor, fecha y cambios; el historial es de solo adición, con unicidad de evento e incidencia/versión y bloqueo de UPDATE/DELETE/TRUNCATE. La retención definitiva queda pendiente; no hay borrado automático ni importación histórica. La cobertura global permanece desconocida (`coverageStartedAt=null`).

### 7.4. Fallos, concurrencia y resiliencia

Si falla la subida de imágenes, el backend intentará limpiar los objetos ya subidos y registrará los fallos de limpieza. La unión o separación de reportes debe actualizar la relación y su historial de forma atómica. Si una fuente externa falla, se conservará su última versión válida, identificándola como desactualizada. Los eventos pendientes de auditoría se reintentan tras una caída temporal; el consumidor concilia duplicados y conserva fallidos. Los límites de recuperación de auditoría están concretados en la [guía operativa](../auditoria/operacion.md); la continuidad depende de capacidad y persistencia de bases y broker.

### 7.5. Seguridad

El backend validará identidad y permisos para consultar o modificar incidencias. La unión de reportes no debe revelar datos personales de otros ciudadanos. S3 permanecerá privado y se emplearán enlaces temporales para las imágenes. El historial de auditoría exige usuario activo con JWT y rol vigente `auditor` o `admin`; el servicio interno usa un token propio y las métricas otro independiente. El proxy web bloquea `/api/internal` y sus subrutas; el acceso directo al backend debe limitarse en el entorno. HTTP se admite explícitamente en Compose local; fuera de un entorno confiable se requiere transporte protegido. Detalles en [contratos](../auditoria/contratos.md) y [observabilidad](../auditoria/observabilidad.md).

### 7.6. Operación y despliegue

La topología usa Docker Compose. Auditoría, su base, RabbitMQ y la tarea de migración están disponibles en el perfil opcional `audit`; publicación, consumo, consultas y métricas se activan por separado. Sus procedimientos de copias coordinadas, restauración SQL y desactivación conservando datos están documentados y ensayados con los límites de la [guía operativa](../auditoria/operacion.md). El despliegue cloud, sus costes, la copia física del broker y los permisos SQL de producción no quedan acreditados por esos ensayos. Las imágenes utilizan AWS y generan costes que deben controlarse.

## 8. Decisiones y trade-offs

| Decisión propuesta | Beneficio | Coste / consecuencia | ADR |
|---|---|---|---|
| Mapa e indicadores en servidor | Evita transferir todas las incidencias al navegador. | Nuevas consultas y contratos. | [0009](../adr/0009-arquitectura-dashboard-mapa-indicadores.md) |
| S3 privado y CloudFront | Almacenamiento externo y acceso temporal. | Dependencia de AWS y sus costes. | [0007](../adr/0007-almacenamiento-fotos.md) |
| Reportes separados de la incidencia normalizada | Conserva aportaciones y permite gestionar un caso común. | Migración y adaptación de clientes. | [0008](../adr/0008-unificacion-incidencias.md) |
| Servicio de contexto con base propia | Aísla la ingesta de fuentes externas. | Más componentes y datos potencialmente desactualizados. | [0010](../adr/0010-microservicio-datos-externos.md) |
| Auditoría asíncrona con base propia | Conserva actividad ante interrupciones temporales. | Consistencia eventual y operación de mensajería. | [0011](../adr/0011-microservicio-auditoria.md) |

## 9. Plan de implementación y migración

El siguiente plan es el original. Las fases de auditoría #246, #251, #257, #262, #267, #273 y #279 están implementadas; queda en revisión la limpieza #332 en la PR #349. Sus resultados y límites se registran en los planes de fase y en las guías enlazadas, sin reescribir las evidencias históricas.

1. Revisar con el cliente alcance, permisos y cuestiones abiertas; acordar contratos y criterios de aceptación.
2. Completar el dashboard sobre el backend actual y comprobar filtros, indicadores y permisos. Verificar la integración existente de imágenes y su configuración.
3. Diseñar y migrar las relaciones de reportes e incidencias sin perder datos; adaptar consultas y clientes.
4. Implementar los servicios independientes de contexto y auditoría, sus bases, cargas periódicas y comunicación con el backend.
5. Probar cada flujo, desplegar de forma controlada y documentar cómo desactivar los cambios y recuperar los datos si fuera necesario.

**Dependencias:** acceso y condiciones de las fuentes externas, configuración de AWS, decisiones de autorización y migración. **Compatibilidad:** los contratos existentes deben mantenerse o modificarse con una transición acordada para web y móvil.

## 10. Estrategia de verificación y evaluación

| Requisito | Prueba propuesta | Entorno y evidencia esperada |
|---|---|---|
| RF-1 | Aplicar filtros y comprobar mapa, indicadores, listado y acceso según rol. | Datos de prueba; resultados consistentes y acceso autorizado. |
| RF-2 | Subir y consultar una imagen; comprobar acceso denegado sin permiso. | Prueba integrada; en AWS real, enlace temporal y configuración de S3/CloudFront. |
| RF-3 | Unir dos reportes, consultar la relación y corregir una unión. | Base de prueba; reportes e historial conservados. |
| RF-4 | Cargar una fuente, consultar el contexto y simular una extracción fallida. | Datos de prueba y acceso a fuentes cuando sea posible; última versión válida identificada. |
| RF-5 y RQ-1 | Generar cambios, consultar como auditor y probar roles no autorizados; interrumpir y recuperar el servicio. | Entorno integrado; eventos completos, actor identificado y reintentos sin duplicados. |

Las pruebas locales no acreditan por sí solas la configuración real de AWS, los límites de las fuentes externas ni el rendimiento de producción. Auditoría tiene evidencias de [integración](../auditoria/pruebas-integradas.md), [carga local](../auditoria/carga.md) y [restauración SQL](../auditoria/operacion.md#resultado-verificado-2026-12-30), con sus fechas y límites originales. No se presentan como validación cloud ni como una nueva ejecución de la limpieza.

## 11. Riesgos, hipótesis y cuestiones abiertas

| ID | Tipo | Descripción e impacto | Acción / responsable propuesto |
|---|---|---|---|
| R-1 | Riesgo | Una unión incorrecta relaciona reportes de problemas distintos. | Confirmación municipal y posibilidad de separación; equipo de producto y backend. |
| R-2 | Riesgo | AWS deja de estar disponible o supera el presupuesto. | Controlar gasto y acordar copias y recuperación; equipo de infraestructura. |
| R-3 | Riesgo | Fuentes externas desactualizadas o no disponibles. | Conservar la última carga válida y mostrar su fecha; responsable de contexto. |
| R-4 | Riesgo | Fallos de mensajería retrasan o impiden ver cambios en auditoría. | Persistir eventos pendientes, reintentar y comprobar recuperación; responsable de auditoría. |
| Q-1 | Pregunta | ¿Quién puede unir reportes y qué datos ve cada ciudadano? | Acordar permisos y flujo con el cliente. |
| Q-2 | Pregunta | ¿Qué fuentes y frecuencias satisfacen las necesidades municipales? | Validar selección, condiciones de uso y actualización con el cliente. |
| Q-3 | Pregunta | ¿Qué datos de auditoría se conservan y durante cuánto tiempo? | Acordar retención, permisos y dashboard con el cliente. |
| Q-4 | Pregunta | ¿Cómo se migran las incidencias actuales y se identifican sus reportes? | Diseñar y probar la correspondencia antes de la migración; equipo backend. |

## 12. Revisión y resultado

- **Comentarios de revisión:** pendientes de recopilar en la revisión técnica y con el cliente.
- **Resolución:** diseño en borrador; pendiente de validación del cliente.
- **Decisiones registradas:** ADR [0007](../adr/0007-almacenamiento-fotos.md), [0008](../adr/0008-unificacion-incidencias.md), [0009](../adr/0009-arquitectura-dashboard-mapa-indicadores.md), [0010](../adr/0010-microservicio-datos-externos.md) y [0011](../adr/0011-microservicio-auditoria.md), con el estado indicado en cada uno.
- **Diferencias tras implementar auditoría:** contratos v1, rol auditor, identidad interna, dashboard y recuperación están concretados en la sección 7.2 y sus guías. El [manual operativo](../auditoria/operacion.md) recoge activación, reintentos 1/5/30 s, reenvío individual, copias coordinadas y desactivación conservando datos. Colector común, retención definitiva, activación global y aceptación operativa del cliente siguen pendientes. Las demás propuestas conservan su estado de revisión propio.

## Checklist de aprobación

- [x] Problema y alcance delimitados.
- [x] Requisitos y alternativas principales documentados.
- [x] Diagrama, contratos, datos y decisiones propuestos.
- [x] Riesgos, pruebas y cuestiones abiertas identificados.
- [ ] Revisión técnica y validación del cliente realizadas.
- [ ] Contratos, responsables, recuperación y criterios pendientes acordados.
