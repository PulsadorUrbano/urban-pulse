# 2026-12-13 — Plan de implementación: consumir y almacenar eventos de auditoría de forma fiable

- Desarrolladora responsable: Artina (`artina09`).
- Asistente de IA: Codex; modelo GPT-6, versión exacta no expuesta.
- Objetivo: almacenar eventos válidos sin duplicar ni sobrescribir historial y conservar los fallos para recuperación explícita.
- Arquitectura: consumidor NestJS en audit-service, Prisma/PostgreSQL independientes y topología RabbitMQ aditiva con traslados confirmados.
- Herramientas: Node.js 24.14.0 y npm 11.9.0 observados en el asistente; proyecto compatible con Node >=22, pnpm 10.34.8, NestJS 12, Prisma 7.10.1 y Vitest 4.1.2. Añadir amqplib 0.10.9 y @types/amqplib 0.10.8 propios del servicio tras aprobación.
- Especificación: [spec.md](spec.md).
- Rama: `feature/consumidor-auditoria`, desde `origin/dev` en `e13ded05acb3495244622b547da8ec840b5c0ff0`.
- Estado: aprobado por Artina el 2026-12-13; implementación en curso.

## Restricciones generales

- Una PR hacia dev para #262 e inicialmente un commit por subissue. Los documentos aprobados entrarán en el primero. Se pueden hacer esos commits; no hacer push ni abrir PR. Proponer antes una división adicional si resulta necesaria.
- Programar y documentar en español, sin emojis; conservar nombres públicos del contrato y APIs de biblioteca, TypeScript estricto e imports ESM .js.
- Mantener autenticación real, permisos, Authorize de Swagger, outbox y publicador existentes. El servicio no consulta la base principal.
- No modificar ni borrar registros históricos; reutilizar modelo, restricciones y trigger. No añadir storedAt ni migración innecesaria.
- Aplicar las precisiones de validación descritas en el spec solo tras su aprobación y actualizar contratos antes del código correspondiente.
- Instalar únicamente dependencias propias necesarias con pnpm, usando `npx --yes pnpm@10.34.8` si no está disponible. No crear package-lock.json ni depender de módulos del backend.
- Integración autorizada expresamente por #266: exclusivamente proyectos, bases, colas y credenciales aislados. Usar -T en docker compose exec/run; nunca down -v ni pruebas sobre las bases habituales.
- No crear reportes separados: tareas, comandos, resultados, procedencia, limitaciones y cierre se registran aquí.

## Preparación

- [x] Leer AGENTS.md raíz y backend, CONTRIBUTING, las cinco issues, diseño, ADR 0011, contratos, plantillas y documentos del publicador.
- [x] Revisar implementación real: arranque/configuración, persistencia/migración de audit-service, outbox/actor/evento, transporte/confirmaciones y trabajador publicador; revisar Compose y Dockerfile.
- [x] Confirmar ausencia de AGENTS.md y plantillas propias de audit-service en archivos versionados; no tomar instrucciones de node_modules como reglas del componente.
- [x] Consultar estado actual de PRs #292/#293/#295 y ramas remotas: integradas; ramas eliminadas en remoto. No usar su estado histórico de abiertas.
- [x] Verificar los 13 commits de dependencias como ancestros de origin/dev: 622988e, 3b63d1b, cf5094f, 0b0a785, eebe7f4, 33410dc, bb85075, 8c08937, a7a36a9, 3226680, 8fe8161, 216ca96 y 470b979.
- [x] Comprobar árbol limpio y crear rama desde dev remoto actualizado, sin arrastrar trabajo ajeno. Quitar seguimiento automático a origin/dev para evitar un push accidental contra esa rama.
- [x] Determinar alcance entre aplicación e infraestructura compartida y crear ambos documentos juntos en docs/spec/features/26-12-13-consumidor-auditoria/.
- [x] Consultar documentación oficial de RabbitMQ y amqplib sobre confirms, DLX y canales.
- [x] Recibir visto bueno explícito de Artina al spec y al plan: «adelante», 2026-12-13.
- [x] Tras aprobación, registrar baseline nuevo de audit-service: 39 pruebas, build y lint correctos. Vitest instalado 4.1.12; package.json declara ^4.1.2.

## Focos de revisión

