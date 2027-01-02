# 2027-01-02 — Especificación: limpieza y actualización documental de auditoría

- Desarrolladora responsable: Artina (`artina09`).
- Asistente de IA: Codex; modelo GPT-6, variante exacta no expuesta.
- Inicio del trabajo: 2026-12-31. Consolidación de esta especificación: 2027-01-02.
- Rama: `refactor/audit-service-cleanup`; destino: `dev`.
- Issue: [#332](https://github.com/PulsadorUrbano/urban-pulse/issues/332).
- PR: [#349](https://github.com/PulsadorUrbano/urban-pulse/pull/349).
- Plan: [plan.md](plan.md).
- Estado: especificación consolidada por petición de Artina sobre la limpieza ya publicada y la revisión documental local. No se presenta como una especificación aprobada antes de implementar.

## Objetivo y alcance

Dejar el microservicio de auditoría organizado con nombres internos en inglés, documentación mantenible y CI propia. La documentación debe describir el flujo implementado y la decisión arquitectónica aceptada, conservando las condiciones reales de activación y los límites de las verificaciones.

Esta especificación reúne dos entregas de la misma PR:

1. La limpieza publicada en `e9fff6e`, comparada con la base `2b9e29d` de `dev`, después de integrar #331.
2. La aceptación del ADR 0011 y las correcciones documentales solicitadas el 2027-01-02, todavía locales al redactar estos documentos.

El propietario del cambio es `audit-service`; las adaptaciones de verificadores y documentación compartida se incluyen por su relación directa con el servicio. Las especificaciones de las fases multicomponente anteriores conservan su ubicación global.

Fuera de alcance: nuevas acciones auditables o endpoints, cambios de permisos, lógica de negocio, dependencias, esquema o migraciones, importación histórica, borrado automático, política definitiva de retención, despliegue cloud, configuración del colector común y repetición de recorridos Docker, carga o restauración.

## Contexto verificado

El flujo de auditoría ya existe: captura transaccional en backend, publicación de outbox a RabbitMQ, consumo idempotente, historial inmutable en PostgreSQL independiente, consultas internas autenticadas y dashboard web a través del backend. La PR #331 integra la validación y preparación operativa; #349 reorganiza el servicio.

Antes de la limpieza, el README concentraba documentación de desarrollo, contratos y operación, y los nombres internos estaban en español. Durante la revisión posterior se detectaron descripciones que todavía trataban auditoría como propuesta o trabajo futuro, un C4 con consulta directa de la web al servicio, autenticación presentada como pendiente y enlaces a una sección de arranque inexistente.

Referencias vigentes: [ADR 0011](../../../../../../docs/adr/0011-microservicio-auditoria.md), [contratos](../../../../../../docs/auditoria/contratos.md), [operación](../../../../../../docs/auditoria/operacion.md) y [README del servicio](../../../../../README.md). La procedencia, fechas y resultados de las comprobaciones se registran en el plan.

## Limpieza incluida en la PR publicada

### Estructura y nombres internos

Renombrar carpetas, archivos interiores, clases, tipos, métodos y variables, actualizando imports ESM `.js`, pruebas y referencias de los verificadores que utilizan la compilación del servicio.

| Antes | Después |
| --- | --- |
| `src/salud` | `src/health` |
| `src/configuracion` | `src/config` |
| `src/consumo` | `src/consumer` |
| `src/consultas` | `src/queries` |
| `src/persistencia` | `src/persistence` |
| `src/observabilidad` | `src/observability` |
| `arranque.ts` | `bootstrap.ts` |
| `preparacion.controller.ts` | `readiness.controller.ts` |
| `consumidor-auditoria.service.ts` | `audit-consumer.service.ts` |
| `transporte-consumidor.service.ts` | `consumer-transport.service.ts` |
| `persistir-evento.service.ts` | `event-store.service.ts` |
| `detectar-huecos.service.ts` | `gap-detector.service.ts` |
| `validar-evento.ts` | `validate-event.ts` |
| `reenviar-fallido.ts` | `replay-failed.ts` |
| `scripts/consumidor-prueba.mjs` | `scripts/consumer-probe.mjs` |
| `scripts/verificar-consumidor.mjs` | `scripts/verify-consumer.mjs` |
| `scripts/verificar-infraestructura.mjs` | `scripts/verify-infrastructure.mjs` |

El módulo de salud ya estaba implementado; se reorganiza bajo `health`, sin atribuir a esta PR la creación de sus endpoints. Mantener los nombres de migraciones históricas, los identificadores generados por Prisma y las claves externas necesarias para compatibilidad. Mensajes y documentación permanecen en español.

### Contrato de eventos y comandos

Crear `audit-service/src/contracts/audit-event.ts` para los tipos del evento v1, sin dependencia de Prisma. La validación y las consultas deben utilizar el mismo catálogo de cinco acciones, retirando su definición duplicada. El productor mantiene su propio contrato de frontera; no se crea un paquete compartido ni se modifica el JSON publicado.

| Comando anterior | Comando vigente | Ejecución |
| --- | --- | --- |
| `verify:consumidor` | `verify:consumer` | Compila y ejecuta `scripts/verify-consumer.mjs` |
| `audit:reenviar` | `audit:replay` | Ejecuta `dist/cli/replay-failed.js` |
| `verify:infra` | `verify:infra` | Conserva el nombre y utiliza `scripts/verify-infrastructure.mjs` |

La CLI mantiene sus argumentos y la confirmación `--confirmar`. Actualizar las guías operativas y las referencias ejecutables; las salidas y comandos antiguos de los planes de fase siguen identificados como evidencia histórica.

### Documentación, archivos y CI

- Reducir el README del servicio a descripción, inicio, comandos, salud y enlaces. Trasladar el detalle local a `audit-service/docs/development.md` y concentrar consumo/recuperación en `docs/auditoria/operacion.md`.
- Actualizar README backend, fichas de consultas, guías globales y scripts que referencian rutas renombradas.
- Retirar rutas antiguas y directorios vacíos, conservando configuraciones necesarias, pruebas, verificadores, migraciones y evidencias útiles. Excluir `docs` del contexto Docker mediante `.dockerignore`.
- Añadir `.github/workflows/audit-service-build.yml`: Node.js 22, pnpm del manifiesto, instalación con lockfile congelado, generación Prisma/build, tipos, lint, unitarias y sintaxis de scripts. Activación por PR o push a `dev`/`main` para cambios del servicio o del workflow; ejecución manual disponible. Sin desplegar ni iniciar bases.
- Conservar las correcciones integradas de #331: informes sin inventario de procesos, secreto de métricas separado de notificaciones y bloqueo de rutas internas en Nginx. Son antecedentes de la base, no funcionalidades nuevas de la limpieza.

## Correcciones documentales añadidas el 2027-01-02

Rutas desde la raíz del repositorio. La siguiente tabla describe los cambios locales posteriores a la PR publicada.

| Archivo | Corrección concreta |
| --- | --- |
| `README.md` | Sustituir consumidor/dashboard futuros por el flujo implementado; actualizar la función de RabbitMQ y el inventario del servicio; explicar que el perfil Compose no activa por sí solo publicación, consumo ni consultas; enlazar activación y ADR; corregir el enlace de primera ejecución. |
| `audit-service/README.md` | Añadir enlace al ADR 0011 aceptado. |
| `docs/adr/0011-microservicio-auditoria.md` | Cambiar estado a aceptado por Artina el 2027-01-02, registrar revisión en #349 y retirar el cierre que lo dejaba propuesto. Separar aceptación arquitectónica de aceptación operativa del cliente. |
| `docs/architecture.md` | Reflejar aceptación del ADR y concretar que colector común, retención y aceptación operativa siguen pendientes. |
| `docs/auditoria/contratos.md` | Precisar ack tras commit o conciliación idéntica, conservación en fallidos y recuperación ya implementada; añadir fecha de revisión y referencia al ADR aceptado. |
| `docs/auditoria/operacion.md` | Registrar revisión y aceptación arquitectónica sin alterar activación global, retención ni resultados de ensayos. |
| `docs/c4/c4.md` | Marcar auditoría implementada; mostrar web → backend con JWT y backend → auditoría con Bearer; actualizar outbox, publicación, consumo y transacciones de creación/fotos; convertir capturas PNG antiguas en enlaces históricos fechados. Los Mermaid son la referencia actual de auditoría. |
| `docs/deployment.md` | Retirar autenticación de consultas pendiente y describir su implementación; corregir que la URL AMQP se recibe en backend y audit-service y que deben recrearse los procesos cuya configuración cambia. |
| `docs/development.md` | Describir el flujo completo; diferenciar `verify:infra` de `verify:auditoria`; corregir el enlace de primera ejecución. |
| `docs/disenyo/disenyo.md` | Incorporar revisión de auditoría, contratos, roles, identidad interna, inmutabilidad, recuperación y operación implementados; indicar el diagnóstico original como histórico; actualizar el tramo de consulta, orientar el diagrama de arriba abajo y conservar el estado propio de las demás funcionalidades. |
| `docs/spec/features/26-12-19-validacion-operacion-auditoria/plan.md` | Actualizar la cabecera: #331 integrada por squash `f70b183`, #349 abierta y ADR aceptado; conservar la cronología de ejecuciones anterior. |
| `docs/spec/features/26-12-19-validacion-operacion-auditoria/spec.md` | Actualizar el estado de entrega y revisión con la integración de #331 y la revisión documental de #349, sin atribuir aceptación operativa. |
| `audit-service/docs/spec/refactor/audit-service/26-12-31-cleanup.md` | Registrar la revisión de documentos y verificaciones junto a la preparación previa; enlazar esta especificación y su plan como referencia consolidada. |

Los dos enlaces rotos de arranque deben apuntar a `docs/deployment.md#construcción-y-arranque`. No se regeneran los PNG ni se presentan como capturas del Mermaid actualizado.

## Contratos y persistencia que se conservan

Esta refactorización no crea ni modifica contratos HTTP o SQL. Los cambios de documentación describen comportamiento existente.

| Interfaz existente | Acceso y comportamiento conservado |
| --- | --- |
| `GET /health` | Salud del proceso; no acredita dependencias ni cobertura. |
| `GET /health/ready` | Comprueba conexión y tabla migrada; 503 si la base no está preparada. |
| `GET /internal/audit/events`, `/internal/audit/events/:eventId`, `/internal/audit/statistics` | Opcionales con `AUDIT_QUERY_ENABLED`; autenticación Bearer interna. |
| `GET /audit/events`, `/audit/events/:eventId`, `/audit/statistics` del backend | JWT real, usuario activo y rol vigente `admin`/`auditor`; el navegador consulta al backend. |
| `GET /internal/metrics` | Métricas opcionales con token independiente; no disponibles para el navegador a través del proxy interno. |
| Eventos v1 y AMQP | Cinco acciones, campos, actores, UUID, versiones, fechas, metadatos y política de reintentos originales. |
| PostgreSQL y Prisma | `audit_events`, unicidad, JSONB, índices y protección de solo adición existentes; sin migraciones nuevas. |

Conservar formatos y errores públicos, claves del cursor, variables de entorno, credenciales separadas y etiquetas de telemetría. No modificar dependencias, lockfiles, Compose ni ejemplos de entorno. La cobertura global sigue desconocida (`coverageStartedAt=null`); la consistencia es eventual.

## Criterios de aceptación

1. **CA1 — Estructura:** los nombres internos y las pruebas están en inglés; imports, módulos y referencias ejecutables utilizan las rutas vigentes.
2. **CA2 — Contrato:** tipos de evento independientes de Prisma y catálogo único dentro del servicio, coherente con las cinco acciones del productor; evento v1 conservado.
3. **CA3 — Guías y comandos:** README breve, detalle local y operación enlazados, comandos nuevos documentados y archivos útiles conservados.
4. **CA4 — CI:** workflow propio con las comprobaciones y disparadores descritos, sin despliegue ni integración SQL/AMQP en el job.
5. **CA5 — Compatibilidad:** interfaces HTTP, eventos, telemetría, persistencia, configuración externa y correcciones de #331 preservados.
6. **CA6 — ADR:** decisión arquitectónica aceptada por Artina, con fecha y sin atribuir aceptación operativa del cliente.
7. **CA7 — Coherencia documental:** las trece correcciones descritas reflejan la implementación; C4 sin acceso directo de web a auditoría, enlaces de arranque existentes y estados de entrega actualizados.
8. **CA8 — Trazabilidad:** spec y plan cubren limpieza publicada y revisión local; distinguen comprobaciones ejecutadas, antecedentes y pendientes sin cambiar fechas o resultados históricos.

## Estrategia de verificación

Para el cambio de código ya publicado: compilación, tipos, lint y unitarias del servicio; build/lint/unitarias backend por las referencias adaptadas; comprobación de sintaxis y de imports compilados utilizados por los verificadores. Verificar el workflow en el commit al que pertenezcan sus ejecuciones.

Para las correcciones documentales y estos documentos: contrastar el diff con la implementación, comprobar rutas y anclas relativas, UTF-8 y `git diff --check`. No crear pruebas que reproduzcan texto documental ni repetir suites sin cambios de código que lo justifiquen.

Registrar resultados reales y sus revisiones únicamente en [plan.md](plan.md), manteniendo la nota previa como antecedente. No ejecutar servicios, migraciones, recorridos Docker, carga, restauración, commit, push ni cambios de metadatos de la PR como parte de esta consolidación documental.
