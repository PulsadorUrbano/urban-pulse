# 2026-12-08 - Plan: registrar cambios de incidencias con outbox transaccional

- Desarrolladora responsable: Artina (`artina09`).
- Asistente: Codex, GPT-6; variante exacta no disponible.
- Especificación: [spec.md](spec.md).
- Rama: `feature/outbox-auditoria` desde `feature/infraestructura-auditoria` (`0b0a785`).
- Estado: implementado y verificado para #251; spec y plan aprobados por Artina el 2026-12-08.
- Objetivo: confirmar cambio, historial, versión y evento pendiente en una sola transacción de la base principal.

## Restricciones y entrega

- Solo backend. Conservar contratos públicos, historiales, idempotencia y conciliación. Artina ha confirmado el 2026-12-08 que las escrituras deben exigir autenticación real también con DEV_MODE; decisión recogida en el spec.
- TypeScript estricto, imports ESM `.js`, código/documentación nuevos en español y herramientas existentes; sin nuevas dependencias salvo necesidad justificada.
- Una PR para #251; inicialmente un commit por subissue #252–#256. Incluir estos documentos en #252, con sus actualizaciones posteriores en el commit correspondiente. Si hace falta dividir una subissue, proponer la división antes de efectuarla.
- Artina autoriza commits locales. No hacer push ni abrir PR. Al terminar, proporcionar comandos Git Bash, título y descripción detallada hacia `dev`.
- La rama incluye los cuatro commits de #246. Antes de integrar #251, integrar su PR dependiente y actualizar esta rama con `origin/dev`. Si #246 se integra con squash, revisar y adaptar la base para evitar arrastrar sus cambios como nuevos en #251. No rehacer historia ni publicar por anticipado.
- No borrar volúmenes ni modificar `.env`. Pruebas reales de #256 sobre PostgreSQL aislado, sin AWS real; sin e2e HTTP ni publicación/consumo RabbitMQ.

## Preparación

- [x] Leer AGENTS.md raíz/backend, #251 y #252–#256, contratos, diseño y ADR 0011.
- [x] Revisar plantillas, spec/plan de infraestructura de la raíz, ejemplo reciente del backend y CONTRIBUTING.md.
- [x] Listar catálogo de endpoints y leer las cinco fichas de escritura.
- [x] Revisar servicios/controlador, guards, modelo Prisma y doble de incidencias; inventariar operaciones y riesgos de identidad/concurrencia.
- [x] Comprobar árbol limpio inicial y commits base; crear rama local desde `0b0a785` sin alterar la rama de infraestructura.
- [x] Comprobar herramientas y accesos iniciales; registrar restricciones abajo.
- [x] Recibir visto bueno de Artina al spec y al plan.
- [x] Context7 no disponible: consultada documentación oficial de Prisma 7, PostgreSQL 16 y NestJS Swagger; referencias en el avance de #256.
- [x] Baseline antes de conectar las operaciones: 482 pruebas, build y lint correctos con dos avisos previos.

## Mapa de archivos previsto

Rutas desde la raíz; ajustar nombres concretos tras la revisión sin ampliar alcance.

| Archivo o carpeta | Trabajo |
| --- | --- |
| `backend/prisma/schema.prisma` y `backend/prisma/migrations/20261208010000_crear_outbox_auditoria/migration.sql` | Contador, outbox, índices y restricciones aditivas |
| `backend/src/auditoria/auditoria.module.ts` | Registro del servicio común |
| `backend/src/auditoria/services/outbox-auditoria.service.ts` | Bloqueo, versión, construcción y registro con TransactionClient |
| `backend/src/auditoria/types/evento-auditoria.ts` | Tipos del contrato v1 y datos mínimos del cambio |
| `backend/src/incidents/incidents.module.ts` | Importar auditoría |
| `backend/src/incidents/incidents.service.ts` | Transacciones de creación, estado, prioridad y asignación |
| `backend/src/incidents/services/fotos-incidencia.service.ts` | Evento por tanda, bloqueo común y conciliación |
| `backend/src/incidents/incidents.controller.ts`, guards de identidad/acceso y tipos afectados | Propagar contexto verificado y restringir escrituras simuladas según spec aprobado |
| `backend/test/auditoria/` y suites existentes de incidencias/autenticación | Casos unitarios; adaptar dobles sin perder pruebas anteriores |
| `backend/test/auditoria/` o script focalizado de verificación | Comprobación real aislada de #256 y procedimiento reproducible |
| `backend/docs/spec/endpoint/` (cinco escrituras) y `backend/README.md` si procede | Atomicidad, errores, identidad y procedimiento de migración |
| Esta carpeta | Spec y seguimiento de resultados en el plan |