| Riesgo | Tarea y prueba que debe detectarlo |
| --- | --- |
| JSON.parse acepta claves repetidas o redondea una fracción a entero | #263: parser de claves decodificadas, números exactos, UTF-8, Unicode y límites adversariales. |
| Ack prematuro o commit incierto | #263/#266: operación SQL pendiente/fallida y proceso interrumpido después del commit antes del ack. |
| SELECT previo no evita duplicados concurrentes | #264/#266: inserción concurrente real contra ambas restricciones, conciliación y fechas intactas. |
| Igualdad depende del orden de propiedades | #264: representación canónica completa y reconstrucción del modelo, con propiedades/escapes equivalentes y cambios distintos. |
| Out-of-order tratado como inválido o huecos expandidos hasta MAX_SAFE_INTEGER | #264: versiones 3/1/2 y rangos enormes calculados por intervalos. |
| Cola retry pierde espera o presupuesto al reiniciar | #265/#266: metadatos persistentes, espera cancelable, no-antes y reinicio durante espera. |
| Confirmación sin enrutamiento o pérdida entre colas | #265/#266: return+ack, nack, timeout, cierre, publicación aceptada con confirmación ocultada y caída antes del ack de origen. |
| Reenvío afecta mensajes ajenos o genera ciclo masivo | #265/#266: inspección, selección por huella, lote limitado, una entrega, techo de reenvíos y fallo de destino. |
| Shutdown desconecta Prisma antes de terminar o usa delivery tags antiguos | #265: hooks y recursos reales/dobles, cancelación de consumidores y callbacks de sesión vieja. |

## Mapa de archivos previsto

Rutas desde la raíz; ajustar nombres mínimos durante implementación sin ampliar alcance.

| Archivo o carpeta | Responsabilidad |
| --- | --- |
| audit-service/src/consumo/consumo.module.ts | Proveedores de validación, persistencia y consumidor. |
| audit-service/src/consumo/validacion/ | Parser estricto, tipos del evento validado y reglas v1. |
| audit-service/src/consumo/services/persistir-evento.service.ts | Inserción y conciliación con restricciones existentes; reconstrucción e igualdad semántica. |
| audit-service/src/consumo/services/detectar-huecos.service.ts | Intervalos de versiones ausentes desde audit-db, sin endpoint. |
| audit-service/src/consumo/services/transporte-consumidor.service.ts | Conexión, topología, canales, publicación confirmada y recuperación. |
| audit-service/src/consumo/services/consumidor-auditoria.service.ts | Consumo manual, decisiones, espera y ciclo de vida. |
| audit-service/src/consumo/configuracion/ | Constantes, códigos seguros y validación de metadatos operativos. |
| audit-service/src/cli/reenviar-fallido.ts | Inspección y reenvío explícito limitado usando transporte compartido. |
| audit-service/src/app.module.ts, src/arranque.ts, src/configuracion/entorno.ts | Inyección/configuración y hooks de cierre. |
| audit-service/package.json y pnpm-lock.yaml | Dependencias propias y scripts audit:reenviar / verify:consumidor. |
| audit-service/test/consumo/ y test/cli/ | Unitarias con dobles; adaptar pruebas de arranque/configuración afectadas. |
| audit-service/scripts/verificar-consumidor.mjs y audit-service/test/consumo/infra/compose.yml | Recorrido real aislado y puntos controlados de fallos. |
| docker-compose.yml, .env.example y audit-service/.env.example | Activación y URL explícitas de consumo. |
| audit-service/README.md, docs/auditoria/contratos.md y docs/development.md / deployment.md | Estado real, fechas, validación, recuperación y CLI. |
| Esta carpeta | Spec y seguimiento de resultados. |

El esquema Prisma y su migración de solo adición se conservan. Si se identifica una necesidad real de migración, documentarla y revisarla antes de introducirla. No se requieren fichas HTTP nuevas ni cambios del backend.

## #263: validación y persistencia de eventos consumidos

Commit previsto: `feat: validar y persistir eventos de auditoría consumidos (#263)`.

**Interfaces:** validar bytes/propiedades AMQP → evento v1 tipado o código inválido; persistir evento → resultado confirmado o error transitorio. Cablear el consumo de producción al completar #265, evitando habilitar un consumidor que descarte fallos durante una etapa intermedia.

**Criterios cubiertos:** 1 y 2; compatibilidad de 8.

