# 2026-12-31 - Limpieza del servicio de auditoría

Referencia consolidada de la PR #349: [especificación](26-12-31-cleanup/spec.md) y [plan con tareas, resultados y pendientes](26-12-31-cleanup/plan.md), creados por petición de Artina el 2027-01-02. Esta nota conserva la cronología previa; sus estados y recuentos corresponden al momento indicado en cada apartado.

- Responsable: Artina (`artina09`). Asistente: Codex, GPT-6.
- Rama: `refactor/audit-service-cleanup`.
- Base actual: origin/dev en 2b9e29d, tras integrar #331 mediante squash en f70b183 y la PR #301. La preparación inicial partió de feature/validacion-operacion-auditoria en 421e074.
- Objetivo: unificar nombres internos en inglés, reducir documentación duplicada y añadir CI sin modificar los contratos ni la persistencia.
- Estado actual (2027-01-02): limpieza publicada en `e9fff6e`, [PR #349](https://github.com/PulsadorUrbano/urban-pulse/pull/349) abierta hacia `dev`. Los apartados de preparación conservan los estados y resultados de cada momento.

## Cambios

| Antes | Ahora |
| --- | --- |
| `src/salud` | `src/health` |
| `src/configuracion` | `src/config` |
| `src/consumo` | `src/consumer` |
| `src/consultas` | `src/queries` |
| `src/persistencia` | `src/persistence` |
| `src/observabilidad` | `src/observability` |
| `arranque.ts` | `bootstrap.ts` |
| `reenviar-fallido.ts` | `replay-failed.ts` |
| `consumidor-auditoria.service.ts` | `audit-consumer.service.ts` |
| `persistir-evento.service.ts` | `event-store.service.ts` |
| `validar-evento.ts` | `validate-event.ts` |
| `scripts/consumidor-prueba.mjs` | `scripts/consumer-probe.mjs` |
| `scripts/verificar-consumidor.mjs` | `scripts/verify-consumer.mjs` |
| `scripts/verificar-infraestructura.mjs` | `scripts/verify-infrastructure.mjs` |
| `verify:consumidor` | `verify:consumer` |
| `audit:reenviar` | `audit:replay` |

Se actualizan archivos interiores, clases, tipos, métodos, variables, pruebas, imports y referencias de los verificadores del backend. Los nombres de los modelos generados por Prisma, alias SQL, claves del cursor, metadatos AMQP, resultados de CLI y etiquetas de telemetría se conservan para mantener compatibilidad. Las rutas HTTP, secretos y variables de entorno, campos y valores del evento v1, mensajes y migraciones permanecen iguales. La opción de confirmación de CLI sigue siendo `--confirmar`.

El contrato TypeScript de eventos se separa en `src/contracts/audit-event.ts`, sin dependencia de Prisma. La validación y las consultas usan el mismo catálogo de acciones; se elimina la copia duplicada.

El README conserva inicio, comandos, salud y enlaces. El detalle local queda en `docs/development.md` y la recuperación se concentra en `docs/auditoria/operacion.md` de la raíz. Se actualiza el estado del contrato documental.

Los planes de infraestructura, consumo, consultas y operación se mantienen en la raíz porque incluyen cambios en infraestructura o varios componentes. Esta refactorización pertenece al servicio y se documenta aquí.

## Archivos revisados para eliminación

Se retiran las rutas antiguas mediante renombrado y sus directorios vacíos. Los archivos de configuración de NestJS, TypeScript, Prisma, pnpm, Vitest y Oxlint son necesarios para compilación, instalación o pruebas. `consumer-probe.mjs` es un proceso del verificador de recuperación; `gap-detector.service.ts` se usa para comprobar huecos. Las pruebas, migraciones y evidencias originales de carga/operación conservan referencias y finalidad, por lo que se mantienen. La compilación limpia `dist/` y lo regenera con las rutas actuales; los artefactos generados no se versionan.

## Verificación

- Base antes de la limpieza: compilación y 277 pruebas unitarias correctas.
- Auditoría: build, typecheck y lint correctos; 19 suites y 277 pruebas correctas tras el último cambio. Ejecución local con Node.js 24.14.0; la CI declara Node.js 22.
- Backend: build y lint correctos; 62 suites y 819 pruebas correctas. Lint mantiene dos avisos en archivos de pruebas no modificados (`logSpy` sin usar y spread de una instancia de clase).
- Nueve verificadores comprobados sintácticamente; 49 imports/exports del código compilado, configuración de módulos y API del transporte comprobados sin conexiones externas. Se verifican 39 enlaces relativos de la documentación revisada.
- README reducido de 17.928 a 3.114 bytes. Formato unificado con la configuración de Prettier del backend. Esquema Prisma, migraciones, Compose y ejemplos de entorno sin cambios.
- Los planes históricos conservan las instrucciones y evidencias originales; la tabla anterior registra los comandos actuales. No se crean commits ni se realiza push.
- La CI añade instalación con lockfile, compilación, tipos, lint, pruebas unitarias y sintaxis de scripts para cambios de audit-service.
- Docker, migraciones reales, carga y validación manual completa quedan fuera de esta ejecución, conforme a lo acordado. La CI no se considera ejecutada hasta que GitHub Actions la procese.


## Correcciones posteriores de la PR base #331

Las correcciones pedidas por Sofía se preparan por separado en feature/validacion-operacion-auditoria y se trasladan a esta limpieza: retirada del inventario de procesos, secreto de métricas independiente de notificaciones y bloqueo de rutas internas en Nginx. Se conservan los renombrados y el resto de esta refactorización. La corrección del servicio se adapta a observability/config.ts y sus pruebas. Resultados y límites de la revisión en el plan global de #279; no se considera publicada hasta el commit/push de Artina.

## Actualización de base - 2027-01-02

La PR #331 está integrada por Alewuito mediante squash. Se comprueba que los 77 archivos aportados coinciden con la revisión aprobada e9b1b7a y permanecen intactos en dev. Los cuatro checks del commit integrado están correctos. Se conserva la comprobación real de Nginx documentada por Sofía, incluidas las doce variantes internas y las rutas públicas; no vuelve a figurar como pendiente.

Tras el fetch de Artina, la rama de limpieza se coloca sobre origin/dev en 2b9e29d sin crear commits ni hacer push. Se preservan los archivos de la limpieza mediante copia verificada y hashes, y se incorporan los dieciséis archivos cambiados desde la base anterior: documentación de Nginx, ADR y la integración posterior de k6. La rama ya no arrastra como ancestros los commits antiguos de la PR #331.

Verificación tras actualizar la base: build y lint correctos en ambos componentes, tipos de auditoría correctos, 278 pruebas/19 suites de auditoría y 825 pruebas/63 suites de backend correctas. Backend conserva los dos avisos de lint ya documentados. Nueve verificadores y sus 49 imports/exports compilados comprobados; 39 enlaces relativos correctos y git diff --check sin incidencias. No hay diferencias de la limpieza en los informes saneados, las correcciones de seguridad/proxy, los documentos globales de #279, el ADR ni los archivos de k6 integrados.

La primera ejecución de backend se interrumpe al detectar que el runner incluía el worktree temporal anidado de la revisión. Ese worktree se mueve fuera del repositorio, conservando su contenido, y se repite la suite correcta con los 825 casos anteriores; no se modifica la configuración de Vitest. No se repiten Docker, carga ni aceptación manual completa. La rama queda lista para commit y push por Artina, con base dev y sin commits propios todavía.

## Revisión documental y aceptación del ADR - 2027-01-02

Artina solicita aceptar el ADR 0011 y revisar la coherencia de auditoría con su implementación, incorporando las correcciones a esta misma rama. Se comprueba en GitHub que #331 quedó integrada en `dev` el 2027-01-01 mediante squash `f70b183` y que #349 sigue abierta con la rama local `refactor/audit-service-cleanup` y cabeza `e9fff6e`.

El ADR pasa a aceptado como decisión arquitectónica por Artina. Se mantienen expresamente los pendientes de aceptación operativa del cliente, retención definitiva, colector común y fecha global de cobertura. Se actualizan README raíz y del servicio, arquitectura, diseño consolidado, C4, desarrollo, despliegue, contratos, operación y cabeceras de spec/plan de #279. Los C4 muestran consultas web a través del backend con JWT y Bearer interno, outbox transaccional y flujo asíncrono implementados. Los PNG antiguos se conservan como enlaces históricos fechados, sin presentarlos como diagramas actuales. Se corrigen dos enlaces antiguos de arranque a una sección que ya no existía.

Revisión cruzada de contrato, catálogo de acciones del productor/consumidor, módulos, configuración, salud, persistencia, consumo, Compose, Dockerfile y verificadores. No se modifican código de producción, pruebas, dependencias, migraciones, configuración ni informes históricos. Las rutas y comandos antiguos de los planes de fase siguen siendo evidencia histórica; los comandos vigentes están en README, desarrollo y operación.

Comprobaciones locales nuevas: build, tipos y lint correctos; 278 pruebas en 19 suites correctas; nueve verificadores con sintaxis correcta. Los tres workflows de la PR sobre `e9fff6e` están completados con éxito: auditoría, backend y arranque backend con Compose. Esos checks corresponden al commit publicado, no a estas modificaciones documentales todavía locales. No se repiten los recorridos Docker, carga, restauración ni validación manual completa; no se atribuyen ejecuciones nuevas a los informes anteriores.

Verificados 262 enlaces relativos y anclas en 25 documentos, sin referencias rotas; los trece archivos modificados son Markdown con UTF-8 válido y `git diff --check` correcto. Los cambios de esta revisión quedan locales, sin commit ni push, para el mismo circuito de publicación manual de Artina.
