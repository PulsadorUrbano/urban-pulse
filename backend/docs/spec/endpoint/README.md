# Catálogo de endpoints del backend

Este directorio permite descubrir los contratos de la API mediante el listado de sus carpetas. Es documentación; no contiene controladores ni crea rutas HTTP.

## Consultar el catálogo

Desde la raíz del repositorio:

~~~sh
ls backend/docs/spec/endpoint
~~~

Desde backend/:

~~~sh
ls docs/spec/endpoint
~~~

En PowerShell también puede usarse Get-ChildItem con esas mismas rutas. Después de listar las carpetas, leer el README.md de la carpeta del endpoint buscado.

## Organización

Una carpeta por método y ruta, con nombre en minúsculas y kebab-case: método seguido de la ruta sin la barra inicial; sustituir las demás barras por guiones y los parámetros por nombres legibles. Por ejemplo, POST /incidents se documenta en post-incidents/ y GET /incidents/:id en get-incidents-id/. Son ejemplos de nombres, no una declaración de endpoints comprobados en este catálogo.

~~~text
endpoint/
  README.md
  <metodo>-<ruta-normalizada>/
    README.md
~~~

Cada README.md debe indicar:

- Estado del contrato y fecha de última revisión; distinguir propuesta e implementación.
- Método, ruta y finalidad.
- Autenticación y permisos realmente aplicados, o su ausencia.
- Parámetros de ruta/consulta, formato del cuerpo, tipos y validaciones.
- Ejemplos válidos de entrada y respuesta, códigos, cabeceras y errores.
- Almacenamiento y limitaciones que afecten al consumidor.
- Enlaces relativos a la especificación, plan, controlador, DTO/pipe y servicio existentes.

Al añadir, modificar o retirar un endpoint, actualizar su carpeta en el mismo cambio. Verificar también la compatibilidad con los consumidores sin conectarlos salvo petición explícita. No hacer solicitudes HTTP en vivo únicamente para consultar esta documentación.

## Endpoints documentados

- [Listado operativo por ámbito](get-incidents-worklist/README.md): GET /incidents/worklist, paginado y ordenado por trabajo pendiente y prioridad.

- [Sugerir incidencias duplicadas](get-incidents-duplicate-candidates/README.md): GET /incidents/duplicate-candidates, solo administración.
- [Unir una incidencia a una principal](post-incidents-id-merge/README.md): POST /incidents/:id/merge, solo administración.
- [Separar una hija](post-incidents-id-children-childid-split/README.md): POST /incidents/:id/children/:childId/split, solo administración.
- [Consultar las hijas de una principal](get-incidents-id-children/README.md): GET /incidents/:id/children, personal municipal según su ámbito.

- [Consultar el mapa municipal](get-incidents-map/README.md): GET /incidents/map, ventana y filtros con JWT, agrupación en servidor y visibilidad por ámbito municipal. Implementación en rama, pendiente de integración y despliegue.

- [Consultar opciones de asignación](get-incidents-assignment-options/README.md): GET /incidents/assignment-options, operadores autenticados.
- [Asignar departamento, equipo y técnico](patch-incidents-id-assignment/README.md): PATCH /incidents/:id/assignment, operadores autenticados.
- [Asignar prioridad manual con motivo](patch-incidents-id-priority/README.md): PATCH /incidents/:id/priority, solo incidencias validadas y operadores autenticados.

- [Cambiar el estado de una incidencia con motivo](patch-incidents-id-status/README.md): PATCH /incidents/:id/status, con JWT y permisos por transición.

- [Consultar incidencias con cursor](get-incidents/README.md): GET /incidents, JWT, cursor keyset con límite máximo 100 y filtro ciudadano según el rol.

- [Registrar incidencias](post-incidents/README.md): POST /incidents.
- [Consultar una incidencia](get-incidents-id/README.md): GET /incidents/:id.
- [Consultar el contexto urbano de una incidencia](get-incidents-id-context/README.md): GET /incidents/:id/context, resumen persistido y contexto en vivo desde `context-service`.
- [Adjuntar fotos de una incidencia](post-incidents-id-images/README.md): POST /incidents/:id/images, para su propietario autenticado.
- [Consultar el historial de asignaciones](get-incidents-id-assignments/README.md): GET /incidents/:id/assignments, con acceso por ámbito.
- [Consultar categorías](get-categories/README.md): GET /categories.

Contratos revisados estáticamente; consultar cada ficha para los límites y la fecha de revisión.

Las operaciones de incidencias requieren JWT y usan PostgreSQL mediante Prisma. Las fotos se adjuntan después del alta. El detalle devuelve URLs de lectura temporales.

## Autenticación incorporada desde token-backend


- [Registrar ciudadano](post-auth-register/README.md): POST /auth/register.
- [Iniciar sesión](post-auth-login/README.md): POST /auth/login.
- [Validar sesión](get-auth-me/README.md): GET /auth/me.
- [Emisión anterior retirada](post-auth-token/README.md): POST /auth/token, sin ruta activa.

## Auditoría

- [GET /audit/events](get-audit-events/README.md): historial resumido con cursor autenticado.
- [GET /audit/events/:eventId](get-audit-events-eventid/README.md): evento original y receivedAt.
- [GET /audit/statistics](get-audit-statistics/README.md): total, distribución por acción y serie UTC consistente.

## Dispositivos

- [Registrar un móvil](put-devices-push-token/README.md): PUT /devices/push-token, solo ciudadanía.
- [Eliminar un móvil](delete-devices-push-token/README.md): DELETE /devices/push-token, solo ciudadanía.

## Notificaciones

- [GET /internal/incidents/:id/recipients](get-internal-incidents-id-recipients/README.md): título y destinatarios de un aviso, solo entre servicios con token propio.
- [DELETE /internal/push-tokens](delete-internal-push-tokens/README.md): elimina un token push que ya no es válido, solo entre servicios con token propio.
