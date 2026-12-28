# DELETE /devices/push-token

- Estado: implementado en rama, pendiente de integración; pruebas unitarias, compilación y lint correctos.
- Última revisión: 2026-12-26.
- Método y ruta: `DELETE /devices/push-token`.
- Finalidad: dejar de enviar avisos push a un móvil al cerrar sesión.
- Acceso: Bearer JWT de un ciudadano con la cuenta activa. También se exige con `DEV_MODE`.

## Entrada

Cabeceras `Authorization: Bearer <accessToken>` y `Content-Type: application/json`.

```json
{ "token": "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]" }
```

| Campo | Tipo | Obligatorio | Validación |
| --- | --- | --- | --- |
| `token` | Texto | Sí | Token push de Expo, de hasta 255 caracteres |

No se admiten otros campos. El propietario se obtiene del JWT.

## Respuesta

`204 No Content`, sin cuerpo. Se devuelve también si el token no existe o es de otra persona; en ese caso no se borra nada.

## Errores

| Código | Condición |
| --- | --- |
| `400` | Cuerpo inválido, campo desconocido o token con otro formato |
| `401` | JWT ausente, inválido o caducado, o cuenta inactiva |
| `403` | El usuario no es un ciudadano |

## Almacenamiento

Borra el token de `push_devices` solo si pertenece al ciudadano autenticado. Debe llamarse antes de descartar el JWT.

## Referencias

- [Especificación](../../features/26-12-26-tokens-dispositivos/spec.md) y [plan](../../features/26-12-26-tokens-dispositivos/plan.md).
- [Controlador](../../../../src/dispositivos/controllers/dispositivos.controller.ts), [pipe](../../../../src/dispositivos/pipes/token-push.pipe.ts) y [servicio](../../../../src/dispositivos/services/dispositivos.service.ts).
