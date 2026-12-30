# GET /incidents/:id/context

- Estado: implementado e integrado en `dev`.
- Última revisión: 2026-12-27.

## Finalidad

Devuelve el contexto urbano de una incidencia concreta: el resumen persistido en `UrbanContext` (si existe) y la consulta en vivo al microservicio independiente `context-service` para las coordenadas y la fecha de creación de la incidencia.

## Autenticación y permisos

- Requiere `Authorization: Bearer <jwt>` válido (`JwtAuthGuard` + `AccesoIncidenciasGuard`).
- Roles permitidos: `civic` (solo incidencias propias; ajena devuelve `404`), `admin`, `administrative`, `department`, `team`, `technician`.

## Parámetros

- Ruta `:id`: UUID válido de la incidencia (`400` si es inválido).
- Consulta `radius` (opcional): entero en metros entre `10` y `2000` (`400` si está fuera de rango o no es entero).

## Respuestas

- `200 OK`: `{ incidentId, urbanContext, externalContext, available }`.
  - Si `CONTEXT_SERVICE_ENABLED=false` o `context-service` no responde dentro de `CONTEXT_SERVICE_TIMEOUT_MS` (1500 ms por defecto), responde igualmente `200 OK` con `externalContext: null` y `available: false`, conservando `urbanContext` si se persistió al crear la incidencia.
- `400 Bad Request`: UUID o `radius` inválido.
- `401 Unauthorized` / `403 Forbidden` / `404 Not Found` / `503 Service Unavailable`.

## Referencias

- [Controlador](../../../../src/incidents/incidents.controller.ts)
- [Servicio de contexto urbano](../../../../src/incidents/services/contexto-urbano.service.ts)
- [Contratos de context-service](../../../../../context-service/docs/contratos-api.md)
- [ADR 0010](../../../../../docs/adr/0010-microservicio-datos-externos.md)
