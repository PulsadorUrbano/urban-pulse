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
- Estado: spec y plan aprobados por Artina el 2026-12-08. #247 definida y pendiente del commit de Artina; tareas 2 a 4 no iniciadas.

## Restricciones generales

- Respetar el alcance de #246: no implementar outbox, publicación, consumo, consultas de auditoría ni interfaz web.
- Código propio y documentación en español, sin emojis. Conservar identificadores de contratos públicos y dependencias; TypeScript estricto, ESM e imports relativos con `.js`.
- No modificar datos ni migraciones de la base principal. Utilizar una base de prueba independiente para verificar persistencia.
- Mantener credenciales fuera de Git y de las salidas de comprobación; no sustituir el `.env` del usuario.
- Artina realizará los commits y el push. Parar al terminar cada subissue; proponer varios commits si el tamaño o la independencia de los cambios lo justifican.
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
| Crear | audit-service/.gitignore, .env.example y README.md | Exclusiones, configuración y uso del servicio. |
| Modificar | docker-compose.yml y .env.example | Servicios, volúmenes, red y variables de infraestructura. |
| Modificar según proceda | README.md, docs/development.md y docs/deployment.md | Arranque y migraciones locales. |
| Actualizar | docs/spec/features/08-12-26-infraestructura-auditoria/spec.md y plan.md | Requisitos, decisiones y evidencias reales. |

## Preparación

- [x] Leer las issues #246 a #250, diseño, ADR, instrucciones y convenciones del repositorio.
- [x] Confirmar árbol de trabajo inicialmente limpio y rama local `dev`.
- [x] Recibir el visto bueno de Artina para el spec y el plan (2026-12-08).
- [x] Actualizar `dev`, comprobar diferencias relevantes y crear la rama de trabajo conservando estos documentos. Artina actualizó la base y creó la rama; comprobado `HEAD=9fbbc59`.
- [ ] Confirmar herramientas disponibles: Node, pnpm y Docker. Leer instrucciones adicionales de las carpetas que se modifiquen.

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
- [ ] Recibir confirmación de Artina de que ha realizado el commit antes del bloque siguiente.

**Commit propuesto:** `docs: definir contratos de auditoría (#247)`.

## Tarea 2: estructura del servicio (#248)

**Archivos:** `audit-service/package.json`, lockfile, configuración TypeScript/Nest/Vitest/lint, `.gitignore`, `.env.example`, `README.md`, `src/main.ts`, módulo principal, configuración y salud con sus pruebas.

**Interfaces:** configuración de arranque validada y `GET /health`.

**Criterios cubiertos:** 2, 6 y 7.

- [ ] Crear proyecto mínimo independiente con stack coherente con el backend actualizado y scripts reproducibles.
- [ ] Validar configuración al arrancar, sin filtrar secretos en errores.
- [ ] Implementar salud del proceso y cierre ordenado; dejar la preparación de base para #249.
- [ ] Probar configuración válida/inválida y salud; ejecutar lint y compilación.
- [ ] Registrar resultados, revisar diff y parar para el commit de Artina.

**Commit propuesto:** `feat: crear la base del microservicio de auditoría (#248)`.

## Tarea 3: modelo y migración (#249)

**Archivos:** esquema Prisma, configuración, migración inicial y módulo de persistencia propios de `audit-service/`; preparación de base, scripts, dependencias y documentación afectados.

**Interfaces:** cliente Prisma independiente, migraciones y `GET /health/ready`.

**Criterios cubiertos:** 3, 4, 6 y 7.

- [ ] Traducir #247 al modelo persistente: tipos, UUID, actor, fechas, versiones y JSONB sin relaciones externas.
- [ ] Añadir unicidad por evento y por pareja incidencia/versión e índices compatibles con filtros y orden de paginación.
- [ ] Preparar generación de cliente y comando de migración, conexión y desconexión.
- [ ] Añadir salud de preparación que consulte la base con un tiempo de espera acotado y responda `503` ante fallo.
- [ ] Validar esquema y generación, ejecutar pruebas pertinentes, lint y build.
- [ ] Verificar migración inicial y repetida, persistencia de datos representativos y rechazo de UUID de evento duplicado sobre una base aislada. Si depende de Compose de #250, registrar expresamente esa verificación pendiente antes del commit.
- [ ] Registrar evidencias, revisar diff y parar para el commit de Artina.

**Commit propuesto:** `feat: añadir el modelo y las migraciones de auditoría (#249)`.

## Tarea 4: infraestructura en Docker Compose (#250)

**Archivos:** `audit-service/Dockerfile`, `.dockerignore`, `docker-compose.yml`, `.env.example`, README raíz y del servicio, `docs/development.md` y `docs/deployment.md` según lo necesario.

**Interfaces:** servicios `audit-service`, `audit-db` y `rabbitmq`, variables de entorno y procedimiento de migración/arranque.

**Criterios cubiertos:** 3, 5, 6 y 7.

