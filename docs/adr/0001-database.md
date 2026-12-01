# ADR 0001: Base de datos relacional con PostgreSQL y soporte espacial PostGIS

- Estado: Propuesto, pendiente de revisión formal; PostgreSQL ya utilizado por el backend.
- Fecha de registro: 2026-11-30.
- Relacionados: [ADR 0003 - Stack del backend](0003-backend-stack.md), [ADR 0007 - Almacenamiento de fotos](0007-almacenamiento-fotos.md), [ADR 0008 - Unificación de reportes](0008-unificacion-incidencias.md), [ADR 0009 - Dashboard municipal](0009-arquitectura-dashboard-mapa-indicadores.md), [ADR 0010 - Datos externos de contexto](0010-microservicio-datos-externos.md).

## Contexto

Urban Pulse necesita conservar las incidencias comunicadas por la ciudadanía y permitir su gestión municipal. Una incidencia se relaciona con un ciudadano, una ubicación, una categoría opcional y, durante su gestión, con departamentos, equipos y técnicos. Los cambios de estado, prioridad y asignación deben conservar su autoría y trazabilidad.

El almacenamiento debe resolver estas necesidades:

- Mantener relaciones válidas: el equipo asignado pertenece al departamento y el técnico pertenece al equipo correspondiente; un usuario solo puede pertenecer a un equipo, aunque también tenga perfil ciudadano.
- Guardar una modificación de negocio y su historial de forma atómica, evitando incidencias modificadas sin el registro correspondiente.
- Conservar incidencias e historiales y poder consultar datos por ciudadano, estado, fechas, categoría y asignación, además de obtener agregaciones para el análisis previsto.
- Almacenar la ubicación y permitir evolucionar hacia consultas espaciales, mapas e integración de contexto urbano sin añadir inicialmente otro motor de datos.
- Disponer de persistencia entre reinicios y de una estructura reproducible para el desarrollo en equipo.

El [esquema Prisma](../../backend/prisma/schema.prisma), las [migraciones versionadas](../../backend/prisma/migrations/), el [DBML](../../database/diagram.dbml) y la [arquitectura](../architecture.md) permiten contrastar estas necesidades con la implementación. El modelo y las migraciones deben leerse conjuntamente: hay restricciones SQL que no se representan por completo en Prisma.

## Decisión

Utilizar **PostgreSQL como base de datos relacional del backend principal**, con una distribución que incorpora PostGIS para las necesidades geográficas del proyecto. Acceder a ella desde el backend mediante Prisma y mantener la evolución del esquema en migraciones SQL versionadas.

| Aspecto | Elección | Justificación |
| --- | --- | --- |
| Motor | PostgreSQL; versión 16 en Compose | Persistencia relacional, restricciones y transacciones para el dominio de incidencias y su auditoría. |
| Soporte geográfico | Imagen `imresamu/postgis:16-3.5-bookworm` | Proporciona las funciones espaciales utilizadas por el mapa de incidencias; la extensión se activa mediante una migración versionada. |
| Relaciones | UUID, claves foráneas, unicidad y restricciones compuestas | Expresar identidad y coherencia entre ciudadanos, incidencias y estructura municipal sin duplicar esos datos en cada registro. |
| Consistencia | Transacciones para modificaciones e historiales; restricciones y triggers SQL para invariantes | Evitar cambios parciales y complementar las validaciones de la API con garantías en la base de datos. |
| Evolución | Esquema Prisma y migraciones en `backend/prisma/migrations/` | Revisar y reproducir cambios de estructura, incluidas las reglas SQL que el cliente generado no describe. |
| Ejecución local | Servicio `database` de Compose y volumen `pgdata` | Conservar registros al recrear contenedores y compartir una configuración de desarrollo. |

La configuración concreta se mantiene en [Docker Compose](../../docker-compose.yml) y la [guía de despliegue](../deployment.md). Los dos frontends consumen la API; el backend concentra el acceso a la base de datos y la autorización, conforme al ADR 0003.

Las relaciones y los catálogos se mantienen en tablas separadas. La categoría es opcional y conserva su clave foránea cuando se informa. La ubicación es obligatoria: aunque Prisma muestra `Incident.location` como relación opcional, una restricción diferida de la migración de cierre exige una ubicación al confirmar la transacción. El historial registra cambios de estado, prioridad y asignación; no se adopta un modelo de event sourcing para reconstruir todo el estado.

Las migraciones añaden controles de coordenadas y longitud del título, coherencia de asignaciones, transiciones de estado y protección de incidencias e historiales frente a borrado o alteración. Estas reglas complementan la lógica del backend; no sustituyen la comprobación de identidad y permisos. Su existencia en el repositorio no demuestra que se hayan aplicado a cualquier base de datos instalada.

Las fotos se guardan fuera de PostgreSQL, en S3, y `IncidentImage` conserva las referencias y metadatos necesarios. El ADR 0007 recoge esa decisión. No existe una transacción común entre los objetos de S3 y sus registros en PostgreSQL.

