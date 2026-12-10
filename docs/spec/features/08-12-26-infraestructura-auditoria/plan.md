# 2026-12-08 - Plan de implementación: preparar el microservicio de auditoría

- Desarrolladora responsable: Artina (`artina09`).
- Asistente de IA: Codex.
- Modelo de IA: GPT-6; identificador exacto de la variante no disponible.
- Objetivo: preparar los contratos, el servicio y la infraestructura local de auditoría.
- Arquitectura: servicio NestJS independiente con Prisma, PostgreSQL propio y RabbitMQ; sin productor ni consumidor de eventos en esta entrega.
- Herramientas: Node.js 22, pnpm, NestJS 12, TypeScript, Prisma 7, Vitest y Docker Compose; confirmar versiones al actualizar la base.
- Especificación: [Contrato y criterios](spec.md).
- Issue: [#246](https://github.com/PulsadorUrbano/urban-pulse/issues/246).
- Rama: `feature/infraestructura-auditoria`.
- Estado: implementado y verificado para #246. #247 en `622988e`, #248 en `3b63d1b`, #249 en `cf5094f`; #250 incluida en el commit de esta entrega. Rama preparada para PR hacia `dev`.

## Restricciones generales

- Respetar el alcance de #246: no implementar outbox, publicación, consumo, consultas de auditoría ni interfaz web.
- Código propio y documentación en español, sin emojis. Conservar identificadores de contratos públicos y dependencias; TypeScript estricto, ESM e imports relativos con `.js`.
- No modificar datos ni migraciones de la base principal. Utilizar una base de prueba independiente para verificar persistencia.
- Mantener credenciales fuera de Git y de las salidas de comprobación; no sustituir el `.env` del usuario.
- Artina realizó los commits de #247 y #248 y autoriza al asistente a realizar los restantes commits de esta PR. Mantener un commit por subissue y no hacer push sin indicación.
- Registrar comprobaciones reales y pendientes en este documento, sin presentar infraestructura preparada como auditoría funcional.

## Focos de revisión

| Riesgo | Tarea | Comprobación |
| --- | --- | --- |
| Contratos incompatibles entre productor, consumidor y consultas | 1 y 3 | Ejemplos, campos, nulabilidad, versiones y modelo coherentes |
| Inclusión de datos sensibles | 1 y 2 | Lista de campos admitidos y errores de configuración sin secretos |
| Configuración inválida o salud que oculta fallos | 2 y 3 | Pruebas de configuración y distinción entre proceso disponible y base preparada |
| Duplicados y dependencia de la base principal | 3 | Restricción única de evento y ausencia de relaciones externas |
| Migración o imagen no reproducibles | 3 y 4 | Base vacía, segunda aplicación e imagen construida desde lockfile |
| Pérdida de datos tras reiniciar | 4 | Volúmenes independientes y comprobación de persistencia |

## Mapa de archivos

Rutas relativas a la raíz del repositorio. Los nombres internos del modelo y módulos se concretarán al implementar cada subissue.

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| Crear | docs/auditoria/contratos.md | Eventos, operaciones auditables y futuras consultas. |
| Crear | audit-service/package.json y pnpm-lock.yaml | Dependencias y comandos reproducibles del servicio. |
| Crear | audit-service/tsconfig.json, nest-cli.json y configuración de pruebas/lint | Compilación y comprobaciones del proyecto independiente. |
| Crear | audit-service/src/main.ts y módulos de configuración/salud | Arranque, validación de entorno y comprobaciones de salud. |
| Crear | audit-service/prisma/schema.prisma, prisma/migrations/ y prisma7.config.ts | Modelo y migraciones de la base independiente. |
| Crear | audit-service/src/ y pruebas de persistencia/salud | Conexión, cierre ordenado y preparación de la base. |
| Crear | audit-service/Dockerfile y .dockerignore | Construcción y ejecución del contenedor. |
| Crear | audit-service/scripts/verificar-infraestructura.mjs | Verificación real en proyecto Compose de prueba separado. |
| Crear | audit-service/.gitignore, .env.example y README.md | Exclusiones, configuración y uso del servicio. |
| Modificar | docker-compose.yml y .env.example | Servicios, volúmenes, red y variables de infraestructura. |
| Modificar según proceda | README.md, docs/development.md y docs/deployment.md | Arranque y migraciones locales. |
| Actualizar | docs/spec/features/08-12-26-infraestructura-auditoria/spec.md y plan.md | Requisitos, decisiones y evidencias reales. |

## Preparación

- [x] Leer las issues #246 a #250, diseño, ADR, instrucciones y convenciones del repositorio.
- [x] Confirmar árbol de trabajo inicialmente limpio y rama local `dev`.
- [x] Recibir el visto bueno de Artina para el spec y el plan (2026-12-08).
- [x] Actualizar `dev`, comprobar diferencias relevantes y crear la rama de trabajo conservando estos documentos. Artina actualizó la base y creó la rama; comprobado `HEAD=9fbbc59`.
- [x] Comprobar herramientas y leer instrucciones: Node 24.14.0 y ejecutable Docker disponibles. `pnpm` no está en PATH; Corepack no puede descargar pnpm 10.34.8 por `ENOTFOUND registry.npmjs.org`. No se ha comprobado el motor Docker, innecesario para #248.

## Tarea 1: contratos de eventos y consultas (#247)

**Archivos:** `docs/auditoria/contratos.md` y estos spec/plan.

**Interfaces:** formato del evento y contratos futuros de historial, detalle e indicadores; sin implementación HTTP de consultas.

**Criterios cubiertos:** 1 y 7.

- [x] Revisar operaciones auditables y efectos secundarios en la base actualizada: creación, estado, prioridad, asignación, imágenes y automatismos; señalar las operaciones futuras por separado.
- [x] Definir campos, acciones, actor usuario/servicio, versiones, UTC, correlación, cambios admitidos, límites y tratamiento de datos sensibles.
- [x] Documentar ejemplos válidos de creación y modificación, y criterios de rechazo de eventos.
- [x] Definir listado, detalle, filtros, cursor estable, estadísticas, permisos y errores para las siguientes issues.
- [x] Comprobar enlaces, coherencia con diseño/código y `git diff --check`. Revisados los tres documentos, enlaces relativos existentes y tres bloques JSON válidos mediante `ConvertFrom-Json`; comprobación adicional de espacios finales correcta sobre los archivos nuevos.
- [x] Actualizar evidencias en este plan y preparar para Artina los archivos y el comando de commit.
- [x] Recibir confirmación de Artina y comprobar el commit `622988e` antes de iniciar #248.

**Commit propuesto:** `docs: definir contratos de auditoría (#247)`.

## Tarea 2: estructura del servicio (#248)

**Archivos:** `audit-service/package.json`, lockfile, configuración TypeScript/Nest/Vitest/lint, `.gitignore`, `.env.example`, `README.md`, `src/main.ts`, módulo principal, configuración y salud con sus pruebas.

**Interfaces:** configuración de arranque validada y `GET /health`.

**Criterios cubiertos:** 2, 6 y 7.

- [x] Completar instalación y lockfile del proyecto mínimo independiente. Artina ejecutó `npx --yes pnpm@10.34.8 install`; comprobados dependencias, lockfile y exclusión de archivos generados/secretos. Versiones resueltas: NestJS 12.6.3, TypeScript 6.0.3 y Vitest 4.1.12.
- [x] Validar configuración al arrancar, sin filtrar secretos en errores. Comprobación directa con Node y suite Vitest correctas.
- [x] Implementar salud del proceso y cierre ordenado; dejar la preparación de base para #249. Pruebas de `/health`, hooks de cierre y limpieza si falla `listen` correctas. El código compilado arranca y registra la ruta `/health`.
- [x] Probar configuración válida/inválida y salud; ejecutar lint y compilación. 25 pruebas en tres suites, tipos y build correctos; lint sin errores ni avisos después de corregir dos referencias a métodos en el doble de arranque.
- [x] Registrar resultados, revisar diff y parar para el commit de Artina.
- [x] Confirmar commit de #248: `3b63d1b`. Artina autoriza al asistente a realizar los commits de #249 y #250.

**Commit propuesto:** `feat: crear la base del microservicio de auditoría (#248)`.

## Tarea 3: modelo y migración (#249)

**Archivos:** esquema Prisma, configuración, migración inicial y módulo de persistencia propios de `audit-service/`; preparación de base, scripts, dependencias y documentación afectados.

**Interfaces:** cliente Prisma independiente, migraciones y `GET /health/ready`.

**Criterios cubiertos:** 3, 4, 6 y 7.

- [x] Traducir #247 al modelo persistente: tipos, UUID, actor, fechas, versiones y JSONB sin relaciones externas.
- [x] Añadir unicidad por evento y por pareja incidencia/versión e índices compatibles con filtros y orden de paginación.
- [x] Preparar generación de cliente y comando de migración, conexión diferida y desconexión al cerrar.
- [x] Añadir salud de preparación que consulte la base con un tiempo de espera de dos segundos y responda `503` ante fallo.
- [x] Validar esquema y generación, ejecutar pruebas pertinentes, lint y build. 39 pruebas correctas en cinco suites, tipos y lint correctos, build correcto. SQL estructural contrastado con `prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script`.
- [x] Verificar migración inicial y repetida, persistencia de datos representativos y rechazo de UUID de evento duplicado sobre una base aislada. Completado en la verificación real de #250 ejecutada por Artina; también rechaza versión repetida e impide UPDATE/DELETE/TRUNCATE.
- [x] Registrar evidencias y realizar commit del asistente `cf5094f`. Pruebas sobre PostgreSQL real inicialmente diferidas a #250 y después superadas desde la terminal de Artina.

**Commit propuesto:** `feat: añadir el modelo y las migraciones de auditoría (#249)`.

## Tarea 4: infraestructura en Docker Compose (#250)

**Archivos:** `audit-service/Dockerfile`, `.dockerignore`, `scripts/verificar-infraestructura.mjs`, script `verify:infra`, `docker-compose.yml`, `.env.example`, README raíz y del servicio, `docs/development.md` y `docs/deployment.md`.

**Interfaces:** servicios `audit-service`, `audit-db` y `rabbitmq`, variables de entorno y procedimiento de migración/arranque.

**Criterios cubiertos:** 3, 5, 6 y 7.

- [x] Definir Dockerfile reproducible con cliente Prisma compilado, dependencias de producción y target de migración separado. Ambas imágenes construidas correctamente en la primera ejecución real de Artina.
- [x] Añadir base, broker y servicio; credenciales independientes, red, volúmenes y healthchecks. Perfil `audit` para preservar el arranque existente.
- [x] Documentar configuración y secuencia de arranque/migración, incluyendo ejecución fuera de Docker cuando proceda.
- [x] Validar Compose sin mostrar valores de secretos: `docker compose config --quiet` y `docker compose --profile audit config --quiet` correctos. Script de infraestructura válido según `node --check`.
- [x] Construir las imágenes mediante la prueba real de infraestructura. Salida de Artina: targets `runtime` y `migrator` construidos, base y broker saludables, migrador finaliza correctamente y API saludable.
- [x] Arrancar infraestructura de auditoría y aplicar migraciones; completar las comprobaciones pendientes de #249. Ejecución completa de Artina tras añadir `-T`: migración ya aplicada sin pendientes, duplicados y solo adición correctos.
- [x] Comprobar salud, indisponibilidad de base y recuperación; verificar persistencia tras reiniciar sin borrar volúmenes. Salud/preparación correctas; base detenida produce readiness 503 con proceso vivo, recupera sin reiniciar API y conserva el evento. Vhost de prueba del broker conservado tras reinicio.
- [x] Confirmar que no se han modificado datos ni requisitos de arranque de los servicios existentes. Comparados los objetos Compose normalizados de `database`, `backend` y `frontend-web` contra `3b63d1b`: idénticos. No se han ejecutado operaciones sobre sus bases.
- [x] Registrar evidencias, revisar diff y preparar el commit autorizado de #250, incluyendo la corrección TTY y este cierre.

**Commit propuesto:** `build: integrar la infraestructura de auditoría en compose (#250)`.

## Comprobaciones finales

Ejecutar los comandos del servicio desde `audit-service/` y los de Git/Compose desde la raíz. Los scripts se incorporarán en las tareas correspondientes.

| Comprobación | Comando o procedimiento previsto | Resultado real |
| --- | --- | --- |
| Contratos | Revisión de ejemplos, campos, operaciones y enlaces | Correcto para #247: tres bloques JSON válidos, enlaces locales existentes y revisión frente a código/fichas en `9fbbc59` |
| Unitarias | `pnpm test` | #249: 39 pruebas correctas en cinco suites, ejecutadas mediante `npm run test` sobre dependencias instaladas con pnpm |
| Tipos | `pnpm run typecheck` | #249: correcto mediante `npm run typecheck` |
| Lint | `pnpm run lint` | #249: sin errores ni avisos mediante `npm run lint` |
| Build | `pnpm run build` | #249: correcto mediante `npm run build`; cliente compilado importado, construido y cerrado correctamente sin conexión |
| Arranque compilado | #248: `node dist/main.js`; #249: contexto Nest compilado con URL de prueba y conexión diferida | #248: servidor arranca. #249: módulos e inyección de persistencia/preparación correctos, salud devuelve ok y contexto cierra sin conexión. HTTP del anfitrión bloqueado por permisos de socket |
| Esquema | `pnpm exec prisma validate --config prisma7.config.ts` | Correcto en #249, generación correcta y estructura SQL contrastada con migrate diff |
| Migraciones | Despliegue inicial y repetido sobre base aislada | Correcto en las salidas de Artina: inicial aplicada y segunda ejecución con `No pending migrations to apply` |
| Unicidad y solo adición | Inserciones duplicadas y UPDATE/DELETE/TRUNCATE | Correcto: UUID repetido y pareja incidencia/versión repetida rechazados; modificación, borrado y truncado impedidos |
| Compose | `docker compose config --quiet` con y sin perfil `audit` | Correcto; Artina confirma construcción y arranque real de las imágenes, base, broker y API saludables |
| Script de verificación | `node --check audit-service/scripts/verificar-infraestructura.mjs` y `npm run verify:infra` | Sintaxis correcta; recorrido completo superado por Artina el 2026-12-08. Primera ejecución detectó TTY; corregido con `-T`. Contenedores/red retirados al finalizar, volúmenes conservados |
| Salud y persistencia | Arranque, fallo/recuperación de base y reinicio sin borrar volúmenes | Correcto: HTTP 200/503 según disponibilidad, recuperación sin reiniciar API, evento conservado y vhost del broker conservado tras reinicio |
| Diff y documentación | `git diff --check`, comprobación de enlaces y comparación de Compose | Sin errores; enlaces locales correctos en seis documentos y tres servicios existentes idénticos al baseline |

- [x] Comprobar los siete criterios del spec y registrar límites del alcance.
- [x] Ejecutar las comprobaciones pertinentes del servicio y `git diff --check`; no repetir suites tras cambios exclusivamente documentales.
- [x] Confirmar commits previos y preparar únicamente archivos de #250 para el commit final; comprobar árbol limpio después de guardarlo.
- [x] Preparar para Artina el comando para subir la rama y abrir una única PR hacia `dev`.
- [x] Preparar título y descripción detallada con alcance final, referencia a #246 y sus cuatro subissues, validación ejecutada y límites reales.

## Confirmación de implementación

- Estado final: implementado y verificado para el alcance de #246; cuatro subissues completadas.
- Fecha de revisión: 2026-12-08.
- Resultado entregado: contratos, estructura, modelo y migración, salud/preparación, Dockerfile, Compose opcional, script de verificación y documentación. Prueba real completa superada desde la terminal de Artina según su salida adjunta; no quedan verificaciones pendientes dentro de esta issue.

| Criterio de aceptación | Evidencia concreta | Resultado |
| --- | --- | --- |
| 1. Contratos completos y coherentes | `docs/auditoria/contratos.md`: inventario, evento v1, ejemplos y consultas futuras; enlaces y JSON comprobados | Cumplido en documentación; comportamiento pendiente de implementar |
| 2. Arranque, configuración y salud | 39 pruebas, tipos/lint/build y contexto Nest correctos; salud real y caída/recuperación correctas | Cumplido |
| 3. Migraciones reproducibles y unicidad | Base aislada, reaplicación sin pendientes y rechazos de duplicados | Cumplido |
| 4. Modelo independiente y consultable | Esquema, restricciones e índices validados; SQL real de unicidad y solo adición correcto, sin relaciones externas | Cumplido |
| 5. Infraestructura con salud y persistencia | Recorrido completo con Compose, base/broker saludables y datos conservados | Cumplido |
| 6. Procedimiento reproducible documentado | README, guías y script utilizados durante el recorrido real | Cumplido |
| 7. Alcance conservado | Diff y comparación normalizada de los servicios Compose existentes | Cumplido; sin cambios de lógica de negocio, frontends o datos principales |

| Preparación | Resultado |
| --- | --- |
| Issues y referencias | Revisadas; #246 comprende #247, #248, #249 y #250. |
| Base actualizada | Comprobada rama `feature/infraestructura-auditoria` en `9fbbc59`, tras actualización por Artina. |
| Revisión de documentos y diff | #247: revisión documental correcta. #248: código, scripts y README revisados; `git diff --check` correcto. Exclusiones de node_modules, dist, .env y cliente generado verificadas. |

- Decisiones y desviaciones: se seguirá inicialmente un commit por subissue; se propondrá dividirlo si aparece trabajo independiente o demasiado amplio.
- Decisiones de #247: un evento por operación confirmada; asignación incluye su efecto de estado; fotos forman parte del inventario; operaciones aceptadas sin diferencia de valores se conservan; identidad automática explícita; historial por clave sin prometer instantánea ante entregas tardías; agregados limitados a 366 días.
- Decisiones de #248: usar validación pura y `dotenv`, sin añadir una biblioteca de configuración para dos variables; puerto 3001; salud sin dependencias externas. Consultadas las referencias oficiales de [arranque Nest](https://docs.nestjs.com/first-steps), [ciclo de vida](https://docs.nestjs.com/fundamentals/lifecycle-events) y [configuración Vitest](https://vitest.dev/config/); no hay herramienta Context7 disponible en esta sesión.
- Decisiones de #249: URL independiente obligatoria, conexión diferida, readiness con consulta acotada y trigger de solo adición. Prisma CLI permanece como dependencia de desarrollo y se ejecuta en una imagen de migración separada. Referencias: [generador Prisma 7](https://www.prisma.io/docs/orm/v7/prisma-schema/overview/generators), [configuración](https://www.prisma.io/docs/orm/v7/reference/prisma-config-reference) y [pool](https://www.prisma.io/docs/orm/v7/prisma-client/setup-and-configuration/databases-connections/connection-pool).
- Decisiones de #250: perfil opcional `audit`, migración antes de servir, puertos solo locales y proyecto de prueba aislado. Consultados los contratos oficiales de [orden de arranque](https://docs.docker.com/compose/how-tos/startup-order/), [perfiles](https://docs.docker.com/compose/how-tos/profiles/) e [imagen RabbitMQ](https://hub.docker.com/_/rabbitmq).
- Limitaciones y pendientes: instalaciones realizadas por Artina mediante npx; scripts ejecutados con `npm run`, sin instalar con npm ni crear package-lock.json. Docker sigue restringido desde el asistente, por lo que la evidencia real procede de la ejecución y salida aportadas por Artina. La verificación cubre infraestructura y persistencia, no entrega de eventos: productor, consumidor, rol auditor, consultas, autenticación interna y dashboard corresponden a las siguientes issues. No se demuestra persistencia de mensajes ni rendimiento productivo.
- Commits del asistente: #249 en `cf5094f`; #250 en el commit que incluye este cierre. No se ha hecho push.
