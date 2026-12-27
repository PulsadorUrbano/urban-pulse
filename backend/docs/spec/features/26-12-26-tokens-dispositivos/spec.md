# 2026-12-26 — Especificación: tokens push de los dispositivos

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA que creó la especificación: Claude Opus 5.6 (`claude-opus-5-6`).
- Rama: `feature/321-tokens-dispositivos`, creada desde `dev`.
- Última actualización: 2026-12-26.
- Estado: aprobada por la responsable; los resultados se registran en el plan.
- Plan: [Plan de implementación](plan.md).
- Referencias: [issue #321](https://github.com/PulsadorUrbano/urban-pulse/issues/321), dentro de [#317](https://github.com/PulsadorUrbano/urban-pulse/issues/317).

## Objetivo y decisiones vigentes

Para enviar un aviso push hay que saber a qué móvil dirigirlo. El backend guarda el token push de Expo de cada móvil y el ciudadano al que pertenece.

- Decisiones confirmadas:
  - Solo la ciudadanía registra móviles, porque es la única que recibe push.
  - Una persona puede tener varios móviles; cada móvil pertenece a una sola persona a la vez.
  - Si otra persona inicia sesión en el mismo móvil, el token pasa a ella. Así no recibe avisos de la anterior.
  - El token viaja en el cuerpo, no en la URL, para que no acabe en los registros de acceso.
- Suposiciones por validar: ninguna.
- Fuera de alcance: incluir los tokens en la consulta de destinatarios (requiere #310), la app móvil, el envío y la limpieza de tokens caducados (#317).

## Contrato HTTP

| Método y ruta | Cuerpo | Respuesta correcta | Acceso |
| --- | --- | --- | --- |
| `PUT /devices/push-token` | `{ "token": "ExponentPushToken[...]" }` | 204, sin cuerpo | JWT de un ciudadano activo |
| `DELETE /devices/push-token` | `{ "token": "ExponentPushToken[...]" }` | 204, sin cuerpo | JWT de un ciudadano activo |

- `token` es obligatorio, de hasta 255 caracteres, con formato `ExponentPushToken[...]` o `ExpoPushToken[...]`. No se admiten otros campos.
- El propietario se obtiene del JWT; no se puede indicar otro usuario.
- `PUT` puede repetirse: actualiza la fecha de registro sin duplicar el móvil.
- `DELETE` responde 204 aunque el token no exista o sea de otra persona. En esos casos no borra nada ni revela de quién es.
- Errores: 400 por cuerpo inválido, 401 sin sesión válida o con la cuenta inactiva y 403 si no es un ciudadano.
- Ambas rutas exigen un JWT real también con `DEV_MODE`, porque la identidad de desarrollo es un administrador.

## Modelos y objetos Prisma

Modelo nuevo `DispositivoPush`, tabla `push_devices`:

| Campo | Columna | Tipo | Notas |
| --- | --- | --- | --- |
| `token` | `token` | `VARCHAR(255)` | Clave primaria |
| `ciudadanoId` | `citizen_id` | UUID | Referencia a `citizens`; se borra en cascada |
| `fechaRegistro` | `registered_at` | `TIMESTAMPTZ(3)` | Último registro del móvil |

La migración `20261226000000_dispositivos_push` solo añade esta tabla.

## Diseño mínimo

Módulo `src/dispositivos/` con pipe, servicio y controlador. Reutiliza `JwtAuthGuard` y `AccesoIncidenciasGuard`, que ya comprueba en la base que la cuenta está activa y es de un ciudadano.

## Criterios de aceptación

1. Un ciudadano registra uno o varios móviles y repetir el registro no crea duplicados.
2. El móvil pasa a quien inicia sesión después en él.
3. Se elimina el móvil propio, nunca el de otra persona.
4. Sin sesión, con la cuenta inactiva o con otro rol no se modifica nada.
5. Un cuerpo inválido produce 400 sin repetir el token en el mensaje.
6. Los tokens no se escriben en los logs ni en la telemetría.

## Documentación de endpoints

- [PUT /devices/push-token](../../endpoint/put-devices-push-token/README.md).
- [DELETE /devices/push-token](../../endpoint/delete-devices-push-token/README.md).

## Estrategia de verificación

Pruebas unitarias con Prisma sustituido por dobles, conforme a `backend/AGENTS.md`, y una comprobación puntual de la migración y las consultas en un PostgreSQL embebido temporal.