- [x] Documentar las precisiones aprobadas de Unicode/UUID/fechas/motivo y el uso de receivedAt en lugar de añadir storedAt.
- [x] Crear parser seguro: UTF-8 fatal, tamaño, claves duplicadas anidadas/escapadas, sintaxis completa, números exactos y profundidad acotada. Objetos sin efectos de __proto__/constructor.
- [x] Validar campos exactos, versiones, UUID, fechas, variantes actor/acción, motivos y cinco formas de changes, incluidos arrays ya ordenados y límites por puntos de código.
- [x] Implementar inserción con tipos Prisma generados, mapeo enum y default receivedAt SQL, sin sobreescritura ni acceso al backend.
- [x] Definir separación observable entre commit correcto, resultado incierto e inválido; no emitir ack antes de terminar SQL.
- [x] Ejecutar pruebas de aceptación/rechazo, límites 65536/65537 bytes y 1000/1001 puntos, fechas imposibles y toda forma de acción/actor.
- [x] Revisar diff y registrar resultados nuevos antes de commit, incluyendo los documentos aprobados.

Resultado #263 (asistente, 2026-12-13): 7 suites/146 pruebas correctas, build y typecheck correctos. La primera ejecución detectó dos fixtures inválidas mal construidas y el uso de isWellFormed fuera de la biblioteca ES2023 declarada; corregidos con fixtures explícitas y comprobación de puntos Unicode, sin cambiar el target. Lint detectó un escape innecesario en una prueba, eliminado. No se conectaron servicios. La emisión real del ack y la conservación en fallidos se cablean en #265 y se verifican con broker en #266; este commit no activa consumidores.

## #264: duplicados, conflictos y eventos desordenados

Commit previsto: `feat: conciliar duplicados y conflictos de auditoría (#264)`.

**Interfaces:** persistencia → insertado / duplicado idéntico / conflicto de UUID / conflicto de versión; detectar huecos de incidencia → intervalos ausentes, sin rango posterior a la máxima observada.

**Criterios cubiertos:** 3 y 4; conciliación de 2.

- [x] Detectar violaciones únicas de ambas restricciones sin degradar fallos de conexión/lectura a inválidos.
- [x] Comparar el evento reconstruido completo, sin receivedAt; orden canónico de objetos, orden intacto de arrays y cero dependencia del orden original de propiedades.
- [x] Probar llegada simultánea del mismo evento, mismo UUID alterado y UUID alternativo de versión; ningún UPDATE ni nueva fecha de recepción.
- [x] Probar colisión simultánea de UUID y pareja incidencia/versión, lectura posterior fallida y commit incierto.
- [x] Guardar versiones 3, 1 y 2; calcular huecos iniciales/internos en intervalos y contemplar MAX_SAFE_INTEGER sin expansión masiva.
- [x] Registrar unitarias/build/tipos/lint y revisar diff antes de commit. Las carreras SQL reales corresponden a #266.

Resultado #264 (asistente, 2026-12-13): 8 suites/153 pruebas, build, typecheck y lint correctos. La conciliación solo captura P2002; cualquier fallo de lectura/commit se propaga. La detección usa lag sobre versiones persistidas sin expandir rangos. Carreras SQL reales y llegada 3/1/2 pendientes de #266. Commit anterior #263: e68ef8d.

## #265: consumo, reintentos, fallidos y reenvío controlado

Commit previsto: `feat: recuperar consumo y reenviar fallidos de forma controlada (#265)`.

**Interfaces:** procesar entrega → ack tras commit/duplicado o traslado confirmado; transportar bytes originales → confirmado/enrutado o incierto; CLI → inspección o un reenvío explícito.

**Criterios cubiertos:** 1, 2, 5, 6, 7 y 8.

