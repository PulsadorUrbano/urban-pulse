# DELETE /internal/push-tokens

- Estado: implementado en #327; lo utiliza `notification-service`.
- Revisión: 2026-12-28.
- Finalidad: eliminar un móvil cuando Expo indica que su token ya no es válido, por ejemplo porque se desinstaló la app.
- Acceso: solo entre servicios, con `Authorization: Bearer <NOTIFICATIONS_INTERNAL_TOKEN>`. No admite el JWT de usuario. Sin token configurado, siempre responde 401.

## Entrada

```json
{ "token": "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]" }
```

`token` es obligatorio: un token push de Expo de hasta 255 caracteres. No se admiten otros campos. Va en el cuerpo para que no quede en los registros de acceso.

## Respuesta

`204 No Content`, sin cuerpo. También si el token no existe, para poder repetir la petición.

Errores: 400 por cuerpo inválido y 401 sin el token interno correcto.

## Almacenamiento

Borra el token de `push_devices`, sea de quien sea. Si la app sigue instalada, volverá a registrar el móvil al abrirse.

La ruta comparte puerto con la API pública y Nginx también la expone bajo `/api/`: la protege el token. No aparece en Swagger ni en la telemetría automática.

## Referencias

- [Spec](../../features/26-12-28-tokens-push-notificaciones/spec.md) y [plan](../../features/26-12-28-tokens-push-notificaciones/plan.md).
- [Controlador](../../../../src/notificaciones/controllers/tokens-push.controller.ts), [pipe](../../../../src/dispositivos/pipes/token-push.pipe.ts) y [servicio](../../../../src/dispositivos/services/dispositivos.service.ts).
