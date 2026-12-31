# GET /internal/metrics

- Estado: implementado en #280; verificaciones ejecutadas y pendientes en el plan.
- Revisión: 2026-12-31.
- Finalidad: exportación privada Prometheus 0.0.4 para operación.
- Acceso: exactamente una cabecera Authorization Bearer con AUDIT_METRICS_TOKEN independiente. JWT de usuario no concede acceso.

## Configuración, entrada y respuesta

AUDIT_METRICS_ENABLED=false por defecto: ruta no registrada ni conexiones de muestreo, sin exigir secreto. Al activar, AUDIT_METRICS_TOKEN debe representar 32 bytes aleatorios en base64url canónico, distinto de JWT_SECRET, AUDIT_INTERNAL_TOKEN, AUDIT_CURSOR_SECRET y NOTIFICATIONS_INTERNAL_TOKEN presentes. No admite cuerpo de entrada ni necesita filtros. No devolver secretos, eventos, motivos, filtros o UUID como etiquetas.

200: texto Prometheus con Content-Type del registro y Cache-Control: no-store. 401 sin cuerpo ante credencial ausente/incorrecta o cabecera repetida; 503 sin detalles si falla la serialización. Desactivado: 404 general. No usa el cuerpo de error de las consultas públicas ni amplía sus permisos.

El scrape solo lee el registro privado en memoria. El backend muestrea por separado el número y edad de pendientes de audit_outbox, con pool propio y timeouts. Un fallo SQL retira los gauges de datos, informa collection_success=0 y conserva fecha de última muestra correcta; no transforma una caída en cero. Los contadores son por proceso; los gauges compartidos no se suman entre réplicas.

## Referencias

- [Especificación](../../../../../docs/spec/features/26-12-19-validacion-operacion-auditoria/spec.md) y [plan](../../../../../docs/spec/features/26-12-19-validacion-operacion-auditoria/plan.md).
- [Catálogo y operación de métricas](../../../../../docs/auditoria/observabilidad.md).
- Código: backend/src/observabilidad/metricas.controller.ts, observabilidad.module.ts y outbox-metricas.service.ts.
- Audit-service expone su propio registro en la misma ruta, con la misma activación/credencial operativa en Compose; no son las consultas HTTP de usuarios.
