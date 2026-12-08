# 2026-11-29 — Especificación: acceso libre durante el desarrollo

> Actualización 2026-12-08: el bypass descrito aquí queda limitado a consultas. Las escrituras de incidencias y fotos requieren identidad y permisos reales también con DEV_MODE, según la [especificación de outbox](../26-12-08-outbox-auditoria/spec.md). Se conserva debajo el alcance original como referencia histórica.

- Responsable humano: pendiente de asignación. Asistente: Codex; modelo GPT-6.1-sol.
- Rama: `feat/swagger-dev-mode`. Plan: [plan.md](plan.md).
- Estado: implementado localmente y verificado con unitarias; alcance confirmado en el chat.

## Objetivo y decisiones

Con `DEV_MODE=true` y `NODE_ENV=development`, ejecutar los endpoints sin JWT ni restricciones de rol, departamento, técnico o propiedad. El modo afecta a cualquier cliente HTTP del backend, incluido Swagger. No se intenta identificar peticiones de Swagger por cabeceras manipulables.

Reutilizar el administrador y el ciudadano del seed de desarrollo. Las peticiones usan el administrador como actor de auditoría y el ciudadano como propietario de nuevas incidencias. No se añade una identidad elegible desde la petición ni una variable DEV_USER_ID. Las fotos pueden subirse a cualquier incidencia existente. Los datos reales y los objetos S3 se modifican normalmente: este modo no simula escrituras.

## Configuración y contrato

- DEV_MODE ausente, vacío o `false`: comportamiento actual de JWT y autorización.
- DEV_MODE `true`: requiere NODE_ENV exactamente `development`; cualquier otro entorno impide arrancar.
- Otro valor de DEV_MODE: error de configuración al arrancar.
- En modo activo se ignora Authorization, incluso si contiene un token inválido, y se usa siempre el actor de desarrollo.
- Swagger conserva sus rutas, elimina los requisitos de seguridad de las operaciones solo en modo activo e indica el acceso libre y la identidad utilizada.
- Si falla la preparación de usuarios de desarrollo con el modo activo, el arranque falla. Las operaciones siguen necesitando PostgreSQL y, para fotos, la configuración S3.

## Límites

Se omiten autenticación y autorización. Se conservan validación de UUID y cuerpos, existencia de recursos, transiciones legales, asignaciones coherentes, motivos, límites de archivos, idempotencia, transacciones y auditoría. Login y registro mantienen sus contratos; /auth/me devuelve el administrador de desarrollo cuando el modo está activo.

Sin cambios de esquema, migraciones, frontend, dependencias ni despliegue. DEV_MODE=false debe conservar todos los controles y errores existentes. El modo es global para la instancia y requiere reinicio al cambiar el entorno.

## Criterios de aceptación

1. En modo activo, llamadas protegidas sin JWT o con JWT inválido llegan a los endpoints usando la identidad de desarrollo.
2. Se puede listar globalmente, consultar cualquier incidencia, subir fotos ajenas y realizar transiciones permitidas por el dominio sin restricciones de rol o pertenencia.
3. Con modo desactivado, las pruebas existentes de JWT, permisos y propiedad siguen pasando.
4. La configuración activa fuera de development y los valores ambiguos se rechazan; no basta la presencia de la variable para activarlo.
5. Swagger refleja el modo real. Los ejemplos .env y la guía explican activación, efectos sobre escrituras y restauración.
6. Build, lint y unitarias verifican el cambio; las pruebas no usan BD ni S3 reales.
