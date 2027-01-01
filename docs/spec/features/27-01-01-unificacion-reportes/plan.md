# Plan de implementación — Unificación de reportes (#337)

- Fecha: 2027-01-01. Estado: propuesta pendiente de aprobación.
- Especificación: [spec.md](spec.md).
- Requisito #16 y [ADR 0008](../../../adr/0008-unificacion-incidencias.md).
- Rama integradora creada desde dev: feature/337-unificacion-reportes.
- Alcance de este plan: trabajo futuro, no incluye ejecución de migraciones ni código.

## 1. Organización y dependencias

| Fase | Issue | Entregable | Predecesoras |
| --- | --- | --- | --- |
| 0 | #337 | Aprobación de decisiones y baseline | Ninguna |
| 1 | #338 | Modelo, migración, contratos de identidad | 0 |
| 2 | #339 | Buscador de candidatos explicable | 1 (modelo acordado) |
| 3 | #340 | API y servicio transaccional | 1 |
| 4 | #341 | Auditoría compatible | 1, 3 (contrato acordado antes de publicar) |
| 5 | #342 | Notificaciones multi-autor | 1, 3, 4 y coordinación con #302 |
| 6 | #343 | Web municipal | 1, 2, 3 (contratos acordados) |
| 7 | #344 | Móvil ciudadanía | 1, 3, 5 (contratos acordados) |
| 8 | #345 | Verificación integral y runbook de rollout | 1–7 |

Fases 2 y 3 pueden avanzar en paralelo tras fijar modelo; web, móvil y servicios consumidores pueden trabajar con contratos/mocks acordados, pero no se integran definitivamente antes de pruebas reales. No activar productores de nuevos eventos ni mutaciones agrupadas hasta que consumidores, contratos y migración estén listos. Mantener el requisito #16 separado de la macro: cerrarlo solo si se verifica también similitud por proximidad, tiempo y semántica. Las issues #338–#345 son tareas vinculadas a la macro; los estados se actualizan con evidencia y revisión, no por el simple mero hecho de crear archivos.

Ramas según CONTRIBUTING.md: feature/337-unificacion-reportes-backend, feature/337-unificacion-reportes-frontend-web, feature/337-unificacion-reportes-frontend-mobile desde integradora. Coordinar ramas de auditoría/notificaciones con sus propietarios; no tocar infraestructura ni trabajo de otros equipos sin acuerdo. Commits atómicos en español, minúsculas y referencia a issue; PR hacia integradora para revisión de componente y una PR final a dev. Si el equipo usa fusiones locales de subramas, respetar su circuito; no escribir en main. No hay fechas/responsables comprometidos todavía.

## 2. Fase 0 — Aprobar diseño y medir baseline (#337)

- [ ] Revisar spec y ADR 0008 con backend, web, móvil, auditoría y notificaciones. Registrar explícitamente decisiones D1–D7 (incluidos estados permitidos, roles, identidad, advertencias, tratamiento de prioridades y resolución multi-autor).
- [ ] Verificar el dev real en el momento de empezar: esquemas y migraciones, triggers/constraints, seed, generación Prisma, DTO/controladores/guards, consultas de mapa/listado/resumen, imágenes, outbox, consumidores, endpoints de destinatarios y deep links. No asumir que una migración local no publicada existe.
- [ ] Identificar quién posee cada API en la arquitectura de microservicios, rutas legacy y flujos de sesión/roles.
- [ ] Inventariar todas las FKs/consumos de Incident y civicId; identificar impactos en seed masivo, datos externos, filtros, índices, auditoría, notificaciones y asignaciones.
- [ ] Registrar baseline de pruebas/compilación/lint, recuentos en copia representativa, rendimiento de mapa/listado, errores conocidos. Acordar presupuesto de latencia p95 y objetivo de precisión@k/cobertura en candidatos.
- [ ] Definir estrategia de activación, respaldo, mantenimiento/doble escritura, retención de snapshot de destinatarios y revisión de seguridad. Aprobar contratos de eventos y compatibilidad v1/v2 antes del código.
- Salida: spec aprobada o anotada con decisiones; responsables y criterios de aceptación concretos; ninguna escritura en producción.

