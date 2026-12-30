# 2026-12-14 - Especificación del servicio de incidencias sobre la base actual

- Desarrollador responsable: pendiente de asignación.
- Asistente de IA: Codex.
- Modelo de IA: GPT-6.2 Sol para la coordinación de la implementación.
- Rama: `feature/servicio-incidencias`.
- Última actualización: 2026-12-28.
- Plan: [Plan de implementación](plan.md).

## Objetivo y alcance

El backend ofrece un arranque independiente para incidencias desde el mismo artefacto compilado. Este proceso registra las rutas de incidencias, categorías y salud, y publica su documentación Swagger. El arranque habitual conserva su función de compatibilidad, incluidas autenticación, consultas de auditoría, registro de dispositivos push y consulta interna de destinatarios de notificaciones.

El servicio de incidencias conserva la base PostgreSQL/PostGIS actual, incluido el esquema Prisma, sus migraciones existentes y los datos. Cada microservicio futuro tendrá su propia base. Implementar esos servicios, hacer el corte de tráfico o cambiar la topología de despliegue queda fuera del alcance.

## Contratos

Cada ruta mantiene requisitos de entrada, campos y códigos de respuesta, cabeceras, permisos y paginación documentados en el catálogo.

| Método y ruta | Ficha del contrato |
| --- | --- |
| GET /categories | [Categorías](../../endpoint/get-categories/README.md) |
| GET /incidents/map | [Mapa](../../endpoint/get-incidents-map/README.md) |
| GET /incidents | [Listado](../../endpoint/get-incidents/README.md) |
| POST /incidents | [Alta](../../endpoint/post-incidents/README.md) |
| GET /incidents/assignment-options | [Opciones de asignación](../../endpoint/get-incidents-assignment-options/README.md) |
| GET /incidents/:id/context | Contexto urbano externo y resumen persistido. |
| GET /incidents/:id | [Detalle](../../endpoint/get-incidents-id/README.md) |
| GET /incidents/:id/assignments | [Historial de asignación](../../endpoint/get-incidents-id-assignments/README.md) |
| PATCH /incidents/:id/status | [Estado](../../endpoint/patch-incidents-id-status/README.md) |
| PATCH /incidents/:id/priority | [Prioridad](../../endpoint/patch-incidents-id-priority/README.md) |
| PATCH /incidents/:id/assignment | [Asignación](../../endpoint/patch-incidents-id-assignment/README.md) |
| POST /incidents/:id/images | [Fotos](../../endpoint/post-incidents-id-images/README.md) |

`GET /health` conserva la respuesta `200 {"status":"ok"}`. Su respuesta solo indica que el proceso atiende solicitudes.

## Datos y dependencias

- `DATABASE_URL` sigue apuntando a la base actual. El servicio utiliza las mismas filas, UUID, fechas, ubicaciones, categorías, asignaciones e historiales. Las transacciones, relaciones y restricciones existentes siguen aplicándose.
- El esquema mantiene las tablas de usuarios, ciudadanía, departamentos, equipos y membresías. Incidencias consulta allí la identidad vigente, la propiedad y el ámbito de asignación. Estas tablas y sus relaciones siguen siendo dependencias transitorias.
- La validación JWT utiliza la configuración existente y se registra por separado de los controladores de autenticación. La aplicación compatible conserva la emisión de tokens. Incidencias aplica las reglas vigentes sobre el token y la identidad en base de datos.
- Las fotos mantienen la configuración de almacenamiento y firma S3/CloudFront, las claves de objeto y las referencias e identificadores de tanda registrados en la base.

El servicio arranca sin proxy ni APIs de identidad nuevas. Esta fase separa qué rutas expone cada arranque. La separación futura de identidad y organización requerirá una decisión sobre cómo preservar las consultas de autorización y las referencias persistentes.

## Arranque y criterios de aceptación

1. Desde `backend/`, ejecutar `pnpm run build` para generar los dos puntos de entrada. `pnpm run start:incidencias` usa `dist/main-incidencias.js`. El arranque habitual conserva `dist/main.js`.
2. El proceso de incidencias publica las doce rutas del catálogo, salud y Swagger. Las rutas de autenticación, consultas de auditoría, dispositivos y destinatarios se registran solo en el arranque habitual. El módulo de incidencias conserva el contexto urbano y la outbox. Los contratos de la API habitual se conservan.
3. Incidencias utiliza el mismo esquema, conexión, datos y binarios. Esta fase no altera el historial de migraciones ni requiere copiar datos.
4. Los dos arranques son alternativas de despliegue sobre la base actual. Para evaluar ambos en paralelo, usar bases de prueba y puertos distintos. `DB_SYNC` puede modificar el esquema y `NODE_ENV=development` activa las semillas.
5. Registrar la compilación, lint y unitarias en el plan. El despliegue y las pruebas con bases o servicios reales quedan fuera de esta implementación.
