# GET /internal/incidents/:id/recipients

- Estado: implementado en #310 y ampliado con `pushTokens` en #327; lo utiliza `notification-service`.
- Revisión: 2026-12-31.
- Finalidad: indicar a `notification-service` el título de una incidencia y a quién avisar.
- Acceso: solo entre servicios, con `Authorization: Bearer <NOTIFICATIONS_INTERNAL_TOKEN>`. No admite el JWT de usuario. Sin token configurado, siempre responde 401.

## Entrada

| Campo | Regla |
| --- | --- |
| `id` (ruta) | UUID de la incidencia |
| `notice` (consulta) | Obligatorio: `created`, `assigned` o `resolved` |
| `technicianId` (consulta) | UUID; obligatorio con `assigned` y rechazado en los demás casos |

Se rechazan los parámetros desconocidos y los repetidos.

## Respuesta

200 con `Cache-Control: no-store`:

```json
{
  "title": "Farola rota",
  "recipients": [
    {
      "userId": "33333333-3333-4333-8333-333333333333",
      "email": "persona@example.com",
      "pushTokens": ["ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]"]
    }
  ]
}
```

| `notice` | Destinatarios, solo cuentas activas |
| --- | --- |
| `created` | Personal municipal: `admin`, `administrative`, `department`, `team` y `technician` |
| `assigned` | El técnico indicado, si sigue asignado |
| `resolved` | El ciudadano que creó la incidencia, si sigue en `resolved` o `closed` |

Si no hay a quien avisar, `recipients` es una lista vacía. No se devuelven nombres.

`pushTokens` contiene los móviles del ciudadano y solo se rellena con `resolved`. En los demás avisos, o si no tiene ninguno registrado, es una lista vacía.

Errores: 400 por datos inválidos, 401 sin el token correcto y 404 si la incidencia no existe.

## Limitaciones

- Solo lectura sobre PostgreSQL.
- La lista del personal no está paginada.
- La ruta comparte puerto con la API pública y Nginx también la expone bajo `/api/`: la protege el token. No aparece en Swagger ni en la telemetría automática.

## Referencias

- [Spec](../../features/26-12-25-destinatarios-notificaciones/spec.md) y [plan](../../features/26-12-25-destinatarios-notificaciones/plan.md).
- [Spec de los tokens push](../../features/26-12-28-tokens-push-notificaciones/spec.md).
- [Controlador](../../../../src/notificaciones/controllers/destinatarios.controller.ts), [pipe](../../../../src/notificaciones/pipes/destinatarios.pipe.ts) y [servicio](../../../../src/notificaciones/services/destinatarios.service.ts).

## Agrupación (#340)

Con `assigned`, una incidencia hija devuelve `recipients` vacío: el técnico ya recibe el aviso de la principal. El resto de avisos no cambia. [Especificación](../../../../../docs/spec/features/27-01-01-unificacion-reportes/spec.md).
