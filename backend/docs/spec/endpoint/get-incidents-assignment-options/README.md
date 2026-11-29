# GET /incidents/assignment-options

JWT obligatorio. admin y administrative consultan el catálogo global activo; department solo su departamento, sus equipos y sus técnicos. Excluye usuarios y membresías inactivos.
200 devuelve departments, teams y technicians. 401 identidad inválida; 403 rol no permitido; 503 persistencia.
Última revisión: 2026-11-17.

> Excepción local: con `DEV_MODE=true` y `NODE_ENV=development` se omiten JWT, rol y propiedad, usando las identidades de desarrollo. Las validaciones y las escrituras reales se mantienen. Véase [especificación de DEV_MODE](../../features/26-11-29-swagger-dev-mode/spec.md).
