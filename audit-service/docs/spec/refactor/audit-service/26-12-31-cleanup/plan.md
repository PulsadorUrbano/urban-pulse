# 2027-01-02 — Plan: limpieza y actualización documental de auditoría

- Responsable: Artina (`artina09`). Asistente: Codex; modelo GPT-6, variante exacta no expuesta.
- Especificación: [spec.md](spec.md).
- Issue: [#332](https://github.com/PulsadorUrbano/urban-pulse/issues/332). PR: [#349](https://github.com/PulsadorUrbano/urban-pulse/pull/349), hacia `dev`.
- Rama: `refactor/audit-service-cleanup`.
- Base verificada de la PR: `2b9e29d6f1ab7079d952676f2b3f2e604556419b`.
- Cabeza publicada: `e9fff6e3660b24321951f9a3174966c9ce12ed9d`; un commit, 126 archivos en la PR consultada el 2027-01-02.
- Estado: limpieza publicada y comprobada; ampliación documental y pareja spec/plan preparadas localmente, pendientes de commit/push y revisión de la PR.

## Alcance y procedencia

Este plan consolida a posteriori, por solicitud expresa de Artina, la limpieza publicada y las correcciones documentales realizadas después. No reconstruye una aprobación previa inexistente ni considera publicados los cambios locales.

La [nota de refactorización anterior](../26-12-31-cleanup.md) conserva la preparación, actualización de base y resultados de cada momento. Este plan pasa a ser el seguimiento consolidado. Las fases multicomponente anteriores conservan sus propios planes y evidencias.

La pareja se guarda en `audit-service/docs/spec/refactor/audit-service/26-12-31-cleanup/`, junto a la nota existente. El propietario es el microservicio; las adaptaciones del backend y las guías globales son dependencias directas de la limpieza.

## Restricciones y decisiones de ejecución

- Mantener la rama actual y los cambios locales existentes. Artina conserva el circuito manual de commit y push; no publicar, comentar, cerrar ni integrar la PR desde esta tarea.
- Conservar comportamiento y contratos públicos, esquema/migraciones, dependencias/lockfiles, Compose y ejemplos de entorno.
- Nombres internos en inglés por petición de Artina; documentación y mensajes en español. Mantener los identificadores externos e históricos que exija la compatibilidad.
- No instalar dependencias ni arrancar servicios. La creación de spec/plan solo requiere comprobaciones documentales.
- No repetir Docker, carga, restauración o validación manual completa; conservar la procedencia de las evidencias anteriores.
- Aceptar el ADR como decisión de arquitectura sin inventar cobertura global, retención aprobada ni aceptación operativa del cliente.

## Preparación verificada

- [x] Leer `AGENTS.md` raíz, estado Git, nota previa, documentación modificada y plantillas existentes de spec/plan/refactor.
- [x] Consultar #349: abierta, sin merge, con base `dev` y rama/cabeza coincidentes con el checkout local.
- [x] Comparar la limpieza publicada con `2b9e29d...e9fff6e` y separar las trece modificaciones documentales locales.
- [x] Confirmar que la base incluye #331 mediante squash `f70b183` y la integración posterior de #301; no atribuir sus correcciones a código nuevo de #349.
- [x] Reutilizar la información de verificaciones ya registrada, distinguiéndola de las comprobaciones realizadas durante la revisión documental.

## Mapa de cambios de la PR publicada

Todas las rutas de las tablas parten de la raíz del repositorio. El inventario concreto de antes/después y los comandos están en la especificación.

| Archivos o grupo | Cambio incluido en `e9fff6e` |
| --- | --- |
| `audit-service/src/` | Renombrados de estructura y símbolos; módulos `health`, `config`, `consumer`, `queries`, `persistence`, `observability`, arranque y CLI. |
| `audit-service/src/contracts/audit-event.ts` | Tipos v1 sin Prisma y catálogo de acciones reutilizado por validación y consultas. |
| `audit-service/test/` | Renombrados, imports y referencias de las pruebas, incluidas fixtures de consumo. |
| `audit-service/scripts/`, `audit-service/package.json` | Rutas vigentes de infraestructura, consumidor y sonda; comandos `verify:consumer` y `audit:replay`. |
| `audit-service/README.md`, `audit-service/docs/development.md` | README reducido y detalle local separado. |
| `audit-service/.dockerignore` | Exclusión de `docs` del contexto Docker. |
| `.github/workflows/audit-service-build.yml` | CI propia de instalación, build, tipos, lint, unitarias y sintaxis. |
| `backend/scripts/auditoria/entorno-integrado.mjs`, `backend/scripts/auditoria/preparar-carga.mjs` | Referencias al código compilado renombrado. |
| `backend/scripts/verificar-auditoria-carga.mjs`, `backend/scripts/verificar-auditoria-operacion.mjs`, `backend/scripts/verificar-consultas-auditoria.mjs`, `backend/scripts/verificar-observabilidad.mjs` | Imports y símbolos actuales de auditoría, sin debilitar aserciones. |
| `backend/README.md`, fichas `get-audit-events`, `get-audit-events-eventid`, `get-audit-statistics` | Enlaces, referencias y comandos actualizados. |
| `docs/auditoria/contratos.md`, `docs/auditoria/operacion.md`, `docs/deployment.md`, `docs/development.md` | Contrato implementado, operación y rutas/comandos actuales. |
| `audit-service/docs/spec/refactor/audit-service/26-12-31-cleanup.md` | Nota de la refactorización y antecedentes de verificación. |

## Tarea 1 — Reorganizar código, contrato y pruebas

**Criterios:** CA1, CA2, CA5.

- [x] Renombrar carpetas, archivos interiores, símbolos y pruebas; conservar ESM y referencias compiladas.
- [x] Mantener salud existente bajo `health`, sin cambiar `/health` ni `/health/ready`.
- [x] Separar los tipos de evento y centralizar el catálogo dentro del servicio, sin paquete compartido ni modificación de eventos v1.
- [x] Actualizar verificadores backend y conservar mensajes, cursor, metadatos AMQP y telemetría externos.
- [x] Mantener los nombres históricos de migraciones y los identificadores generados por Prisma.

## Tarea 2 — Simplificar guías, limpiar rutas y añadir CI

**Criterios:** CA3, CA4, CA5.

- [x] Reducir README, separar desarrollo local y concentrar recuperación en la guía global.
- [x] Renombrar comandos/scripts y actualizar referencias operativas.
- [x] Revisar archivos para eliminación; retirar rutas antiguas y conservar configuraciones, pruebas, sonda, detector de huecos, migraciones e informes útiles.
- [x] Excluir `docs` del contexto Docker y añadir workflow Node.js 22 con el lockfile existente.
- [x] Conservar las correcciones de #331 y la comprobación HTTP de Nginx ya documentada.

## Tarea 3 — Aceptar ADR y corregir documentación compartida

**Criterios:** CA6, CA7, CA8. Cambios preparados localmente después de publicar `e9fff6e`.

- [x] Actualizar las trece rutas descritas individualmente en la especificación, incluyendo la nota previa.
- [x] Sustituir descripciones de consumidor/dashboard futuros y autenticación pendiente por el estado implementado.
- [x] Marcar el ADR 0011 aceptado por Artina el 2027-01-02; separar decisión arquitectónica de pendientes operativos.
- [x] Corregir el C4: la web usa backend con JWT; backend usa Bearer interno para consultar auditoría. Actualizar outbox y captura en creación/fotos.
- [x] Etiquetar PNG originales como históricos; conservar las fuentes Mermaid actualizadas sin atribuirles imágenes regeneradas.
- [x] Corregir recepción de la URL AMQP por ambos procesos y las instrucciones de recreación tras cambiar configuración.
- [x] Reparar los dos enlaces de primera ejecución y diferenciar infraestructura del verificador completo.
- [x] Actualizar cabeceras de spec/plan de #279 a #331 integrada y #349 abierta, conservando sus registros cronológicos.
- [x] Conservar la cobertura desconocida, retención definitiva, colector común y aceptación operativa como pendientes.

## Tarea 4 — Consolidar spec y plan solicitados

**Criterio:** CA8. Esta tarea añade documentación y no cambia código ejecutable.

- [x] Crear la especificación con alcance completo, antes/después, trece correcciones por archivo, compatibilidad y criterios de aceptación.
- [x] Crear este plan con tareas, procedencia de resultados, estado de publicación y pendientes.
- [x] Enlazar la pareja desde la nota previa para conservar las referencias existentes de la PR.
- [x] Verificar enlaces, anclas, UTF-8 y diff de la pareja final y registrar el resultado antes de la entrega.

## Evidencias y resultados por etapa

### Antecedentes de preparación

La nota previa registra una línea base de 277 pruebas de auditoría y 819 de backend antes de incorporar todas las correcciones/base definitivas. Son etapas anteriores; no sustituyen los resultados posteriores. La ejecución inicial backend que incluyó un worktree temporal anidado se interrumpió; el worktree se trasladó fuera del repositorio y la suite correcta se ejecutó después. No se cambió la configuración del runner para ocultarlo.

### Limpieza sobre la base actualizada, antes de publicar `e9fff6e`

Resultados registrados en la nota previa y en la PR; no se vuelven a ejecutar al escribir este plan.

| Comprobación | Resultado registrado |
| --- | --- |
| Backend: build y lint | Correctos; dos avisos previos en pruebas sin modificar. |
| Backend: unitarias | 825 pruebas en 63 suites correctas. |
| Auditoría: build, tipos y lint | Correctos. |
| Auditoría: unitarias | 278 pruebas en 19 suites correctas. |
| Verificadores | Nueve scripts con sintaxis correcta; 49 imports/exports compilados e interfaces comprobados. |
| Documentación de aquella revisión | 39 enlaces relativos correctos y `git diff --check` correcto. |

La reducción del README de 17.928 a 3.114 bytes corresponde a una etapa registrada antes de añadir los enlaces posteriores; no es una medida del README final de esta revisión.

### CI de la cabeza publicada `e9fff6e`

Consultada en GitHub durante la revisión del 2027-01-02; no equivale a CI ejecutada sobre el diff local todavía sin publicar.

| Workflow | Ejecución | Estado |
| --- | --- | --- |
| Audit Service — compilación y pruebas | [53270099069](https://github.com/PulsadorUrbano/urban-pulse/actions/runs/53270099069) | Completada, correcta. |
| Backend — compilación y pruebas | [53270099034](https://github.com/PulsadorUrbano/urban-pulse/actions/runs/53270099034) | Completada, correcta. |
| Backend — arranque con Compose | [53270098959](https://github.com/PulsadorUrbano/urban-pulse/actions/runs/53270098959) | Completada, correcta. |

### Revisión documental local del 2027-01-02, anterior a esta pareja

Ejecutada por el asistente en esta sesión, sobre la rama de limpieza, sin cambios nuevos de código:

| Directorio | Comando o comprobación | Resultado |
| --- | --- | --- |
| `audit-service/` | `npm run build` | Correcto; Prisma generado y compilación correcta. |
| `audit-service/` | `npm run typecheck` | Correcto. |
| `audit-service/` | `npm run lint` | Correcto. |
| `audit-service/` | `npm test -- --reporter=dot` | 278 pruebas / 19 suites correctas. |
| Raíz | `node --check` sobre nueve verificadores | Correcto. |
| Raíz | Comparación de acciones del productor y `src/contracts/audit-event.ts` | Mismas cinco acciones. |
| Raíz | Comprobación de enlaces y anclas | 262 referencias en 25 documentos; ninguna rota. |
| Raíz | UTF-8 y `git diff --check` | Trece archivos Markdown locales válidos, sin errores de diff. |

Esos recuentos describen la revisión antes de crear spec/plan. La siguiente comprobación registra la pareja final sin sustituir sus cifras por las anteriores.

### Comprobación final de esta consolidación

Comprobación del 2027-01-02 tras crear la pareja: 272 enlaces y anclas relativos en 27 documentos, sin referencias rotas, incluyendo los dos archivos nuevos y la referencia añadida a la nota anterior. UTF-8 válido y sin marcadores de plantilla pendientes en todos los archivos modificados o nuevos. `git diff --check` correcto sobre los archivos ya versionados; los dos archivos nuevos se comprueban además por espacios finales y fin de archivo. Contraste con `2b9e29d`: sin diferencias de esquema, migraciones, lockfiles, Compose ni ejemplos de entorno revisados.

Solo documentación: no se repiten build, tipos, lint ni unitarias porque no cambió código desde la ejecución anterior. La comprobación documental no equivale a repetir las verificaciones integradas.

## Confirmación de implementación

| Criterio | Evidencia y estado |
| --- | --- |
| CA1 — Estructura | Implementado en `e9fff6e`; build/tipos/unitarias y referencias compiladas comprobadas. |
| CA2 — Contrato | Tipos separados y catálogo centralizado; comparación de acciones correcta, sin cambio de formato. |
| CA3 — Guías y comandos | README, desarrollo, operación, scripts y manifiesto actualizados en la limpieza. |
| CA4 — CI | Workflow presente; ejecución propia sobre `e9fff6e` correcta. |
| CA5 — Compatibilidad | Sin cambios de migraciones, esquema, dependencias, lockfiles, Compose ni ejemplos; regresión registrada y correcciones base conservadas. No acredita nuevamente el recorrido integrado tras renombrar. |
| CA6 — ADR | Actualizado y aceptado por Artina; modificación local pendiente de publicación. |
| CA7 — Documentación | Correcciones por archivo completadas; comprobación previa de 262 enlaces correcta. |
| CA8 — Spec y plan | Ambos creados y comprobados; resultados y límites separados por etapa. Pendiente publicación manual. |

### Publicación y límites pendientes

- [ ] Artina realiza commit y push de las correcciones y de estos documentos a la misma rama; #349 se actualizará sin una PR adicional.
- [ ] Comprobar los checks que GitHub ejecute sobre la nueva cabeza; no atribuirle los del commit anterior.
- [ ] Revisión e integración de #349 por el circuito del equipo.

Los recorridos integrados Docker, carga, restauración y validación manual completa no se han repetido para la limpieza. Sus evidencias conservan fechas, revisiones y límites originales. No se regeneran PNG, no se acredita despliegue cloud, restauración física del broker, permisos SQL de producción ni integración con el colector común. La fecha global de cobertura, retención definitiva y aceptación operativa del cliente permanecen pendientes; no impiden registrar como aceptada la decisión arquitectónica.