- [x] Añadir amqplib/tipos con pnpm y registrar versiones reales, sin reutilizar node_modules del backend.
- [x] Activación opcional, configuración, inyección y arranque no bloqueante; ejemplos/Compose sin dependencias nuevas para negocio.
- [x] Declarar topología actual sin cambios incompatibles y colas retry/failed nuevas sin DLX/TTL/descarte.
- [x] Configurar dos consumidores con prefetch=1, procesamiento acotado, ack individual y canal de confirmaciones con envíos serializados.
- [x] Aplicar tres reintentos con espera 1/5/30 segundos, contador/no-antes persistidos y validación de cabeceras; cancelar temporizadores sin perder el mensaje.
- [x] Conservar cuerpo e identidad exactos al trasladar; publicar mandatory/persistent y confirmar sin return antes de ack. Fallo incierto deja original recuperable y pausa reconexión.
- [x] Clasificar inválidos, conflictos y transitorios; códigos seguros sin motivos ni mensajes crudos en logs.
- [x] CLI por failure-id, inspección por defecto, confirmar huella, máximo 100 examinados/uno reenviado, no seleccionados sin ack y techo de un ciclo manual por cadena.
- [x] Gestionar desconexión/cancelación de consumidores, canal viejo, apertura tardía, broker bloqueado y cierre máximo de 5 segundos con orden correcto de Prisma.
- [x] Probar return seguido de ack, nack, timeout, presión de búfer, cierre/commit tardío y reenvío incierto; comprobar que no se confirma otro mensaje.
- [x] Actualizar contrato y guías operativas con límites de entrega/reintentos/reenvío, ejecutar comprobaciones y registrar resultados antes de commit.

Resultado #265 (asistente, 2026-12-13): 11 suites/184 pruebas, build, typecheck, lint sin avisos y esquema Prisma correctos. Dependencias amqplib 0.10.9 y tipos 0.10.8 instaladas por Artina; los intentos del asistente fallaron por ENOTFOUND. Ack probado pendiente de commit, tras duplicado o traslado confirmado; fallos/espera/sesión obsoleta/CLI y presión de búfer cubiertos con dobles. Prisma se desconecta en beforeApplicationShutdown, después del drenaje onModuleDestroy. Verificación RabbitMQ/PostgreSQL real pendiente de #266. Commit anterior #264: eef9d8f.

## #266: verificación real de recuperación

Commit previsto: `test: verificar recuperación del consumidor de auditoría (#266)`.

**Interfaces:** `npm run verify:consumidor` desde audit-service/; proyecto/base aislados por ejecución con almacenamiento persistente conservado.

**Criterios cubiertos:** 1–9, según caso; no sustituir unitarias del parser por unas pocas fixtures reales.

- [ ] Crear Compose aislado PostgreSQL 16/RabbitMQ, nombres únicos, puertos dinámicos y credenciales de prueba; sin usar .env habituales ni eliminar volúmenes. Consultar puertos nuevamente tras reinicios.
- [ ] Aplicar migración y reaplicar sobre historial previo; verificar trigger UPDATE/DELETE/TRUNCATE y restricciones únicas intactos.
- [ ] Ejecutar dos consumidores reales con duplicados simultáneos, eventos con claves JSON reordenadas, conflictos de UUID y versión; comprobar exactamente una fila y receivedAt intacto.
- [ ] Publicar versiones 3/1/2, observar huecos y su desaparición. Contrastar cuerpos/identidades conocidos, sin asumir siguiente entrega única u orden global.
- [ ] Detener audit-service con pendiente y reiniciarlo; detener audit-db, agotar reintentos en un caso y recuperar antes del agotamiento en otro; después reenviar el agotado explícitamente.
- [ ] Interrumpir un proceso hijo después del commit real y antes del ack mediante punto de prueba externo/controlado; demostrar redelivery y conciliación. No añadir interruptores peligrosos de prueba al arranque productivo.
- [ ] Reiniciar RabbitMQ con pendientes en principal/retry/failed, verificar durabilidad y espera/contador tras reinicio.
- [ ] Probar binding de retry/failed ausente, canal cerrado, confirmación real ocultada al consumidor y caída tras traslado antes de ack; verificar que el original no se retira sin prueba de conservación. Distinguir puntos simulados de corte de conexión real.
- [ ] Probar CLI en inspección, huella inexistente, lote de 100, mensajes ajenos, reenvío confirmado y destino sin binding; simular fallo de confirmación/ack y validar duplicados conocidos.
- [ ] Verificar un segundo ciclo manual rechazado y ausencia de consumidor automático de failed. Conservar cuerpo original incluso para UTF-8/JSON inválido.
- [ ] Ejecutar comprobaciones finales y documentar evidencia nueva por criterio; si Docker está bloqueado, pedir el comando concreto a Artina y continuar el trabajo independiente sin cerrar como verificado.
- [ ] Revisar diff completo contra la base dev, confirmar alcance y preparar título/descripción detallada de PR y comandos de push para Artina; no ejecutarlos.