## #252: outbox y versión por incidencia

Commit previsto: `feat: añadir outbox y versión de auditoría por incidencia (#252)`.

- [x] Añadir contador BigInt inicial 0 y modelo de evento pendiente con JSONB, fecha de creación y publicación nullable.
- [x] Crear migración aditiva, unicidad evento/pareja y límites; sin historial reconstruido ni borrado en cascada.
- [x] Preparar límites SQL y unicidad de la versión; el bloqueo y el incremento mediante TransactionClient se implementan con el registrador común de #253.
- [x] Regenerar cliente y validar esquema con Prisma 7.10.1 local de audit-service, usando su prisma7.config.ts y --schema ../backend/prisma/schema.prisma. La serialización pública ya selecciona campos explícitos; adaptación de dobles y comprobación completa en #254.
- [x] Revisar diff e incluir spec/plan aprobados en el commit.

## #253: registro transaccional común

Commit previsto: `feat: registrar eventos de auditoría en la transacción de negocio (#253)`.

- [x] Crear tipos y servicio mínimo que reciba TransactionClient; centralizar bloqueo parametrizado y registro sin transacción anidada.
- [x] Generar UUID v4, fecha UTC, correlación y cuerpo v1 exacto; verificar tamaño y entero seguro.
- [x] Formar actor usuario a partir de identidad real; servicio automático fijo. Implementar la decisión aprobada de JWT/roles para escrituras, sin suplantación.
- [x] Aplicar lista de campos permitidos, trim/recorte Unicode de motivo y exclusiones sin alterar el motivo original.
- [x] Unitarias del contrato, datos excluidos, actor, límites y error de escritura; comprobar inyección del módulo.

## #254: creación, estado y prioridad

Commit previsto: `feat: auditar creación estado y prioridad de incidencias (#254)`.

- [x] Propagar contexto real en controlador/servicios. Alta con un único evento y su historial inicial.
- [x] Leer y proteger estado previo antes de validar/modificar; conservar matriz de transiciones y permisos.
- [x] Auditar prioridad manual y automática con actor correcto y motivo; igualdad aceptada conserva evento.
- [x] Mantener conciliación de creación y respuestas serializadas sin contador.
- [x] Ampliar unitarias para contenido exacto, rechazo, historial y fallo de outbox; actualizar fichas de los tres endpoints.

## #255: asignaciones y fotos

Commit previsto: `feat: auditar asignaciones y fotos de incidencias (#255)`.

- [x] Asignación con destinos anteriores/nuevos, limpieza de técnico y efecto de estado en el mismo evento. Conservar ambos historiales cuando corresponda.
- [x] Fotos con UUID completos antes/después; bloqueo compartido con otras escrituras, una tanda/un evento; reintento sin evento/versión nuevos.
- [x] Conservar subida/limpieza S3 fuera de SQL y conciliación sin duplicar la escritura ante commit incierto.
- [x] Repetir inventario de escrituras de negocio para detectar otras operaciones existentes dentro del contrato; no inventar acciones futuras.
- [x] Unitarias de asignación parcial, igualdad, tandas concurrentes simuladas, idempotencia y fallos; actualizar ambas fichas.

## #256: atomicidad y concurrencia

Commit previsto: `test: verificar atomicidad y concurrencia de la outbox (#256)`.

- [x] Inyectar fallo al guardar evento y comprobar reversión de negocio, historiales, imágenes SQL y contador.
- [x] Comprobar que rechazo y ausencia de autorización no dejan eventos ni versiones confirmadas.
- [x] Verificar secuencias sobre una incidencia antigua y nueva, y entre operaciones distintas.
- [x] Preparar/ejecutar prueba focalizada con PostgreSQL aislado mediante servicios reales del backend y S3 sustituido por un doble; comprobar versiones únicas/consecutivas y valores anteriores correctos bajo concurrencia real.
- [x] Comprobar migración sobre una base de prueba con datos previos y segunda ejecución sin cambios. No actuar sobre la base habitual.
- [x] Proporcionar ejecución reproducible a Artina: recorrido PostgreSQL real completado correctamente según su salida del 2026-12-08.
- [x] Cerrar revisión de contrato/cobertura, ejecutar comprobaciones finales y preparar entrega sin push/PR.

