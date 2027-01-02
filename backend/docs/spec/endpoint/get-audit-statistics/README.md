# GET /audit/statistics

- Estado: implementado en #271; verificación HTTP aislada completada por Artina en #272.
- Revisión: 2026-12-13.
- Finalidad: indicadores calculados sobre todos los eventos persistidos que cumplen filtros.
- Acceso: JWT real, usuario activo y rol actual admin/auditor incluso con DEV_MODE.

## Entrada y validaciones

Mismos filtros comunes que [listado](../get-audit-events/README.md). from/to deben aportarse juntos o ninguno; máximo 366 días naturales inclusivos. Sin fechas: últimos 30 días UTC incluyendo hoy. granularity=day|week|month (day por defecto). Rechazar limit, cursor, repeticiones, anidaciones, vacíos, fechas imposibles, actor incompatible y desconocidos.

## Respuesta y errores

200: total entero no negativo, byAction con las cinco acciones `{action,count}`, series `{start,end,count}`, from, to, granularity, coverageStartedAt=null y consistency=eventual. Intervalos UTC [start,end), semanas desde lunes y meses desde día 1. Incluir ceros y recortar a límites efectivos. Una única sentencia SQL agrupada da una vista consistente: suma de ambas distribuciones = total. Sin datos devuelve ceros; sin servicio/base devuelve 503. Consultas independientes pueden observar entregas distintas.

Cache-Control: no-store. Errores 400/401/403/503 con cuerpo común `{statusCode,code,message,correlationId}` y códigos AUDIT_INVALID_QUERY/AUDIT_UNAUTHENTICATED/AUDIT_FORBIDDEN/AUDIT_UNAVAILABLE. Sin datos internos ni SQL.

## Persistencia y referencias

Lectura de audit_events en audit-db; sin tabla de contadores ni escrituras. No resuelve entidades del backend. Los duplicados conciliados por consumidor cuentan una vez. Los filtros se aplican antes de agrupar, sin relación con una página de eventos.

- [Spec](../../../../../docs/spec/features/26-12-13-consultas-auditoria/spec.md) y [plan](../../../../../docs/spec/features/26-12-13-consultas-auditoria/plan.md).
- Código: backend/src/consultas-auditoria/controllers/consultas-auditoria.controller.ts, audit-service/src/queries/queries.service.ts y audit-service/src/queries/statistics.ts.