## 3. Fase 1 — Modelo y migración (#338)

1. Escribir pruebas de invariantes y backfill primero (deben fallar antes de la implementación).
2. Revisar `backend/prisma/schema.prisma` y migraciones disponibles. Implementar expansión aditiva: Report, asociación actual única/obligatoria, historial append-only, ciclo de caso independiente, versión/precondición e idempotencia. Adaptar propiedad de fotos/localización sin duplicar blobs. Acordar semántica civicId histórico y nulabilidad antes de crear casos por separación.
3. Definir Plan SQL transaccional por lotes estables; crear una relación inicial por incidencia ya existente usando UUID legacy; preservar referencias, títulos, categoría/activo, fotos, historial, triggers y outbox. Hacer reanudable y detectar discrepancias (abort/diagnóstico, nunca sobrescribir).
4. Implementar alta conjunta de Report/Incident y compatibilidad de rutas antiguas para lectura/subida; si existe doble escritura para backfill, cubrir todas las escrituras relevantes y preferir una única fuente de verdad después de activación.
5. Validar restricciones con consultas de control: cero reportes huérfanos o con doble asociación, cero activos vacíos, cada legacy ID encuentra su original, mismos registros de fotos/historias, suma de reportes activos = total de Report. Comparar hashes/campos y probar reejecución.
6. Ensayar migración tanto sobre DB vacía como copia anonimizada de 50.000 casos (o volumen real acordado), capturar duración, locks y espacio, probar recuperación y escrituras concurrentes o ventana de mantenimiento.

Archivos orientativos: backend/prisma/schema.prisma, backend/prisma/migrations/, backend/src/incidents/, backend/test/; contrato en backend/docs/spec/endpoint/. Revisar seed masivo y generación Prisma según README.
Pruebas: unit/integration SQL sobre restricciones, migración legacy y fresh, compatibilidad de IDs, fotos al agrupar entre alta/subida, recuentos. Salida: revisión de migración, informe con recuentos y backup/recuperación verificado; feature flag aún deshabilitada.

## 4. Fase 2 — Detección de similares (#339)

- [ ] Crear conjunto representativo anotado, incluyendo falsos candidatos cercanos, mismo activo con otra avería, categoría desconocida, texto corto, caso terminal y caso fuera de ámbito.
- [ ] Implementar preselección SQL por activo + geografía/tiempo, aplicar ámbito antes de score, índice y límite razonado. Distancia exacta y texto normalizado; parametrización sin SQL inyectable. Evitar búsquedas externas o modelos no aprobados.
- [ ] Implementar puntuación con señales faltantes, umbrales configurables, orden estable y razones; endpoint paginado de solo lectura y DTO.
- [ ] Medir precisión@k, cobertura, p95, explain plans y regresión de listado; calibrar valores con equipo; documentar configuración. Sin merge automático.
- [ ] Probar que caída/fallo de recomendador no bloquea el alta.
- Salida AC06/AC11: casos de prueba deterministas, tabla de métricas, esperados acordados y evidencia de ámbito.

## 5. Fase 3 — API de agrupación (#340)

- [ ] Añadir DTO/validadores, guards y tests de permisos de fuente y destino, consultas en ambos sentidos, legacy adapters y OpenAPI.
- [ ] Implementar servicio de preview/merge con validación de ciclo, estado, asignación, prioridad, activo, motivo y versiones. Implementar split con creación de caso, motivo, estado y prioridad según política aprobada.
- [ ] Fijar estrategia de locks/serialización compartida con otras mutaciones. Guardar relación, historial, resultado idempotente y outbox (contrato F4) juntos; manejo de errores 409, rollback y reintento seguro.
- [ ] Prohibir mutaciones operativas sobre MERGED y acceso indirecto fuera de ámbito; mapa/lista/resumen operativos por ACTIVE, vista autor por Report. Consultar reportes con proyección autorizada y sin fotos ajenas.
- [ ] Pruebas de dos uniones simultáneas, merge vs asignación/estado/imagen, retry misma clave, clave distinto cuerpo, caída SQL, split de último reporte, casos terminales, prioridad fuente alta, archivo no borrado y enlaces legacy.
- Salida AC01–AC05: cobertura unit/integration; transacción observable sin efectos parciales; contrato documentado. Feature flag desactivada.