## Comprobaciones y resultados

Los comandos del backend se ejecutan desde `backend/`. Usar `npx --yes pnpm@10.34.8` si `pnpm` no está disponible. Toda llamada automatizada `docker compose exec/run` lleva `-T`.

| Comprobación | Comando o evidencia | Resultado real |
| --- | --- | --- |
| Estado/base | `git status --porcelain=v1`, log y ramas | Árbol inicialmente limpio; base `0b0a785`, cuatro commits indicados presentes; rama local creada |
| Entorno | `node --version`, `npm --version`, búsqueda de ejecutables | Node 24.14.0, npm 11.9.0; pnpm no está en PATH; npx y Docker CLI disponibles |
| pnpm alternativo | `npx --yes pnpm@10.34.8 --version` | Primera llamada bloqueada por ENOTFOUND; pnpm 10.34.8 localizado después en caché, instalación offline bloqueada por EPERM. Artina completó frozen-lockfile; scripts ejecutados con npm sin instalar ni generar otro lockfile |
| Acceso Git remoto | `git ls-remote origin refs/heads/dev refs/heads/feature/infraestructura-auditoria` | Bloqueado: `getaddrinfo() thread failed to start`; no se ha actualizado dev ni confirmado su punta remota desde terminal |
| Issues remotas | Conector GitHub | #251–#256 leídas correctamente; las seis están abiertas |
| Motor Docker | `docker version --format '{{.Client.Version}} / {{.Server.Version}}'` | CLI 28.4.0; motor bloqueado por `Access is denied` en dockerDesktopLinuxEngine |
| Context7 | Inventario de herramientas | No disponible; utilizadas referencias oficiales enlazadas al final |
| Baseline unitarias/lint/build | Herramientas del backend | 34 suites y 482 pruebas correctas antes de conectar outbox; build y lint correctos con dos avisos heredados |
| Esquema | `npx --yes pnpm@10.34.8 exec prisma validate --config prisma7.config.ts` | Correcto; ver resultados finales de #256 |
| Tipos | `npx --yes pnpm@10.34.8 exec tsc --noEmit` | Correcto; ver resultados finales de #256 |
| Unitarias | `npx --yes pnpm@10.34.8 test` | Correcto; ver resultados finales de #256 |
| Lint | `npx --yes pnpm@10.34.8 run lint` | Correcto; ver resultados finales de #256 |
| Compilación | `npx --yes pnpm@10.34.8 run build` | Correcto; ver resultados finales de #256 |
| PostgreSQL aislado | Migración, rollback y concurrencia real de #256 | Correcto en la ejecución de Artina: migración, reaplicación, concurrencia, idempotencia, rollback y unicidad |
| Documentación/diff | Enlaces locales de ambos borradores, `git diff --check` y revisión de espacios de archivos nuevos | Enlaces existentes y sin errores de espacios; únicamente aviso de conversión LF/CRLF de Git |

## Confirmación de implementación

- Estado final: implementado y verificado para el alcance de #251 y #252–#256.
- Fecha: 2026-12-08.
- Entrega: outbox y migración aditiva, productor transaccional en todas las escrituras existentes, identidad real incluso en DEV_MODE, historiales conservados, verificador reproducible y documentación.

| Criterio del spec | Evidencia | Resultado |
| --- | --- | --- |
| 1. Migración y compatibilidad | Datos previos conservados; contador inicial 0; despliegue y reaplicación reales; respuesta pública sin contador | Cumplido |
| 2. Cobertura de operaciones | Alta, estado, prioridad manual/automática, asignaciones y fotos; inventario estático y suites por operación | Cumplido |
| 3. Atomicidad y rechazos | Fallo SQL real mediante trigger revierte negocio/historiales/fotos/versión; errores 403/409 sin eventos | Cumplido |
| 4. Concurrencia y before | Operaciones simultáneas reales con versiones únicas/consecutivas y reconstrucción del estado anterior por evento | Cumplido |
| 5. Contrato e identidad | Unitarias de evento, motivo Unicode, actores, exclusiones y guards; cinco rutas con JWT real; Swagger conserva Authorize | Cumplido |
| 6. Idempotencia y conciliación | Dos tandas concurrentes producen una sola escritura/evento; unitarias de conciliación de commit y efectos de asignación | Cumplido |
| 7. Independencia y evidencias | Verificación sin RabbitMQ/audit-service/AWS real; todos los eventos quedan pendientes; resultados distinguidos por origen | Cumplido |

