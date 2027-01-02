# Documento de diseño — Urban Pulse

| Metadato | Valor |
|---|---|
| Estado | Borrador, pendiente de revisión y validación del cliente |
| Autoría | Equipo 13; responsables de las distintas funcionalidades |
| Fecha / última revisión | 2026-11-30; unificación revisada el 2027-01-02 |
| Iteración | Diseño de las funcionalidades de gestión y análisis de incidencias |
| Revisores | Equipo técnico y cliente; pendientes de aprobación |
| Referencias | [Arquitectura actual](../architecture.md), [despliegue](../deployment.md), [esquema de datos](../../backend/prisma/schema.prisma) y ADR enlazados en cada decisión |

## 1. Resumen ejecutivo

Urban Pulse permite a la ciudadanía comunicar incidencias y al personal municipal gestionarlas. Este diseño propone un dashboard con mapa e indicadores, almacenamiento externo de imágenes, unificación de incidencias duplicadas, un servicio de datos externos y otro de auditoría. La solución combina el backend actual con servicios independientes para contexto y auditoría, cada uno con su propia base de datos. El almacenamiento de imágenes ya está integrado y la unificación está implementada, pendiente de validación del cliente; las demás ampliaciones se describen como propuestas. Los principales riesgos son una unión incorrecta de reportes, la dependencia de servicios externos y la complejidad operativa de los nuevos componentes.

## 2. Contexto y problema

- **Situación actual:** el backend y PostgreSQL gestionan incidencias, ubicaciones e historiales; la web permite consultar y gestionar incidencias, y el móvil permite comunicarlas. Las imágenes se almacenan en S3 y se consultan mediante CloudFront. Véanse la [arquitectura](../architecture.md), el [contrato de consulta](../../backend/docs/spec/endpoint/get-incidents/README.md) y la [guía de imágenes](../conexion-s3-fotos.md).
- **Problema:** la web no ofrece todavía el dashboard propuesto; varios ciudadanos pueden comunicar el mismo problema; las incidencias no se enriquecen con datos externos y no existe el servicio independiente de auditoría solicitado.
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
| RF-3 | Funcional | Unificar reportes relacionados | Unir dos incidencias bajo una principal y consultar la relación en ambos sentidos desde el panel municipal sin perder sus datos. | Alta |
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
| Reportes | Borrar duplicados | Un solo registro. | Pierde información; la base de datos impide borrar incidencias. |
| Reportes | Separar reportes e incidencia normalizada | Distingue mejor ambos conceptos. | Exige migrar todos los datos y adaptar clientes y microservicios. |
| Reportes | **Elegida:** enlazar las incidencias bajo una principal | Conserva cada reporte, sin migrar datos ni cambiar notificaciones. | El estado se repite en cada hija y debe mantenerse alineado; [ADR 0008](../adr/0008-unificacion-incidencias.md). |
| Contexto | Integrar las fuentes en el backend principal | Menos servicios que mantener. | No cumple la separación de base de datos del encargo. |
| Contexto | **Propuesta:** servicio independiente con base propia | Aísla la extracción y normalización de las fuentes. | Añade despliegue y operación; [ADR 0010](../adr/0010-microservicio-datos-externos.md). |
| Auditoría | Enviar cambios de forma síncrona o publicar tras guardar | Integración inicial sencilla. | Una caída puede bloquear la operación o dejar cambios sin evento. |
| Auditoría | **Propuesta:** evento pendiente transaccional y envío asíncrono | Permite reintentar sin perder el cambio registrado. | Añade infraestructura y retraso entre cambio y consulta; [ADR 0011](../adr/0011-microservicio-auditoria.md). |

Se comparan las alternativas por trazabilidad, aislamiento, complejidad y coste. Las elecciones propuestas requieren revisión; los ADR se enlazan como registro de las decisiones, no como prueba de aprobación.

## 7. Diseño propuesto

### 7.1. Visión y diagrama de contenedores

El siguiente diagrama representa la solución prevista. La unificación vive en el backend y no añade contenedores. El dashboard y los servicios de contexto y auditoría se describen como propuesta.

