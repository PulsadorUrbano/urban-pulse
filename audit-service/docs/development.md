# Desarrollo del servicio de auditoría

## Desarrollo local

Requiere Node.js 22 o superior y pnpm 10.34.8. Ejecutar desde `audit-service/`:

```bash
pnpm install --frozen-lockfile
cp .env.example .env
pnpm run migrate:deploy
pnpm run start:dev
```

En PowerShell, usar `Copy-Item .env.example .env` para crear la configuración local. No sobrescribir un `.env` existente. El archivo se carga desde el directorio de trabajo y las variables ya definidas en el proceso tienen prioridad.

Si `pnpm` no está instalado globalmente, sustituirlo por `npx --yes pnpm@10.34.8`; por ejemplo, `npx --yes pnpm@10.34.8 install --frozen-lockfile` y `npx --yes pnpm@10.34.8 run start:dev`. No mezclar instalaciones con npm ni crear un segundo lockfile.

| Variable | Predeterminado | Validación |
| --- | --- | --- |
| `PORT` | `3001` | Dígitos decimales, entero entre 1 y 65535; vacío no válido |
| `NODE_ENV` | `development` | `development`, `test` o `production`; vacío no válido |
| `AUDIT_DATABASE_URL` | Sin predeterminado | URL PostgreSQL obligatoria con host, usuario, contraseña y base; independiente del backend |

Completa `AUDIT_DATABASE_URL` con una base PostgreSQL propia, accesible y vacía antes de ejecutar la migración. El ejemplo usa el puerto local 5433; la infraestructura Compose está disponible en el perfil `audit`. Codifica los caracteres reservados de las credenciales en la URL (por ejemplo, `@` como `%40`). No reutilices `DATABASE_URL` ni las credenciales del backend.

La configuración se valida antes de crear la aplicación. Los errores propios indican la variable y la regla sin imprimir el valor recibido. La conexión es diferida: una caída de PostgreSQL no impide que el proceso arranque y responda a `/health`, pero deja `/health/ready` en `503`. El consumidor exige configuración RabbitMQ si se activa; el muestreo opcional de colas también usa su propia conexión AMQP.

El proceso escucha en `0.0.0.0` para admitir su posterior ejecución en contenedor. No habilita CORS ni sirve una interfaz web. Para terminar el desarrollo local, usar `Ctrl+C`.

## Persistencia y migraciones

El modelo `EventoAuditoria` se guarda en `audit_events`: UUID de evento e incidencia, actor discriminado, acción, versiones, fechas UTC con milisegundos, correlación, motivo opcional y cambios JSONB. Las acciones Prisma se traducen a los valores del contrato mediante `@map`. `incidentVersion` es `BigInt` en Prisma; las consultas lo convierten al entero JSON seguro definido en la versión 1. No se devuelve directamente un `BigInt` mediante JSON.

La migración impone identidad única de evento y de pareja incidencia/versión, índices de tiempo/incidencia/actor/acción y restricciones básicas de versión, actor y motivo. Un trigger rechaza UPDATE, DELETE y TRUNCATE del historial. Esta protección se combina con la validación completa del consumidor; no sustituye los permisos de administración. No hay relaciones con tablas de la base principal.

`pnpm run migrate:deploy` aplica las migraciones versionadas de `prisma/migrations/`; repetirlo no reaplica una migración completada. No se ejecutan `db push`, semillas ni migraciones al arrancar la API. `pnpm run build` genera y compila el cliente Prisma sin necesitar conexión a PostgreSQL; la URL sigue siendo obligatoria para iniciar el servicio o aplicar migraciones.

## Verificación local

### Verificación aislada del consumidor

Desde audit-service/, `npm run verify:consumer` compila y ejecuta el recorrido real de PostgreSQL/RabbitMQ. Requiere Docker Desktop y utiliza un proyecto/base nuevos con puertos dinámicos y volúmenes conservados. No usa la base principal ni las bases habituales de auditoría. Incluye caídas/reinicios y una espera real de 30 segundos, por lo que tarda varios minutos.

El script comprueba duplicados concurrentes, conflictos, huecos, dos procesos consumidores, SIGKILL después de un commit SQL real y antes del ack, caída de audit-db, espera persistida y agotamiento, traslados sin destino, corte del socket, reenvío incierto, límite de 100 entregas y persistencia de las tres colas tras reiniciar RabbitMQ. Los fallos de confirmación ocultada y de ack interrumpido son puntos controlados del verificador, no particiones de red. Los procesos y puntos de prueba están en scripts/, fuera de src/ y de la imagen productiva. Toda entrega inspeccionada se contrasta con un cuerpo e identidad conocidos; no se exige entrega exactamente una vez.

`pnpm run verify:infra` comprueba la infraestructura Compose en un proyecto aislado con los puertos 43190, 54330, 56730 y 15673. Requiere Docker accesible y conserva sus volúmenes. Los otros recorridos se describen en las [pruebas integradas](../../docs/auditoria/pruebas-integradas.md).
