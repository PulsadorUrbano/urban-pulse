# 2026-12-08 - Plan: registrar cambios de incidencias con outbox transaccional

- Desarrolladora responsable: Artina (`artina09`).
- Asistente: Codex, GPT-6; variante exacta no disponible.
- Especificación: [spec.md](spec.md).
- Rama: `feature/outbox-auditoria` desde `feature/infraestructura-auditoria` (`0b0a785`).
- Estado: spec y plan aprobados por Artina el 2026-12-08; implementación en curso.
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
- [ ] Antes de implementar, consultar Context7 sobre APIs que se vayan a usar; si no está disponible, usar documentación oficial y registrar referencias y limitación.
- [ ] Ejecutar baseline de unitarias/lint/build cuando estén disponibles las dependencias, antes de modificar código, para distinguir fallos previos.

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

- [ ] Crear tipos y servicio mínimo que reciba TransactionClient; centralizar bloqueo parametrizado y registro sin transacción anidada.
- [ ] Generar UUID v4, fecha UTC, correlación y cuerpo v1 exacto; verificar tamaño y entero seguro.
- [ ] Formar actor usuario a partir de identidad real; servicio automático fijo. Implementar la decisión aprobada de JWT/roles para escrituras, sin suplantación.
- [ ] Aplicar lista de campos permitidos, trim/recorte Unicode de motivo y exclusiones sin alterar el motivo original.
- [ ] Unitarias del contrato, datos excluidos, actor, límites y error de escritura; comprobar inyección del módulo.

## #254: creación, estado y prioridad

Commit previsto: `feat: auditar creación estado y prioridad de incidencias (#254)`.

- [ ] Propagar contexto real en controlador/servicios. Alta con un único evento y su historial inicial.
- [ ] Leer y proteger estado previo antes de validar/modificar; conservar matriz de transiciones y permisos.
- [ ] Auditar prioridad manual y automática con actor correcto y motivo; igualdad aceptada conserva evento.
- [ ] Mantener conciliación de creación y respuestas serializadas sin contador.
- [ ] Ampliar unitarias para contenido exacto, rechazo, historial y fallo de outbox; actualizar fichas de los tres endpoints.

## #255: asignaciones y fotos

Commit previsto: `feat: auditar asignaciones y fotos de incidencias (#255)`.

- [ ] Asignación con destinos anteriores/nuevos, limpieza de técnico y efecto de estado en el mismo evento. Conservar ambos historiales cuando corresponda.
- [ ] Fotos con UUID completos antes/después; bloqueo compartido con otras escrituras, una tanda/un evento; reintento sin evento/versión nuevos.
- [ ] Conservar subida/limpieza S3 fuera de SQL y conciliación sin duplicar la escritura ante commit incierto.
- [ ] Repetir inventario de escrituras de negocio para detectar otras operaciones existentes dentro del contrato; no inventar acciones futuras.
- [ ] Unitarias de asignación parcial, igualdad, tandas concurrentes simuladas, idempotencia y fallos; actualizar ambas fichas.

## #256: atomicidad y concurrencia

Commit previsto: `test: verificar atomicidad y concurrencia de la outbox (#256)`.

- [ ] Inyectar fallo al guardar evento y comprobar reversión de negocio, historiales, imágenes SQL y contador.
- [ ] Comprobar que rechazo y ausencia de autorización no dejan eventos ni versiones confirmadas.
- [ ] Verificar secuencias sobre una incidencia antigua y nueva, y entre operaciones distintas.
- [ ] Preparar/ejecutar prueba focalizada con PostgreSQL aislado mediante servicios reales del backend y S3 sustituido por un doble; comprobar versiones únicas/consecutivas y valores anteriores correctos bajo concurrencia real.
- [ ] Comprobar migración sobre una base de prueba con datos previos y segunda ejecución sin cambios. No actuar sobre la base habitual.
- [ ] Si el motor continúa inaccesible, proporcionar ejecución reproducible a Artina y mantener verificación PostgreSQL pendiente hasta disponer de su resultado.
- [ ] Cerrar revisión de contrato/cobertura, ejecutar comprobaciones finales y preparar entrega sin push/PR.

## Comprobaciones y resultados

Los comandos del backend se ejecutan desde `backend/`. Usar `npx --yes pnpm@10.34.8` si `pnpm` no está disponible. Toda llamada automatizada `docker compose exec/run` lleva `-T`.

| Comprobación | Comando o evidencia | Resultado real |
| --- | --- | --- |
| Estado/base | `git status --porcelain=v1`, log y ramas | Árbol inicialmente limpio; base `0b0a785`, cuatro commits indicados presentes; rama local creada |
| Entorno | `node --version`, `npm --version`, búsqueda de ejecutables | Node 24.14.0, npm 11.9.0; pnpm no está en PATH; npx y Docker CLI disponibles |
| pnpm alternativo | `npx --yes pnpm@10.34.8 --version` | Bloqueado: `ENOTFOUND registry.npmjs.org`; no se ha podido obtener pnpm ni restaurar dependencias del backend |
| Acceso Git remoto | `git ls-remote origin refs/heads/dev refs/heads/feature/infraestructura-auditoria` | Bloqueado: `getaddrinfo() thread failed to start`; no se ha actualizado dev ni confirmado su punta remota desde terminal |
| Issues remotas | Conector GitHub | #251–#256 leídas correctamente; las seis están abiertas |
| Motor Docker | `docker version --format '{{.Client.Version}} / {{.Server.Version}}'` | CLI 28.4.0; motor bloqueado por `Access is denied` en dockerDesktopLinuxEngine |
| Context7 | Inventario de herramientas | No disponible en esta sesión; consulta de documentación oficial pendiente para implementación |
| Baseline unitarias/lint/build | Herramientas del backend | Pendiente; no se heredan las 39 pruebas del servicio independiente como evidencia del backend |
| Esquema | `npx --yes pnpm@10.34.8 exec prisma validate --config prisma7.config.ts` | Pendiente de implementación |
| Tipos | `npx --yes pnpm@10.34.8 exec tsc --noEmit` | Pendiente de implementación |
| Unitarias | `npx --yes pnpm@10.34.8 test` | Pendiente de implementación |
| Lint | `npx --yes pnpm@10.34.8 run lint` | Pendiente de implementación |
| Compilación | `npx --yes pnpm@10.34.8 run build` | Pendiente de implementación |
| PostgreSQL aislado | Migración, rollback y concurrencia real de #256 | Pendiente; motor actualmente inaccesible |
| Documentación/diff | Enlaces locales de ambos borradores, `git diff --check` y revisión de espacios de archivos nuevos | Enlaces existentes y sin errores de espacios; únicamente aviso de conversión LF/CRLF de Git |

## Confirmación de implementación

- Estado final: pendiente de aprobación e implementación.
- Fecha de revisión: 2026-12-08.
- Resultado entregado hasta ahora: rama local y borradores spec/plan; sin código de negocio, migraciones ni commits nuevos.
- Criterios de aceptación 1–7: pendientes; ninguna prueba de comportamiento de #251 ejecutada todavía.
- Decisión confirmada por Artina el 2026-12-08: autenticación real en las escrituras incluso con DEV_MODE. El spec mantiene rol civic en alta/fotos conforme al contrato v1. Spec y plan aprobados por Artina el 2026-12-08.
- Limitaciones: red Git desde terminal y motor Docker bloqueados. No confundir unitarias con pruebas reales de atomicidad/concurrencia PostgreSQL. Completar resultados y limitaciones tras cada subissue sin crear informes separados.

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
