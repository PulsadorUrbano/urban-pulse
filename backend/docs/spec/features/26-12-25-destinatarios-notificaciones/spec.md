# 2026-12-25 — Especificación: consulta interna de destinatarios de notificaciones

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA que creó la especificación: Claude Opus 5.6 (`claude-opus-5-6`).
- Rama: `feature/310-destinatarios-notificaciones`, creada desde `dev`.
- Última actualización: 2026-12-25.
- Estado: aprobada por la responsable; los resultados se registran en el plan.
- Plan: [Plan de implementación](plan.md).
- Referencias: [issue #310](https://github.com/PulsadorUrbano/urban-pulse/issues/310), dentro de [#302](https://github.com/PulsadorUrbano/urban-pulse/issues/302), y [contratos de los eventos](../../../../../docs/auditoria/contratos.md).

## Objetivo y decisiones vigentes

El microservicio de notificaciones recibe eventos que no incluyen el título de la incidencia ni los datos de contacto. El backend debe responder a quién se avisa y cómo se llama la incidencia.

- Alcance confirmado: una ruta HTTP interna de solo lectura, protegida con un token propio.
- Decisiones confirmadas:
  - Solo se devuelven cuentas activas, con su identificador y correo, nunca nombres.
  - En una asignación, el técnico solo se devuelve si sigue asignado. Así no se avisa a quien ya no lleva la incidencia.
  - Sin destinatarios se responde 200 con la lista vacía: no es un error.
- Suposiciones por validar: ninguna.
- Fuera de alcance: tokens push (#317), llamadas desde `notification-service` (#313), cola de RabbitMQ (#311), frontends, migraciones y cambios en Nginx.

## Contexto verificado

- El correo es obligatorio en `User`, y `isActive` indica si la cuenta está activa.
- `Incident` se relaciona con su ciudadano (`civic`) y con su técnico (`technician`).
- La autenticación entre servicios ya existe en las consultas de auditoría, con un secreto de 32 bytes en base64url. Se reutiliza su validación, no su secreto.
- No se añaden dependencias.

## Contrato HTTP

| Método y ruta | Entrada | Respuesta correcta | Acceso |
| --- | --- | --- | --- |
| `GET /internal/incidents/:id/recipients` | Parámetros de ruta y consulta | 200, `{ title, recipients }`, `Cache-Control: no-store` | `Authorization: Bearer <NOTIFICATIONS_INTERNAL_TOKEN>` |

| Valor de `notice` | Destinatarios |
| --- | --- |
| `created` | Personal municipal: `admin`, `administrative`, `department`, `team` y `technician` |
| `assigned` | El técnico indicado en `technicianId`, si sigue asignado |
| `resolved` | El ciudadano que creó la incidencia |

### Validación y normalización

| Campo | Tipo | Obligatorio | Validación |
| --- | --- | --- | --- |
| `id`, en la ruta | UUID | Sí | Formato UUID |
| `notice`, en la consulta | Texto | Sí | `created`, `assigned` o `resolved` |
| `technicianId`, en la consulta | UUID | Solo con `assigned` | Formato UUID, normalizado a minúsculas; se rechaza con otro `notice` |

- Se rechazan los parámetros desconocidos y los repetidos.
- Errores: 400 por datos inválidos, 401 sin el token correcto y 404 si la incidencia no existe.
- El token se comprueba antes de validar los datos y de consultar la base.

Ejemplo de respuesta:

```json
{
  "title": "Farola rota",
  "recipients": [
    { "userId": "33333333-3333-4333-8333-333333333333", "email": "persona@example.com" }
  ]
}
```

### Configuración

`NOTIFICATIONS_INTERNAL_TOKEN` es opcional. Vacía o ausente, la ruta rechaza todas las peticiones con 401. Si tiene un valor que no es un secreto de 32 bytes en base64url, o coincide con `JWT_SECRET` o `AUDIT_INTERNAL_TOKEN`, el backend no arranca.

## Modelos y objetos Prisma

Se reutilizan `Incident`, `User`, `Citizen` y `TeamMember` sin modificarlos. No hay escrituras ni migraciones.

## Diseño mínimo

Módulo `src/notificaciones/` con configuración, guard, pipe, servicio y controlador. La ruta se oculta en Swagger y se excluye de la telemetría automática, como las consultas de auditoría.

## Criterios de aceptación

1. `created` devuelve solo personal municipal activo, sin ciudadanos, analistas ni auditores.
2. `assigned` devuelve al técnico indicado si sigue asignado y activo; en otro caso, lista vacía.
3. `resolved` devuelve al ciudadano que creó la incidencia si su cuenta está activa.
4. La respuesta solo contiene título, identificadores y correos.
5. Sin token, con uno incorrecto o sin configurar, se responde 401.
6. Una configuración inválida impide el arranque sin mostrar el secreto.
7. Los parámetros inválidos, repetidos o desconocidos producen 400 y una incidencia inexistente, 404.
8. La ruta no aparece en Swagger ni en la telemetría automática.

## Documentación de endpoints

- [GET /internal/incidents/:id/recipients](../../endpoint/get-internal-incidents-id-recipients/README.md).

## Estrategia de verificación

Solo pruebas unitarias, con Prisma sustituido por dobles, conforme a `backend/AGENTS.md`. No acreditan las consultas contra PostgreSQL real: esa comprobación corresponde a la verificación del flujo completo (#315).