El esquema se despliega mediante las migraciones versionadas. El arranque actual solo intenta aplicarlas si se configura `DB_SYNC=deploy`; generar el cliente Prisma no crea ni actualiza las tablas. Aunque existe el modo `dbpush`, no reemplaza las migraciones SQL: reconstruir únicamente desde el esquema Prisma no reproduce necesariamente triggers y restricciones personalizados.

### Alcance espacial y evolución prevista

La ubicación se mantiene en columnas numéricas `latitude`, `longitude` y `accuracy`, sin una columna geométrica persistida. La [migración `20261130000000_mapa_incidencias`](../../backend/prisma/migrations/20261130000000_mapa_incidencias/migration.sql), integrada en la PR #232, activa la extensión con `CREATE EXTENSION IF NOT EXISTS postgis` y crea el índice espacial GiST de expresión `IncidentLocation_mapa_gist_idx` sobre `ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)`. El índice construye la geometría a partir de las coordenadas numéricas; no requiere añadir una columna geométrica al esquema Prisma. Disponer de la imagen o de la migración en el repositorio no garantiza que la extensión y el índice estén aplicados en todos los entornos.

El endpoint `GET /incidents/map`, incorporado en la PR #232, ya implementa consultas por ventana geográfica y devuelve puntos o agrupaciones según el nivel de zoom. El [servicio del mapa](../../backend/src/incidents/services/mapa-incidencias.service.ts) utiliza la misma expresión espacial del índice para filtrar por ventana y aplica los filtros y el ámbito autorizado del usuario antes de agrupar. La respuesta limita los elementos e indica si está truncada. Esta implementación no acredita por sí sola el resto de indicadores previstos en el ADR 0009 ni su rendimiento en cada despliegue. La unificación de reportes del ADR 0008 también podrá modificar el modelo y los recuentos y mantiene su alcance propio.

La base del backend principal no se convierte en una base compartida por todos los servicios futuros. El ADR 0010 propone un servicio de contexto con su propia PostgreSQL/PostGIS, todavía no implementado. La relación de ese servicio con `UrbanContext` sigue pendiente.

## Alternativas consideradas

Las siguientes alternativas sirven para evaluar la elección registrada; no se dispone de un acta que acredite una comparación histórica del equipo.

- **MongoDB u otro motor documental.** Facilita agrupar información variable en documentos, pero este dominio presenta numerosas relaciones y reglas entre entidades. Mantener referencias o duplicar información trasladaría más trabajo de coherencia a la aplicación, sin una necesidad documentada que lo justifique.
- **MySQL o MariaDB.** Son alternativas relacionales válidas para transacciones y claves foráneas. PostgreSQL permite mantener la persistencia y el soporte espacial PostGIS en el mismo entorno; no se afirma una superioridad de rendimiento sin mediciones comparables.
- **SQLite.** Simplifica la instalación y puede servir para prototipos, pero no reproduce el entorno PostgreSQL/PostGIS, sus triggers ni sus restricciones específicas. Se prioriza un servidor común para los distintos procesos y el trabajo concurrente.
- **PostgreSQL sin soporte espacial en el entorno.** Permite almacenar coordenadas numéricas, pero no ejecutar las funciones espaciales que utiliza `GET /incidents/map`. Se incorpora la distribución con PostGIS y se versionan la activación de la extensión y el índice GiST de expresión; las futuras necesidades geográficas podrán ampliar este diseño.
- **Servicio gestionado de PostgreSQL.** Puede reducir tareas operativas, pero introduce configuración y dependencia de un proveedor. La decisión actual conserva Compose para el entorno local; no selecciona ni descarta un proveedor para un despliegue futuro.

## Consecuencias

Positivas:

- Las relaciones e invariantes esenciales tienen respaldo en la base de datos, además de las validaciones del backend.
- Los cambios auditados pueden confirmarse en una sola transacción y consultarse junto al estado actual de la incidencia.
- El modelo relacional permite combinar filtros y agregaciones sin mantener copias independientes de los datos del dominio.
- Las migraciones y el entorno de Compose permiten revisar y reproducir la estructura del sistema.
- El mapa utiliza PostGIS y un índice espacial de expresión en el mismo motor; las futuras necesidades geográficas pueden ampliar esta base.

Negativas y riesgos:

- Hay que mantener PostgreSQL, sus credenciales, capacidad y copias de seguridad. Un volumen persistente no constituye una copia de seguridad ni aporta alta disponibilidad.
- Los triggers y el SQL específico aumentan la dependencia de PostgreSQL. Revisar solo `schema.prisma` o utilizar `db push` puede omitir garantías importantes.
- Los cambios de estructura deben contemplar datos existentes: algunas migraciones se detienen ante datos incompatibles y requieren corregirlos antes de continuar.
- Los índices, las consultas y la concurrencia deben medirse con datos representativos. El motor elegido y las semillas masivas no acreditan por sí solos el rendimiento del dashboard.
- La conservación de incidencias e historiales aumenta el almacenamiento y requiere acordar una política de conservación y gestión de datos personales; las protecciones actuales no resuelven por sí solas esa política.
- El modelo espacial actual utiliza coordenadas numéricas e índice GiST de expresión; cualquier ampliación requiere su propio diseño y validación. Quedan pendientes la estrategia de copias y recuperación y la elección de infraestructura fuera del entorno local.