## Comprobaciones y resultados

Fecha de preparación: 2026-12-13. Esta tabla distingue explícitamente las ejecuciones nuevas; los resultados históricos del publicador no son baseline del consumidor.

| Comprobación | Procedencia y comando/evidencia | Resultado real |
| --- | --- | --- |
| Git inicial | Asistente: git status --short y branch -vv | Árbol limpio; HEAD inicial feature/publicador-outbox-auditoria en 470b979. |
| GitHub actual | Asistente: conector, issues #262–#266, PRs y ramas | Issues abiertas, PRs #292/#293/#295 integradas el 10/12; ramas remotas de dependencia no encontradas. |
| Fetch del asistente | git fetch origin | Falló: getaddrinfo() thread failed to start. |
| Fetch de Artina | Artina confirmó ejecución de git fetch origin | origin/dev actualizado a e13ded05; comprobado después por el asistente. |
| Ancestros y rama | Asistente: git merge-base --is-ancestor para los 13 commits; git switch -c feature/consumidor-auditoria origin/dev | Los 13 presentes en dev; rama creada desde e13ded05 y sin seguimiento de origin/dev. |
| Herramientas | Asistente: node --version, npm --version, Get-Command pnpm | Node 24.14.0, npm 11.9.0; pnpm no localizado en PATH. No se intentó instalar todavía. |
| Docker actual | Asistente: docker version --format '{{.Server.Version}}' | No disponible: no existe la tubería dockerDesktopLinuxEngine. No se arrancaron servicios ni se tocaron bases. |
| Fuentes técnicas | Asistente: documentación oficial enlazada en spec | Consultadas confirms, seguridad DLX y API amqplib. |
| Documentos | Asistente: resolución de enlaces relativos, ausencia de marcadores de plantilla y caracteres de sustitución; git diff --check y git diff --no-index --check contra /dev/null para ambos archivos nuevos | Correctos. Git avisa de conversión futura LF a CRLF; no hay errores de espacios. La primera búsqueda genérica de marcadores coincidió con el formato literal de docker version; corregida la comprobación para distinguirlo de marcadores de plantilla. |
| Baseline del servicio | audit-service/: npm test / npm run build / npm run lint / npm run typecheck | Pendiente de aprobación; no necesario para crear texto. |
| Unitarias finales | audit-service/: pnpm test | Pendiente de implementación. |
| Compilación y tipos | audit-service/: pnpm run build y pnpm run typecheck | Pendiente de implementación. |
| Lint | audit-service/: pnpm run lint | Pendiente de implementación. |
| Prisma | audit-service/: pnpm run prisma:validate | Pendiente de implementación. |
| Compose | config --quiet raíz con/sin perfil audit usando ejemplos y Compose de prueba | Pendiente de implementación. |
| Recorrido real | audit-service/: npm run verify:consumidor | Pendiente de implementación y Docker; no atribuir al asistente ejecuciones futuras de Artina. |

Con pnpm ausente, usar `npx --yes pnpm@10.34.8`; si no se puede resolver el registro, proporcionar a Artina el comando de instalación necesario y registrar su resultado. Los scripts npm existentes pueden ejecutar herramientas ya instaladas sin crear otro lockfile.

## Confirmación de implementación

- Estado final: pendiente; solo spec y plan preparados para revisión.
- Fecha de revisión: 2026-12-13.
- Resultado entregado en esta fase: diseño concreto de validación/persistencia, concurrencia, reintentos, conservación y reenvío; sin código ni commits de implementación.
- Visto bueno de Artina: recibido el 2026-12-13.
- Evidencia por criterios 1–9: pendiente de implementación y comprobación; no marcar cumplidos con la revisión de documentos.
- Decisiones a aprobar: receivedAt como fecha de primera recepción/almacenamiento; precisiones de representabilidad; reintentos 1/5/30 segundos; colas adicionales sin DLX; reenvío de una entrega por huella con lote máximo de 100 y un ciclo manual por cadena.
- Límites previstos: entrega al menos una vez; presupuestos por cadena, no máximo global ante fallos continuos; CLI sin exclusión global entre copias del mismo fallo; durabilidad de un broker local, sin alta disponibilidad ni carga medida; funciones de consulta/indicadores fuera de alcance.
- Commits: ninguno todavía. Push y PR: no realizados.