## 6. Fase 4 — Auditoría (#341)

- [ ] Especificar junto al responsable nuevas acciones/versión y cambios exactos, actores válidos, serialización, límites, correlación entre casos y regla de versions; actualizar docs/auditoria/contratos.md mediante revisión.
- [ ] Ampliar consumidor y consulta de auditoría, manteniendo compatibilidad v1; probar replay de eventos antiguos, versiones nuevas, tamaños límite, payload inválido, out-of-order y conflictos.
- [ ] Incorporar productor en la transacción de agrupación usando outbox existente, con UUID estable y versión por caso, sin datos personales ni dependencias sincrónicas. Validar historial por cada caso afectado, también absorbido.
- [ ] Lanzar pruebas operación → outbox → RabbitMQ → audit-db → consulta; simular broker/DB caídos, redelivery y recuperación. Activar consumidor compatible antes de productor.
- Salida AC08: pruebas de contrato y recuperación, evidencias de correlación/versión y no duplicación lógica.

## 7. Fase 5 — Notificaciones (#342, #302)

- [ ] Coordinar cambios con equipo de notificaciones. Definir snapshot de destinatarios por eventId y contrato interno autenticado de consulta de título/identificadores propios, sin acceso a DB externa. Determinar retención y elegibilidad.
- [ ] Calcular y guardar el snapshot en la misma transacción de resolución; recuperar datos en caso de entrega tardía sin recalcular la membresía. Un ciudadano con varios reportes recibe solo un aviso por evento y canal pertinente.
- [ ] Adaptar consumidor idempotente a múltiples destinatarios, mantener comportamiento para incidentes previos/creación y asignación, suprimir aviso de alta ordinario para split y no emitir avisos de agrupación por defecto.
- [ ] Probar resolución con A/B y dos aportaciones de A; modificación de membresía posterior, usuario sin permiso, destinatarios fuera de ámbito, reentrega; probar deep link con cliente antiguo/nuevo y fallo de proveedor.
- [ ] Métrica de retraso/error en cola y entrega (no incluir IDs personales). No prometer entrega exactamente una vez en proveedor externo.
- Salida AC09: evidencias de integración y notificaciones esperadas, sin exposición.

## 8. Fase 6 — Web municipal (#343)

- [ ] Revisar componentes y hooks reales de mapa/lista/detalle/estadísticas y roles; adaptar API client a caseId/reportId.
- [ ] Implementar vista de reportes asociados y sugerencias, señales explicables, vista previa estado/prioridad/asignación y motivos obligatorios; confirmar merge/split, impedir doble submit, ofrecer recarga en conflictos.
- [ ] Adaptar listados, clusters, pending/priority y métricas para casos ACTIVE autorizados; no agrupar por reporte ni contar absorbidos. Histórico accesible según permiso, enlaces válidos.
- [ ] Pruebas de render y API mock para permisos/errores, confirmar/abortar, ausencia de candidatos y conflicto; integración con datos reales. Validar teclado, lectores de pantalla y tamaños.
- Salida AC01/AC10: lint, typecheck/build y pruebas Vitest según README; cola de casos sin duplicados y conteos verificados.

## 9. Fase 7 — Móvil ciudadanía (#344)

- [ ] Revisar contratos y rutas de Mis incidencias, detalle, alta/fotos, mapa y notificaciones.
- [ ] Conservar reportId estable y mostrar resumen de incidencia actual, múltiples aportaciones propias relacionadas, fotos propias y estado común. En alta conservar retry de imágenes y soporte de agrupación entre POST.
- [ ] Actualizar mapa público a casos visibles y deep links de notificación/históricos a destino autorizado. Gestionar caso absorbido, sin acceso a otros reportes ni datos de terceros.
- [ ] Probar con dos sesiones, agrupación posterior a alta, separación, enlace desde notificación y perfil no autorizado; pruebas de pantalla con errores/estado vacío/carga y regresión de clientes antiguos.
- Salida AC02/AC09/AC10: check de tipos/lint/pruebas Jest y validación real en Expo conforme a README.

