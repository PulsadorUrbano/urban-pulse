# PUT /devices/push-token

- Estado: implementado en rama, pendiente de integración; pruebas unitarias, compilación y lint correctos.
- Última revisión: 2026-12-26.
- Método y ruta: `PUT /devices/push-token`.
- Finalidad: registrar el móvil del ciudadano para recibir avisos push.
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

`204 No Content`, sin cuerpo. Puede repetirse sin crear duplicados.

## Errores

| Código | Condición |
| --- | --- |
| `400` | Cuerpo inválido, campo desconocido o token con otro formato |
| `401` | JWT ausente, inválido o caducado, o cuenta inactiva |
| `403` | El usuario no es un ciudadano |

## Almacenamiento

Guarda el token en `push_devices`. Si ya existía, actualiza su fecha y lo asigna al ciudadano autenticado, aunque antes fuera de otra persona.

## Referencias

- [Especificación](../../features/26-12-26-tokens-dispositivos/spec.md) y [plan](../../features/26-12-26-tokens-dispositivos/plan.md).
- [Controlador](../../../../src/dispositivos/controllers/dispositivos.controller.ts), [pipe](../../../../src/dispositivos/pipes/token-push.pipe.ts) y [servicio](../../../../src/dispositivos/services/dispositivos.service.ts).
