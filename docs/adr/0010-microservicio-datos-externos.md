# ADR 0010: Microservicio independiente para los datos externos de contexto

- Estado: Implementado (Fase 1 y Fase 2 integradas en `dev`).
- Fecha de registro: 2026-11-28.
- Fecha de actualización: 2026-12-27.
- Relacionados: [Diseño del microservicio de datos externos](../disenyo/disenyo.md#datos-externos), [arquitectura del proyecto](../architecture.md), [documentación de context-service](../../context-service/README.md).

## Contexto

Las incidencias solo contenían la información aportada por el ciudadano. El modelo ya incluía la tabla `UrbanContext` (tiempo, tráfico, movilidad, ambiente y demografía), pero ningún código la rellenaba y no existía integración con fuentes de datos externas.

Se necesita dar contexto a las incidencias con datos abiertos del Ayuntamiento de Málaga y con información meteorológica de AEMET. El enunciado pide que la extracción, la normalización y la gestión de estos datos se hagan en un microservicio con su propia base de datos independiente y que la información se actualice periódicamente.

Las fuentes son externas al equipo: el portal de Málaga publica ficheros CSV/GeoJSON con frecuencias y metadatos irregulares, y AEMET OpenData exige clave de API, responde en dos pasos y limita el número de peticiones.

## Decisión adoptada

Crear un microservicio `context-service` en NestJS y TypeScript, con su propia base de datos PostgreSQL/PostGIS (`context-db`), separado del backend de incidencias.

### Fase 1 (microservicio independiente)
- El servicio extrae con un planificador interno un conjunto seleccionado de 11 fuentes (observación, predicción y avisos de AEMET; cortes de tráfico, contenedores RSU/envases/papel/vidrio, fuentes de agua potable, barrios y padrón de Málaga), las normaliza a un esquema común (`EPSG:4326` 2D y UTC) y las sustituye de forma atómica por fuente, conservando la última versión válida si una extracción falla.
- Los datos meteorológicos se acumulan como histórico idempotente con retención configurable (`WEATHER_RETENTION_DAYS`, 90 días por defecto).
- Expone una API HTTP de solo lectura (`GET /v1/context`, `GET /v1/sources`, `GET /health` y OpenAPI en `/docs`) y un CLI dedicado (`ingest:source`) para recargas manuales como el padrón.

### Fase 2 (integración con `backend/` y resolución de Q-1)
- El backend de incidencias consulta `context-service` por HTTP interno mediante un cliente dedicado (`ContextoUrbanoService`) con tiempo de espera corto (`CONTEXT_SERVICE_TIMEOUT_MS=1500`) e interruptor de desactivación inmediata (`CONTEXT_SERVICE_ENABLED=false`), sin acceder nunca a `context-db`.
- **Resolución de Q-1 (`UrbanContext`)**: al crear una incidencia (`POST /incidents`), el backend consulta `context-service` y, si responde, guarda un resumen normalizado en la tabla existente `UrbanContext` (sin alterar el esquema de `backend/prisma/schema.prisma`). Al consultar el detalle (`GET /incidents/:id`) o el endpoint dedicado (`GET /incidents/:id/context`), combina la instantánea persistida en `UrbanContext` con el contexto externo enriquecido en vivo.
- Si `context-service` está caído, responde fuera de tiempo o la incidencia cae fuera del término municipal de Málaga, la operación degrada en silencio sin afectar jamás al alta ni a la consulta de incidencias.

## Alternativas consideradas

- **Módulo dentro del backend actual:** requiere menos esfuerzo y reutiliza Prisma y el despliegue, pero comparte la base de datos (incumple la independencia pedida) y los fallos o la carga de la ingesta afectarían a la API de incidencias.
- **Microservicio en Python con trabajos *batch*:** ofrece librerías muy maduras para el tratamiento de datos, pero introduce un lenguaje nuevo para el equipo y necesitaría otra pieza para servir los datos.
- **Microservicio NestJS con base de datos propia:** cumple la independencia, aísla los fallos de las fuentes externas y reutiliza el stack y las herramientas del equipo. Es la alternativa adoptada.

## Consecuencias

Positivas:

- Las incidencias cuentan con resumen persistido en `UrbanContext` y contexto enriquecido (meteorología, avisos, tráfico, activos cercanos, barrio y demografía) con `dataAsOf`, `stale` y atribución.
- Un fallo de AEMET, del portal de Málaga o del propio `context-service` solo degrada el contexto; el alta y la gestión de incidencias no se ven afectadas.
- La ingesta y su base de datos se pueden desplegar, escalar y revertir sin tocar el backend de incidencias, y la integración del backend se desactiva con una variable de entorno (`CONTEXT_SERVICE_ENABLED=false`).

Negativas y riesgos:

- Hay un servicio y una base de datos más que mantener, configurar y arrancar en local.
- La información entre incidencias y contexto es eventualmente consistente y algunas fuentes están desactualizadas (padrón de 2021, contenedores de vidrio de 2019), por lo que la API expone siempre la fecha real de cada dato (`dataAsOf`) y su frescura (`stale`).
- Hay que proteger la clave de AEMET (`AEMET_API_KEY` únicamente en `.env` local) y respetar su límite de peticiones y las condiciones de atribución de las fuentes.
- El despliegue gestionado en nube (AWS) y la autenticación inter-servicios fuera de la red interna de Compose quedan para una futura Fase 3 de operación en producción.