## 10. Fase 8 — E2E y verificación (#345)

| Caso de prueba | Cubre |
| --- | --- |
| A y B reportan mismo problema, municipio une, ambos siguen caso, fotos y estado; lista/mapa cuentan 1 | AC01, AC02, AC10 |
| Separar B; A conserva caso y B nuevo UUID operativo, originales e historia conservados | AC03 |
| Intentos por roles indebidos, fuentes terminales/asignadas, destino menor prioridad, ámbito distinto | AC04 |
| Carreras merge/split/estado/imagen y retries; 409 o resultado idempotente | AC05 |
| Dataset etiquetado, texto/tiempo/activos/geografía, ámbitos y fallo del detector | AC06, AC11 |
| Migración fresh y legacy, recuentos/IDs/hashes/fotos/historias, reanudar y recuperar | AC07 |
| Outbox y RabbitMQ caídos, replay v1/v2 y audit-db | AC08 |
| Resolución y snapshot de A/B, duplicados por mismo autor, deep links, replay | AC09 |
| Mapa/lista, cluster, métricas y contratos legacy en ambos clientes, rendimiento | AC10, AC11 |

- [ ] Ejecutar pruebas unitarias, compilación y lint de cada componente siguiendo README; E2E del conjunto en entorno aislado con autorización explícita, DB de pruebas y roles reales sin DEV_MODE.
- [ ] Usar datos ficticios/anonimizados, S3 de prueba o emulación permitida y colas dedicadas. No usar secretos ni datos reales en fixtures, logs o commits.
- [ ] Registrar comandos exactos, ambiente, baseline, versión Git, resultados, evidencias y defectos; fallos bloquean cierre si afectan AC.
- [ ] Validar mediciones acordadas, sin ocultar fallos o pruebas no ejecutadas; probar restauro y reconciliación.
- [ ] Revisar spec/ADR/contratos con el equipo y abrir PR a dev con referencias. No cerrar macro por documentación ni desplegar sin aprobación.

## 11. Orden de rollout y recuperación

1. Backup verificado, inventario/recuentos y pausa o estrategia de doble escritura.
2. Expandir esquema y ejecutar backfill reanudable en prueba; validar sin activar agrupación.
3. Desplegar consumidores compatibles auditoría/notificaciones antes de productor nuevo; adaptar backend compatible con clientes previos.
4. Activar consultas y clientes actualizados; comprobar roles, fotos, métricas e IDs.
5. Activar feature flag de mutaciones solo cuando todos los gates estén verdes y equipo apruebe.
6. Monitorizar errores 409/5xx, duración de transacciones y locks, relaciones inconsistentes, latencia candidatos, outbox/DLQ, avisos por evento y discrepancias casos/reportes. Evitar etiquetas de datos personales.
7. Si falla, desactivar mutaciones; antes de primera unión puede revertirse aplicación compatible manteniendo expansión. Después de uniones no ejecutar down destructivo ni desplegar código que ignore membresías; corregir hacia delante o recuperar con conciliación explícita de cambios posteriores. Rehabilitar solo tras verificar invariantes y consumidores.
8. Retirada de adaptadores/columnas antiguas en una tarea futura independiente, con compatibilidad y aceptación.

## 12. Definición de terminado

- Todos los AC de spec tienen evidencia y revisión; no se declara hecho si solo se crearon documentos.
- ADR 0008 actualizado con decisión aceptada, contratos y runbook documentados; esquema y migraciones reproducibles y seguras.
- Cada tarea #338–#345 tiene PR/commit verificable, pruebas y revisión; #16 verificado separadamente.
- Sin pérdida de aportaciones, datos ajenos ni duplicados lógicos; mapa/lista/estadísticas cuentan entidad correcta; auditoría y notificaciones conservan compatibilidad.
- Integración en dev, E2E habilitado solo tras autorización, despliegue posteriormente aprobado. No han sido acordados sprint, propietario final ni ventana de producción.
