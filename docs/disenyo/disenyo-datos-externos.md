# DD-004 — Microservicio de datos externos para contextualizar las incidencias

| Metadato | Valor |
|---|---|
| Estado | Borrador |
| Autoría | Equipo 13 |
| Fecha / última revisión | 2026-11-28 / 2026-11-28 |
| Iteración | Pendiente de asignar — Incorporar contexto externo a las incidencias |
| Revisores | Pendientes |
| Enlaces | [issues #23](https://github.com/PulsadorUrbano/urban-pulse/issues/23) y [#138](https://github.com/PulsadorUrbano/urban-pulse/issues/138); [ADR 0010](../adr/0010-microservicio-datos-externos.md); [arquitectura](../architecture.md); [despliegue](../deployment.md); [datos abiertos de Málaga](https://datosabiertos.malaga.eu/); [AEMET OpenData](https://opendata.aemet.es/) |

## 1. Resumen ejecutivo

Las incidencias no tienen contexto del entorno (tiempo, cortes de tráfico, activos cercanos, población) y la tabla `UrbanContext` nunca se rellena. Se propone un microservicio `context-service` con base de datos propia que extrae periódicamente datos abiertos de Málaga y de AEMET, los normaliza y los ofrece mediante una API de lectura. La razón principal es aislar las fuentes externas, lentas y poco fiables, del backend de incidencias. El principal riesgo es depender de fuentes desactualizadas o con cuota (AEMET) y añadir un servicio más que mantener.

## 2. Contexto y problema

- **Situación actual verificable:** un único backend NestJS + Prisma sobre una única BD PostgreSQL/PostGIS, con Docker Compose ([despliegue](../deployment.md)). El [esquema Prisma](../../backend/prisma/schema.prisma) define `UrbanContext` (campos de texto `weather`, `traffic`, `mobility` y `environment`, y `demography` de tipo `Int?`), pero ningún código del backend ni de los frontends lo usa y no hay integración con fuentes de datos externas. El dominio es Málaga (enum `AddressDistrict` con sus 11 distritos).

- **Problema:** el personal municipal no sabe si una incidencia coincide con lluvia o un aviso meteorológico, con una obra programada o con un contenedor inventariado cercano, ni puede calcular métricas por barrio y habitante.

- **Motivación:** el enunciado de la iteración pide este microservicio, con datos de open data seleccionados, AEMET, BD independiente y actualización periódica. Ya existe un [script de población masiva](../spec/features/20-11-26-poblar-incidencias-masivas/spec.md) con 5.000 incidencias de prueba y una [ampliación propuesta](https://github.com/PulsadorUrbano/urban-pulse/pull/219) que añadiría 45.000 más, así que el contexto se puede aprovechar en las métricas.

## 3. Objetivos, no objetivos y alcance

**Objetivos**
- Microservicio desplegable por separado que extraiga, normalice y guarde los datos seleccionados en su propia BD.
- Incluir observación, predicción y avisos de AEMET para Málaga.
- Actualizar cada fuente automáticamente, conservando la última versión válida si una extracción falla.
- API que, dado un punto y un instante, devuelva el contexto normalizado.

**No objetivos**
- No se modifica el esquema del backend ni la tabla `UrbanContext`.
- No se integran todos los conjuntos del portal, solo los seleccionados.
- No se crean pantallas nuevas en los frontends ni son visibles.
- Los datos no se usarán para predecir la urgencia de la incidencia.

**Dentro del alcance:** `context-service`, `context-db`, clientes de AEMET y del portal de Málaga, planificador, esquema normalizado, API `/v1` y entrada en Compose.
**Fuera del alcance:** cambios en backend y frontends, despliegue en AWS y contexto histórico de incidencias anteriores. La integración del backend se propone para una fase posterior, pendiente de validación.

## 4. Requisitos y drivers arquitectónicos

| ID | Tipo | Necesidad / escenario | Criterio de aceptación y evidencia | Prioridad |
|---|---|---|---|---|
| RF-1 | Funcional | Extraer y normalizar las fuentes seleccionadas | Cada fuente tiene una ejecución correcta y datos en EPSG:4326 y UTC; tests con ficheros reales | Alta |
| RF-2 | Funcional | Consultar el contexto de un punto e instante | `GET /v1/context` devuelve tiempo, cortes, activos, barrio y población; test e2e | Alta |
| RF-3 | Funcional | Actualización periódica | Las ejecuciones siguen la frecuencia de la tabla 7.3; se comprueba en `ingestion_run` | Alta |
| RQ-1 | Calidad | AEMET o el portal no responden | La API sirve la última versión marcada como `stale`; fallo inyectado | Alta |
| RQ-2 | Calidad | Extracción interrumpida o fichero corrupto | Los datos vigentes no cambian; prueba con fichero truncado | Alta |
| RQ-3 | Calidad | AEMET limita peticiones (respuesta 429) | Reintentos con espera; límite real pendiente de medir (H-2) | Media |
| RQ-4 | Calidad | Latencia y frescura del contexto | Medición con k6 y `observed_at`; umbrales pendientes (Q-2) | Media |
| RC-1 | Restricción | BD propia e independiente | Instancia y credenciales separadas; revisión de Compose | Alta |
| RC-2 | Restricción | Sin servidor ni BD en la nube por ahora; licencia CC BY 4.0 del portal de Málaga y condiciones de reutilización de AEMET (pendientes de revisar) | Arranca con `docker compose up`; la API incluye la atribución | Alta |

## 5. Arquitectura actual y dependencias

- **Arquitectura actual**: monolito modular en NestJS con Prisma, conectado a dos frontends independientes (ciudadanos y gestión municipal)
- **Flujo actual:** el ciudadano crea la incidencia con su ubicación, el backend la guarda en PostgreSQL y el personal la gestiona desde la web. No se obtiene ningún dato externo.
- **Dependencias y restricciones:** portal CKAN de Málaga (público, CSV/GeoJSON, CC BY 4.0; metadatos de frecuencia incompletos) y AEMET OpenData (clave de API en cabecera `api_key`, respuesta en dos pasos mediante una URL `datos`, errores 401/404/429). Ambos comprobados el 2026-11-28.

## 6. Alternativas consideradas

| Alternativa | Descripción | Ventajas | Inconvenientes / riesgos | Evidencia disponible |
|---|---|---|---|---|
| A | Módulo dentro del backend actual, en la misma BD | Menor esfuerzo; reutiliza todo | Incumple RC-1; los fallos de la ingesta afectan a la API | [`backend/src`](../../backend/src): el backend ya está organizado en módulos NestJS (`auth`, `incidents`, `health`), por lo que añadir otro es viable. No hay medición que demuestre el impacto de la ingesta en la API; es un razonamiento |
| B | Microservicio NestJS con BD PostgreSQL/PostGIS propia | Cumple RC-1; aísla fallos; mismo stack que el equipo | Un servicio y una BD más; consistencia eventual | [`backend/package.json`](../../backend/package.json): el equipo ya usa NestJS, Prisma, `@nestjs/swagger` y Vitest, lo que respalda «mismo stack». No hay prototipo del servicio |
| C  | Microservicio Python con trabajos *batch* | Buenas librerías de datos | Lenguaje nuevo; necesita otra pieza para servir datos | Ninguna: ningún servicio del proyecto está hecho en Python; ventajas e inconvenientes son razonamiento |

La consulta del portal de Málaga y de la especificación de AEMET (2026-11-28) confirma que las fuentes existen y cómo responden, y vale por igual para las tres alternativas.

**Criterios de comparación:** BD independiente, aislamiento de fallos, complejidad para el equipo y consultas espaciales.
**Elección propuesta y justificación:** **B**, porque es la única que cumple la BD independiente sin introducir un lenguaje nuevo y evita que un fallo externo afecte a las incidencias.

**Datos seleccionados** (relacionados con las categorías y activos del modelo):

| Fuente | Conjunto | Uso | Decisión |
|---|---|---|---|
| AEMET | Observación horaria, predicción horaria municipal y avisos | Tiempo en el momento de la incidencia | Incluido |
| Málaga | Cortes de tráfico | Obras u ocupaciones de calzada activas | Incluido |
| Málaga | Contenedores (RSU, envases, papel, vidrio) y fuentes de agua | Activo cercano a la incidencia | Incluido |
| Málaga | Barrios y padrón por barrios (último: 2021) | Barrio y población | Incluido |
| Málaga | Incidencias resueltas en la vía pública (GECOR) | Sirve para comparar volúmenes, no como contexto de una incidencia | Descartado por ahora |
| Málaga | Ocupación de aparcamientos públicos | Sin relación con las categorías de incidencias | Descartado |
| Málaga | Calidad del aire (últimos: 2017 y 2018) y agenda de eventos (última: 2024) | Datos antiguos | Descartado |

## 7. Diseño propuesto

### 7.1. Visión y diagramas C4

- **Contexto (L1):** se añaden AEMET y el portal de Málaga como sistemas externos.
- **Contenedores (L2):** nuevos `context-service` y `context-db`. En una fase posterior, el backend podría consultar al servicio por HTTP; solo el servicio habla con las fuentes. Diagrama pendiente.
- **Componentes (L3):** clientes por proveedor, normalizadores por fuente, planificador, cargador y API.
- **Secuencias / flujo de eventos:** el planificador lanza una fuente → descarga → si el contenido no cambia, termina → normaliza y valida → sustituye los datos en una transacción → registra el resultado.

### 7.2. Interfaces y contratos

- `GET /v1/context?lat&lon&at&radius`: devuelve barrio, observación y avisos, cortes activos, activos cercanos con distancia, población y, por cada bloque, fecha del dato (`dataAsOf`), `stale` y atribución. `400` si los parámetros no son válidos o están fuera del municipio; la falta de datos de una fuente no es error.
- `GET /v1/sources`: estado y última ejecución de cada fuente. `GET /health`: estado del servicio.
- Solo lectura y versionado por ruta; documentado con OpenAPI como el backend.

### 7.3. Modelo y gestión de datos

Tablas propias del servicio: `data_source`, `ingestion_run` (historial de ejecuciones), `neighbourhood` y `population_stat`, `urban_feature` (contenedores y fuentes), `traffic_restriction`, `weather_observation`, `weather_forecast` y `weather_warning`. Geometrías en EPSG:4326 con índices espaciales.

| Fuente | Frecuencia propuesta |
|---|---|
| Avisos AEMET | 30 minutos |
| Observación AEMET | 1 hora |
| Predicción AEMET | 6 horas |
| Cortes de tráfico y contenedores | Diaria |
| Fuentes de agua y barrios | Semanal |
| Padrón | Manual, al publicarse un año nuevo |

Cada fuente se sustituye completa y de forma atómica; los datos meteorológicos se acumulan como histórico (plazo de retención pendiente, Q-4). No se guardan datos personales. Si se quiere una copia del contexto en `UrbanContext`, la escribiría el backend (Q-1).

### 7.4. Fallos, concurrencia y resiliencia

*Timeout* en cada descarga y hasta 3 reintentos con espera exponencial ante errores de red, 5xx o 429. Las cargas son idempotentes y un bloqueo por fuente evita ejecuciones solapadas. Si una fuente falla, se sirven los datos anteriores como `stale`; una futura integración deberá permitir que el backend continúe sin contexto si el servicio cae. Al arrancar se relanzan las fuentes atrasadas.

### 7.5. Seguridad

La API solo se expone en la red interna de Compose. La clave de AEMET y las credenciales de `context-db` van en `.env`. Cada servicio tiene su usuario de BD sin acceso a la otra. Los ficheros externos se validan (tamaño y esquema) antes de cargarlos. Solo se manejan datos públicos y se respeta su atribución.

### 7.6. Operación y despliegue

Dos servicios nuevos en `docker-compose.yml` (`context-service` y `context-db` con volumen propio) y código en `context-service/` en la raíz. Sin servidor en la nube por ahora (solo las fotos están en S3); en el futuro serían un contenedor gestionado y una segunda BD, cuyo coste habría que valorar. Observabilidad con logs por ejecución y `/v1/sources`. Reversión de esta fase: detener y retirar los servicios. Una futura integración del backend necesitará su propio mecanismo de desactivación.

## 8. Decisiones y trade-offs

| Decisión propuesta | Beneficio | Coste / consecuencia | ¿Requiere ADR? |
|---|---|---|---|
| Microservicio con BD propia | Independencia y aislamiento de fallos | Más operación; consistencia eventual | Sí — [ADR 0010](../adr/0010-microservicio-datos-externos.md) |
| Mismo stack que el backend | Sin curva de aprendizaje | Menos librerías de datos que Python | Incluido en ADR 0010 |
| Planificador interno | Sin piezas adicionales | Sin extracciones si el servicio está caído | No |
| Consulta HTTP síncrona | Simple, sin broker | Dependencia mitigada con *timeout* | No |

El ADR 0010 está propuesto y pendiente de revisión.

## 9. Plan de implementación y migración

1. Crear `context-service` y `context-db` en Compose con `/health`.
2. Esquema, planificador y carga atómica empezando por barrios; después el resto de fuentes de Málaga y AEMET, con tests.
3. API `/v1/context` y `/v1/sources` con OpenAPI.
4. Verificar el servicio de forma independiente. La integración en el backend y su mecanismo de reversión quedan para una fase posterior, pendiente de validación.

**Dependencias:** clave de AEMET y área de avisos (H-3). **Impacto en versiones anteriores:** ninguno.

## 10. Estrategia de verificación y evaluación

| Requisito | Prueba/experimento | Entorno y datos | Métrica / umbral | Evidencia esperada |
|---|---|---|---|---|
| RF-1, RQ-2 | Tests de normalizadores y carga; fichero truncado | Local, ficheros reales | Datos vigentes intactos ante fallo | Vitest en CI, como el backend |
| RF-2 | Test e2e de `/v1/context` | Compose local | Respuesta conforme al contrato | Test e2e |
| RQ-1, RQ-3 | Fallo inyectado y respuestas 429 simuladas | Compose local | API sirve datos `stale`; reintentos ante 429 | Logs y tests |
| RQ-4 | k6 y comparación de `observed_at` | Local | Umbral pendiente (Q-2) | Informe k6 |

En local se valida la lógica, la API y la degradación. La latencia real, varias réplicas y los costes solo se podrían validar en la nube, donde hoy no hay servidor.

## 11. Riesgos, hipótesis y cuestiones abiertas

| ID | Tipo | Descripción | Impacto | Acción y responsable |
|---|---|---|---|---|
| H-1 | Hipótesis | Las frecuencias propuestas se ajustan al cambio real de cada fuente | Datos antiguos o cargas inútiles | Medir una semana — equipo |
| H-2 | Hipótesis | La cuota de AEMET admite las frecuencias propuestas | Huecos de datos | Medir con la clave real — equipo |
| H-3 | Hipótesis | La estación `6155A` (Málaga Aeropuerto) y el municipio `29067` (Málaga), comprobados en aemet.es, son representativos de toda la ciudad; falta identificar el área de avisos | Datos poco representativos o avisos de otra zona | Confirmar el área de avisos con la clave de AEMET — equipo |
| R-1 | Riesgo | Datos desactualizados (padrón 2021, vidrio 2019) | Contexto engañoso | Mostrar la fecha de cada dato — equipo |
| R-2 | Riesgo | Cambios de formato o URL en las fuentes | Extracciones fallidas | Validación y alertas — equipo |
| R-3 | Riesgo | Más complejidad operativa | Más mantenimiento | Documentar en `deployment.md` — equipo |
| Q-1 | Pregunta | ¿Se guarda una copia del contexto en `UrbanContext`? | Cambia el modelo del backend | Decidir con backend |
| Q-2 | Pregunta | ¿Qué umbrales de latencia y frescura se aceptan? | Sin criterio de aceptación | Fijar tras medir |
| Q-3 | Pregunta | ¿Contexto para incidencias anteriores? | Métricas históricas incompletas | Decidir alcance |
| Q-4 | Pregunta | ¿Cuánto se conserva el histórico meteorológico? | Espacio y utilidad | Acordar plazo |

## 12. Revisión y resultado

- **Comentarios de revisión:** pendientes.
- **Resolución:** pendiente.
- **Decisiones registradas:** [ADR 0010](../adr/0010-microservicio-datos-externos.md), propuesto.
- **Diferencias observadas tras implementar:** no aplica; no está implementado.

## Checklist de aprobación

- [x] Problema y alcance delimitados.
- [x] Drivers y restricciones documentados, sin atribuir al enunciado requisitos inexistentes.
- [x] Al menos dos alternativas comparadas o justificación de por qué no hay alternativas viables.
- [ ] Diagramas, datos y contratos coherentes.
- [x] Fallos, seguridad, operación y costes considerados en proporción al cambio.
- [ ] Criterios de aceptación verificables y plan de pruebas reproducible.
- [x] Riesgos y cuestiones abiertas explícitos.
- [ ] Revisión técnica realizada; ADR enlazados cuando corresponde.