- Comprobaciones finales: 36 suites y 511 pruebas correctas; build, lint, tipos completos y esquema correctos. Lint conserva dos avisos heredados (dev-seed y spread de instancia en AuthService). Validación Compose, sintaxis/importación del verificador, configuración Prisma temporal, enlaces y git diff --check correctos.
- Evidencia real de PostgreSQL: ejecución completa de Artina, base aislada outbox_c439b5a6ad4449c3a6bef97a42d12ffd. Migración/reaplicación, historial previo, concurrencia entre operaciones, versiones, idempotencia, rollback, unicidad y rechazo de identidad JSON null correctos. Contenedores/red retirados, volumen/base de pruebas conservados.
- Restricciones del asistente: Git remoto desde terminal y motor Docker siguen bloqueados; se utilizan la salida real de Artina y las pruebas locales del asistente como evidencias diferenciadas.
- Límites del alcance: sin publicación/consumo, recuperación de mensajería, consultas de auditoría, dashboard, AWS real, carga de producción ni pruebas HTTP e2e. No quedan verificaciones pendientes dentro del alcance acordado. La prueba de pérdida de respuesta de commit usa dobles; no simula una caída real de red.
- Commits locales: #252 eebe7f4, #253 33410dc, #254 bb85075, #255 8c08937 y #256 en el commit que incluye este cierre. No se ha hecho push ni abierto PR.
- Antes de integrar #251 en dev, debe integrarse #246. La rama parte de su commit 0b0a785; revisar actualización de la base si la PR previa se integra con squash.
### Avance #252

Esquema validado y cliente Prisma 7.10.1 generado correctamente. SQL aditivo revisado; migración real pendiente por motor Docker inaccesible. Artina ha instalado las dependencias del backend; baseline pendiente de recoger. Sin conexiones a bases ni cambios en audit-service.

### Avance #253

Registrador común implementado con TransactionClient, bloqueo parametrizado, incremento y límites, actor y motivo acotados, UUID y JSON. Módulo Nest verificado. Guards preparados para exigir autenticación real mediante metadata en escrituras y mantener el bypass en consultas; conexión de rutas en #254/#255.

- Baseline: 34 archivos y 482 pruebas correctas; build correcto; lint sin errores con dos avisos previos (dev-seed y spread de AuthService).
- Nuevas suites focalizadas: 3 archivos y 54 pruebas correctas (registrador y guards); build y lint correctos.
- tsc --noEmit detecta cinco errores heredados en pruebas: cabeceras opcionales del guard, llamada a asignar sin usuario, cast ConfigService de S3 y dos accesos nullable del fake. No hay errores en producción ni en la nueva suite de outbox. Se corregirán los afectados al adaptar las pruebas; el cast de S3 queda fuera de alcance.
- Context7 no disponible; consultadas documentación oficial de Prisma 7 (queries/transactions y using-raw-sql/raw-queries) y PostgreSQL 16 (explicit-locking).
- pnpm 10.34.8 encontrado en caché; instalación offline falló EPERM al registrar el proyecto en el store. Artina completó instalación frozen-lockfile. Se ejecutan scripts mediante npm run/test, sin instalar con npm ni crear package-lock.json.

### Avance #254

Alta, estado y prioridad manual/automática guardan eventos en la transacción existente. Estado/prioridad leen valores anteriores bajo bloqueo; alta conserva conciliación sin segunda escritura. Contexto de actor real propagado y metadata de autenticación aplicada a las tres rutas. Dobles adaptados con contador/outbox y rollback, sin presentarlos como concurrencia PostgreSQL. Fichas actualizadas.