```mermaid
flowchart LR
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
    B -. consulta de auditoría .-> AU
```

La extracción de contexto se plantea independiente; su integración con el backend se propone como fase posterior. La gestión básica de incidencias no depende de que el servicio de contexto esté disponible.

### 7.2. Interfaces y contratos

#### Dashboard municipal

La web compartirá filtros entre mapa, indicadores y listado. Se propone ampliar el contrato de consulta y añadir `GET /incidents/map` y `GET /incidents/summary`; el servidor aplicará el ámbito autorizado antes de calcular los resultados. El mapa podrá agrupar incidencias cuando el área contenga demasiados puntos. Los contratos concretos y los permisos por perfil requieren revisión. Véanse el [contrato actual](../../backend/docs/spec/endpoint/get-incidents/README.md) y el [ADR 0009](../adr/0009-arquitectura-dashboard-mapa-indicadores.md).

#### Servicio de imágenes

El backend recibe imágenes autenticadas mediante `POST /incidents/:id/images`, almacena los archivos en S3 y guarda sus referencias. Para consultarlas genera enlaces temporales de CloudFront. La [guía de conexión](../conexion-s3-fotos.md) y la [ficha del endpoint](../../backend/docs/spec/endpoint/post-incidents-id-images/README.md) describen la integración existente.

#### Unificación de incidencias

El backend sugiere parejas parecidas por cercanía, fecha, categoría y texto, e indica las razones. Una persona con rol `admin` o `administrative` las compara en la web, elige la principal y confirma con un motivo; también puede separarlas. Nada se une de forma automática.

- `GET /incidents/duplicate-candidates`: posibles duplicadas.
- `POST /incidents/:id/merge` y `POST /incidents/:id/children/:childId/split`: unir y separar.
- `GET /incidents/:id/children`: hijas de una principal, para el personal municipal.

Los cambios de estado, prioridad y asignación de la principal se aplican a sus hijas. Unir y separar requieren `INCIDENT_GROUPING_ENABLED=true`. Contratos en el [catálogo de endpoints](../../backend/docs/spec/endpoint/README.md); reglas y permisos en la [especificación](../spec/features/27-01-01-unificacion-reportes/spec.md) y el [ADR 0008](../adr/0008-unificacion-incidencias.md).

#### Datos externos

Un planificador extraerá y normalizará datos de AEMET y del portal de Málaga. Se proponen observaciones, predicciones y avisos meteorológicos; cortes de tráfico; contenedores y fuentes; barrios y población. La API de lectura propuesta incluirá `GET /v1/context` para consultar contexto por ubicación y tiempo y `GET /v1/sources` para consultar el estado de las fuentes. Cada respuesta indicará la fecha del dato y si está desactualizado. Las frecuencias concretas y las condiciones de uso deben confirmarse. [ADR 0010](../adr/0010-microservicio-datos-externos.md).

#### Auditoría

El backend guardará el cambio y su evento pendiente en la misma transacción; un publicador lo enviará mediante RabbitMQ al servicio de auditoría, que lo conservará en su base. La web ofrecerá un dashboard de historial, filtros e indicadores. Las consultas propuestas incluirán `GET /audit/events` y quedarán reservadas a `auditor` y `admin`. El rol auditor, la identidad entre servicios y los contratos definitivos están pendientes. [ADR 0011](../adr/0011-microservicio-auditoria.md).

### 7.3. Modelo y gestión de datos

- **Incidencias y reportes:** el backend es responsable de las incidencias. Cada una puede apuntar a una principal mediante `principalId`, con un solo nivel, y las uniones y separaciones quedan en un historial inmutable. La migración solo añade: las incidencias existentes quedan sueltas.
- **Imágenes:** la base principal guarda la referencia a cada imagen; el archivo reside en S3. Las URL de acceso son temporales.
- **Contexto:** la base del servicio almacena las fuentes normalizadas, sus fechas y resultados de extracción. Se decidirán la retención histórica y la posible asociación persistente con incidencias.
- **Auditoría:** la base independiente conserva eventos con incidencia, acción, actor, fecha y cambios; el historial será de solo adición. La retención queda pendiente.

