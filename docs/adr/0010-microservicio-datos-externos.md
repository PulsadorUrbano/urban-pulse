# ADR 0010: Microservicio independiente para los datos externos de contexto

- Estado: Propuesto, pendiente de revisión.
- Fecha de registro: 2026-11-28.
- Relacionados: [Diseño del microservicio de datos externos](../disenyo/disenyo-datos-externos.md), [arquitectura del proyecto](../architecture.md).

## Contexto

Las incidencias solo contienen la información que aporta el ciudadano. El modelo ya incluye la tabla `UrbanContext` (tiempo, tráfico, movilidad, ambiente y demografía), pero ningún código la rellena y no existe integración con fuentes de datos externas.

Se necesita dar contexto a las incidencias con datos abiertos del Ayuntamiento de Málaga y con información meteorológica de AEMET. El enunciado pide que la extracción, la normalización y la gestión de estos datos se hagan en un microservicio con su propia base de datos independiente y que la información se actualice periódicamente.

Las fuentes son externas al equipo: el portal de Málaga publica ficheros CSV/GeoJSON con frecuencias y metadatos irregulares, y AEMET OpenData exige clave de API, responde en dos pasos y limita el número de peticiones.

## Decisión propuesta

Crear un microservicio `context-service` en NestJS y TypeScript, con su propia base de datos PostgreSQL/PostGIS (`context-db`), separado del backend de incidencias.

El servicio extrae con un planificador interno un conjunto seleccionado de fuentes (observación, predicción y avisos de AEMET; cortes de tráfico, contenedores, fuentes de agua, barrios y padrón de Málaga), las normaliza a un esquema común y las sustituye de forma atómica por fuente, conservando la última versión válida si una extracción falla. Expone una API HTTP de solo lectura (`GET /v1/context`) para consultar el contexto de un punto y un instante.

En una fase posterior, pendiente de validación, el backend de incidencias podría consultar la API con un tiempo de espera corto y seguir funcionando si el servicio no está disponible, sin acceder a su base de datos. Si debe guardarse una copia del contexto en `UrbanContext` queda pendiente de decidir.

La funcionalidad todavía no está implementada.

## Alternativas consideradas

- **Módulo dentro del backend actual:** requiere menos esfuerzo y reutiliza Prisma y el despliegue, pero comparte la base de datos (incumple la independencia pedida) y los fallos o la carga de la ingesta afectarían a la API de incidencias.
- **Microservicio en Python con trabajos *batch*:** ofrece librerías muy maduras para el tratamiento de datos, pero introduce un lenguaje nuevo para el equipo y necesitaría otra pieza para servir los datos.
- **Microservicio NestJS con base de datos propia:** cumple la independencia, aísla los fallos de las fuentes externas y reutiliza el stack y las herramientas del equipo. Es la alternativa propuesta.

## Consecuencias

Positivas:

- Las incidencias pueden mostrarse y analizarse con contexto meteorológico, de tráfico, de activos cercanos y de población.
- Un fallo de AEMET o del portal solo degrada el contexto; el alta y la gestión de incidencias no se ven afectadas.
- La ingesta y su base de datos se pueden desplegar, escalar y revertir sin tocar el backend de incidencias.

Negativas y riesgos:

- Hay un servicio y una base de datos más que mantener, configurar y arrancar en local.
- La información entre incidencias y contexto es eventualmente consistente y algunas fuentes están desactualizadas (padrón de 2021, contenedores de vidrio de 2019), por lo que hay que mostrar la fecha de cada dato.
- Hay que proteger la clave de AEMET y respetar su límite de peticiones y las condiciones de atribución de las fuentes.
- Quedan por decidir la relación con `UrbanContext`, los umbrales de frescura y latencia, el plazo de conservación del histórico meteorológico y la autenticación entre servicios fuera de la red interna.