Verificación antes de integrar asignación/fotos: 35 archivos y 494 pruebas correctas; build y lint correctos con los mismos dos avisos previos. La prueba heredada que permitía resolver sin permisos en DEV_MODE se cambió al rechazo esperado por el spec aprobado.

### Avance #255

Asignación e imágenes integradas: un evento por operación, efectos secundarios de estado en el mismo evento, destinos anteriores/nuevos y arrays de UUID ordenados. Identidad ciudadana real para fotos y bloqueo común entre escrituras. Reintento por clave y conciliación de commit confirmado sin nuevo evento; fallo de outbox revierte fotos SQL y limpia los objetos provisionales.

Inventario repetido sobre src excluyendo generado: alta, tres updateMany de estado/prioridad/asignación, contador común y createMany de fotos; ninguna otra escritura de negocio sobre incidencias o fotos. Las escrituras de seeds/SQL directo siguen fuera del contrato.

Verificación: 3 suites focalizadas, 45 pruebas correctas; build y lint correctos con dos avisos previos. Fichas y cinco marcas de autenticación real verificadas. No se conectó AWS.

### Avance #256 (preparación y primer intento)

- 36 suites y 511 pruebas correctas; build correcto. Lint y tipos completos correctos después de adaptar los dobles heredados afectados. Dos avisos anteriores permanecen en dev-seed y AuthService.
- Revisada la migración: se envuelve en transacción y su CHECK exige resultado IS TRUE para rechazar identidades JSON null, que de otro modo podrían superar un CHECK SQL nullable. No se ha aplicado esta migración a una base habitual.
- Durante la revisión se detectó que Swagger eliminaba Authorize en DEV_MODE. Se conservan el esquema Bearer y los requisitos de las cinco escrituras mediante una extensión OpenAPI; unitarias correctas y README/ejemplo de entorno actualizados.
- Verificador real preparado con los servicios compilados y S3 sustituido: base nueva por ejecución, migraciones anteriores y datos previos, despliegue/reaplicación, versiones concurrentes y before/after, idempotencia, fallo real de INSERT mediante trigger, rollback y unicidad. No utiliza datos habituales ni borra volúmenes.
- Sintaxis del script, importación de servicios compilados, validación de configuración Prisma temporal y configuración Compose correctas. Intento del asistente bloqueado al acceder al motor Docker.
- Primer recorrido ejecutado por Artina: arranque de base correcto, migraciones anteriores hasta mapa; falló antes de aplicar outbox porque la imagen postgres:16-alpine no incluye PostGIS. Corregido el Compose de pruebas a imresamu/postgis:16-3.5-bookworm, la misma imagen del proyecto. La segunda ejecución posterior completó toda la verificación; resultado registrado abajo.
- Los únicos cambios auxiliares en pruebas son ajustes de tipos de cabeceras, doble ConfigService de S3, llamada con usuario y accesos nullable del fake, sin alterar comprobaciones de negocio.

Referencias oficiales consultadas al no disponer de Context7:

- [Transacciones Prisma 7](https://www.prisma.io/docs/orm/v7/prisma-client/queries/transactions).
- [Consultas SQL parametrizadas Prisma 7](https://www.prisma.io/docs/orm/v7/prisma-client/using-raw-sql/raw-queries).
- [Bloqueos PostgreSQL 16](https://www.postgresql.org/docs/16/explicit-locking.html).
- [Extensiones de OpenAPI en NestJS](https://docs.nestjs.com/openapi/operations).
### Resultado real de #256

Artina repitió npm run verify:outbox después de corregir la imagen de prueba. Las once migraciones anteriores se aplicaron correctamente, se insertaron datos previos, se aplicó la migración de outbox y la siguiente ejecución indicó No pending migrations to apply. Todas las aserciones posteriores pasaron, incluidas las operaciones simultáneas, rollback SQL y restricciones de identidad/versiones. Los mensajes ERROR de Nest durante la inyección de fallos son esperados y fueron seguidos por la comprobación satisfactoria de reversión. Base conservada: outbox_c439b5a6ad4449c3a6bef97a42d12ffd.

El primer intento fallido no se considera prueba de outbox: solo identificó que el entorno de verificación debía incluir PostGIS para reproducir las migraciones existentes. No se modificaron migraciones históricas, ni la infraestructura habitual, ni datos del proyecto.