### 7.4. Fallos, concurrencia y resiliencia

Si falla la subida de imágenes, el backend intentará limpiar los objetos ya subidos y registrará los fallos de limpieza. La unión, la separación y los cambios que se aplican a las hijas se guardan en una sola transacción: si falla una hija, no cambia ninguna. Si una fuente externa falla, se conservará su última versión válida, identificándola como desactualizada. Los eventos pendientes de auditoría se reintentarán tras una caída temporal, evitando registrar duplicados. Los límites de recuperación y la gestión de errores prolongados se concretarán antes del despliegue.

### 7.5. Seguridad

El backend validará identidad y permisos para consultar o modificar incidencias. La ciudadanía solo consulta sus propias incidencias y la respuesta no indica que exista un grupo. S3 permanecerá privado y se emplearán enlaces temporales para las imágenes. Solo auditores y administradores accederán al historial de auditoría; las comunicaciones entre servicios y las credenciales se protegerán con el mecanismo que acuerde el equipo.

### 7.6. Operación y despliegue

La topología actual usa Docker Compose; se propone añadir los servicios de contexto y auditoría, sus bases y la mensajería al entorno de desarrollo. Las imágenes utilizan AWS y generan costes que deben controlarse. El despliegue y coste de los servicios nuevos, las copias de seguridad y los procedimientos de recuperación quedan pendientes de revisión. La reversión debe permitir desactivar las funcionalidades nuevas sin borrar los datos existentes.

## 8. Decisiones y trade-offs

| Decisión propuesta | Beneficio | Coste / consecuencia | ADR |
|---|---|---|---|
| Mapa e indicadores en servidor | Evita transferir todas las incidencias al navegador. | Nuevas consultas y contratos. | [0009](../adr/0009-arquitectura-dashboard-mapa-indicadores.md) |
| S3 privado y CloudFront | Almacenamiento externo y acceso temporal. | Dependencia de AWS y sus costes. | [0007](../adr/0007-almacenamiento-fotos.md) |
| Incidencias enlazadas bajo una principal | Conserva aportaciones y permite gestionar un caso común sin cambiar notificaciones. | Toda consulta que cuente casos debe excluir las hijas. | [0008](../adr/0008-unificacion-incidencias.md) |
| Servicio de contexto con base propia | Aísla la ingesta de fuentes externas. | Más componentes y datos potencialmente desactualizados. | [0010](../adr/0010-microservicio-datos-externos.md) |
| Auditoría asíncrona con base propia | Conserva actividad ante interrupciones temporales. | Consistencia eventual y operación de mensajería. | [0011](../adr/0011-microservicio-auditoria.md) |

## 9. Plan de implementación y migración

1. Revisar con el cliente alcance, permisos y cuestiones abiertas; acordar contratos y criterios de aceptación.
2. Completar el dashboard sobre el backend actual y comprobar filtros, indicadores y permisos. Verificar la integración existente de imágenes y su configuración.
3. Añadir la relación entre incidencias sin perder datos y adaptar consultas y web. Implementado; activación según el [plan](../spec/features/27-01-01-unificacion-reportes/plan.md).
4. Implementar los servicios independientes de contexto y auditoría, sus bases, cargas periódicas y comunicación con el backend.
5. Probar cada flujo, desplegar de forma controlada y documentar cómo desactivar los cambios y recuperar los datos si fuera necesario.

**Dependencias:** acceso y condiciones de las fuentes externas, configuración de AWS, decisiones de autorización y migración. **Compatibilidad:** los contratos existentes deben mantenerse o modificarse con una transición acordada para web y móvil.

## 10. Estrategia de verificación y evaluación