- [ ] Construir imagen reproducible con archivos de ejecución, cliente Prisma y migraciones.
- [ ] Añadir base, broker y servicio; credenciales independientes, red, volúmenes y healthchecks.
- [ ] Documentar configuración y secuencia de arranque/migración, incluyendo ejecución fuera de Docker cuando proceda.
- [ ] Validar Compose sin mostrar valores de secretos y construir el servicio.
- [ ] Arrancar infraestructura de auditoría y aplicar migraciones; completar las comprobaciones pendientes de #249.
- [ ] Comprobar salud, indisponibilidad de base y recuperación; verificar persistencia tras reiniciar sin borrar volúmenes.
- [ ] Confirmar que no se han modificado datos ni requisitos de arranque de los servicios existentes.
- [ ] Registrar evidencias, revisar diff y parar para el commit de Artina.

**Commit propuesto:** `build: integrar la infraestructura de auditoría en compose (#250)`.

## Comprobaciones finales

Ejecutar los comandos del servicio desde `audit-service/` y los de Git/Compose desde la raíz. Los scripts se incorporarán en las tareas correspondientes.

| Comprobación | Comando o procedimiento previsto | Resultado real |
| --- | --- | --- |
| Contratos | Revisión de ejemplos, campos, operaciones y enlaces | Correcto para #247: tres bloques JSON válidos, enlaces locales existentes y revisión frente a código/fichas en `9fbbc59` |
| Unitarias | `pnpm test` | Pendiente |
| Lint | `pnpm run lint` | Pendiente |
| Build | `pnpm run build` | Pendiente |
| Esquema | `pnpm exec prisma validate --config prisma7.config.ts` | Pendiente |
| Migraciones | Despliegue inicial y repetido sobre base aislada | Pendiente |
| Unicidad | Intento de insertar dos eventos con el mismo `eventId` | Pendiente |
| Compose | `docker compose config --quiet` y construcción del servicio | Pendiente |
| Salud y persistencia | Arranque, fallo/recuperación de base y reinicio sin borrar volúmenes | Pendiente |
| Diff | `git diff --check` | Sin errores en #247; archivos nuevos revisados además directamente para comprobar enlaces y espacios finales |

- [ ] Comprobar los siete criterios del spec y registrar limitaciones pendientes.
- [ ] Ejecutar las comprobaciones finales pertinentes del servicio y `git diff --check`.
- [ ] Confirmar los commits realizados por Artina y que el árbol de trabajo está limpio.
- [ ] Indicar a Artina que ya puede subir la rama y abrir una única PR hacia `dev`.
- [ ] Entregar título y descripción detallada con alcance final, referencia a #246 y sus cuatro subissues, validación ejecutada y pendientes reales.

## Confirmación de implementación

- Estado final: implementación parcial; contrato documental #247 definido, servicio e infraestructura pendientes.
- Fecha de revisión: 2026-12-08.
- Resultado entregado: spec y plan aprobados, y `docs/auditoria/contratos.md`. No se ha modificado código, dependencias ni configuración de servicios.

| Criterio de aceptación | Evidencia concreta | Resultado |
| --- | --- | --- |
| 1. Contratos completos y coherentes | `docs/auditoria/contratos.md`: inventario, evento v1, ejemplos y consultas futuras; enlaces y JSON comprobados | Cumplido en documentación; comportamiento pendiente de implementar |
| 2. Arranque, configuración y salud | Pruebas y compilación de #248 | Pendiente |
| 3. Migraciones reproducibles y unicidad | Base aislada y reejecución de migraciones | Pendiente |
| 4. Modelo independiente y consultable | Esquema, restricciones e índices | Pendiente |
| 5. Infraestructura con salud y persistencia | Recorrido local con Compose | Pendiente |
| 6. Procedimiento reproducible documentado | README y guías actualizadas | Pendiente |
| 7. Alcance conservado | Revisión del diff | Pendiente |

| Preparación | Resultado |
| --- | --- |
| Issues y referencias | Revisadas; #246 comprende #247, #248, #249 y #250. |
| Base actualizada | Comprobada rama `feature/infraestructura-auditoria` en `9fbbc59`, tras actualización por Artina. |
| Revisión de documentos y diff | Correcta para #247; solo tres documentos nuevos. No se ejecutan tests ni servicios para esta entrega documental. |

- Decisiones y desviaciones: se seguirá inicialmente un commit por subissue; se propondrá dividirlo si aparece trabajo independiente o demasiado amplio.
- Decisiones de #247: un evento por operación confirmada; asignación incluye su efecto de estado; fotos forman parte del inventario; operaciones aceptadas sin diferencia de valores se conservan; identidad automática explícita; historial por clave sin prometer instantánea ante entregas tardías; agregados limitados a 366 días.
- Limitaciones y pendientes: comprobar herramientas al iniciar #248; no se han probado productor, consumidor ni rutas futuras. El rol auditor y la autenticación interna siguen pendientes de sus issues. Esperar al commit de #247 realizado por Artina antes de iniciar #248.
- Commits y push del asistente: ninguno; los realizará Artina.