| Requisito | Prueba propuesta | Entorno y evidencia esperada |
|---|---|---|
| RF-1 | Aplicar filtros y comprobar mapa, indicadores, listado y acceso según rol. | Datos de prueba; resultados consistentes y acceso autorizado. |
| RF-2 | Subir y consultar una imagen; comprobar acceso denegado sin permiso. | Prueba integrada; en AWS real, enlace temporal y configuración de S3/CloudFront. |
| RF-3 | Unir dos incidencias, consultar la relación y corregir una unión. | Comprobado en local con datos ficticios; [resultados](../spec/features/27-01-01-unificacion-reportes/plan.md). |
| RF-4 | Cargar una fuente, consultar el contexto y simular una extracción fallida. | Datos de prueba y acceso a fuentes cuando sea posible; última versión válida identificada. |
| RF-5 y RQ-1 | Generar cambios, consultar como auditor y probar roles no autorizados; interrumpir y recuperar el servicio. | Entorno integrado; eventos completos, actor identificado y reintentos sin duplicados. |

Las pruebas locales no acreditan por sí solas la configuración real de AWS, los límites de las fuentes externas ni el rendimiento de producción. Salvo donde se enlazan resultados, las pruebas siguen pendientes de registrar aquí.

## 11. Riesgos, hipótesis y cuestiones abiertas

| ID | Tipo | Descripción e impacto | Acción / responsable propuesto |
|---|---|---|---|
| R-1 | Riesgo | Una unión incorrecta relaciona reportes de problemas distintos. | Confirmación municipal y posibilidad de separación, ya implementadas; falta calibrar las sugerencias con incidencias reales. |
| R-2 | Riesgo | AWS deja de estar disponible o supera el presupuesto. | Controlar gasto y acordar copias y recuperación; equipo de infraestructura. |
| R-3 | Riesgo | Fuentes externas desactualizadas o no disponibles. | Conservar la última carga válida y mostrar su fecha; responsable de contexto. |
| R-4 | Riesgo | Fallos de mensajería retrasan o impiden ver cambios en auditoría. | Persistir eventos pendientes, reintentar y comprobar recuperación; responsable de auditoría. |
| Q-1 | Pregunta | ¿Quién puede unir reportes y qué datos ve cada ciudadano? | Acordado en el equipo: unen `admin` y `administrative`, y cada ciudadano ve solo lo suyo. Falta validarlo con el cliente. |
| Q-2 | Pregunta | ¿Qué fuentes y frecuencias satisfacen las necesidades municipales? | Validar selección, condiciones de uso y actualización con el cliente. |
| Q-3 | Pregunta | ¿Qué datos de auditoría se conservan y durante cuánto tiempo? | Acordar retención, permisos y dashboard con el cliente. |
| Q-4 | Pregunta | ¿Cómo se migran las incidencias actuales? | Resuelta: quedan sueltas y no se transforma ningún dato. |

## 12. Revisión y resultado

- **Comentarios de revisión:** pendientes de recopilar en la revisión técnica y con el cliente.
- **Resolución:** diseño en borrador; pendiente de validación del cliente.
- **Decisiones registradas:** ADR [0007](../adr/0007-almacenamiento-fotos.md), [0008](../adr/0008-unificacion-incidencias.md), [0009](../adr/0009-arquitectura-dashboard-mapa-indicadores.md), [0010](../adr/0010-microservicio-datos-externos.md) y [0011](../adr/0011-microservicio-auditoria.md), con el estado indicado en cada uno.
- **Diferencias tras implementar:** la unificación enlaza incidencias en lugar de separar reportes e incidencia normalizada, como se propuso al principio; motivos en el [ADR 0008](../adr/0008-unificacion-incidencias.md). Pendiente de documentar para las propuestas aún no implementadas.

## Checklist de aprobación

- [x] Problema y alcance delimitados.
- [x] Requisitos y alternativas principales documentados.
- [x] Diagrama, contratos, datos y decisiones propuestos.
- [x] Riesgos, pruebas y cuestiones abiertas identificados.
- [ ] Revisión técnica y validación del cliente realizadas.
- [ ] Contratos, responsables, recuperación y criterios pendientes acordados.
