# 2026-12-27 — Especificación: avisos push en la app

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA que creó la especificación: Claude Opus 5.6 (`claude-opus-5-6`).
- Rama: `feature/326-push-app-movil`, creada desde `dev`.
- Última actualización: 2026-12-30.
- Estado: código implementado; aviso y cierre de sesión probados en un móvil Android.
- Plan: [Plan de implementación](./plan.md).
- Referencias: [issue #326](https://github.com/PulsadorUrbano/urban-pulse/issues/326), dentro de [#317](https://github.com/PulsadorUrbano/urban-pulse/issues/317), y [canales de envío](../../../../../docs/notificaciones/canales.md).

## Objetivo y decisiones vigentes

El ciudadano podrá recibir en su Android un aviso cuando se resuelva su incidencia. Esta parte prepara la app: registra el móvil en el backend y abre la incidencia al tocar el aviso.

- Decisiones confirmadas:
  - El móvil se registra al iniciar sesión y también al abrir la app con la sesión guardada.
  - El permiso se pide una sola vez. Si se rechaza, se puede activar en los ajustes de Android y la app registrará el móvil la próxima vez que se abra.
  - Al cerrar sesión se elimina el registro, sin hacer esperar al ciudadano.
  - `expo-notifications` aprobada por la responsable. Es el paquete oficial de Expo, sin scripts de instalación.
- Suposiciones por validar: ninguna.
- Fuera de alcance: enviar los avisos e incluir los tokens en la consulta de destinatarios (#317), iOS y web.

## Dónde funciona

| Entorno | Push |
| --- | --- |
| Android con una compilación propia | Sí |
| Android con Expo Go | No: Expo lo retiró en el SDK 53 |
| iOS y web | No: fuera de alcance |
| Sesión del servidor simulado | No: json-server no puede enviar avisos |

Donde no funciona, la app no pide permiso ni muestra errores. El resto de la app no cambia.

## Contrato con el backend

| Método y ruta | Cuerpo | Cuándo |
| --- | --- | --- |
| [`PUT /devices/push-token`](../../../../../backend/docs/spec/endpoint/put-devices-push-token/README.md) | `{ "token": "ExponentPushToken[...]" }` | Al entrar, con permiso |
| [`DELETE /devices/push-token`](../../../../../backend/docs/spec/endpoint/delete-devices-push-token/README.md) | El mismo | Al cerrar sesión |

No se añade nada al mock: no hay datos que mostrar en pantalla.

## Contrato del aviso

El servicio de notificaciones debe enviar `data: { "incidentId": "<uuid>" }`. Al tocar el aviso se abre `/incidents/[id]`. Si falta el identificador o no es un UUID, la app solo se abre.

Si la sesión ha caducado, se abre el acceso y, al entrar, la incidencia.

## Diseño mínimo

- `services/push-notifications.service.ts`: permiso, canal de Android, registro, baja y toque del aviso.
- `hooks/use-push-notifications.ts`: conecta el servicio con la sesión y la navegación. Se usa en el layout de las pestañas, que solo existe con la sesión iniciada.
- `hooks/use-session.ts`: pide la baja al cerrar sesión.
- `utils/map/native-map-support.ts`: decide si se puede montar el mapa, según `extra.hasAndroidMapsKey` de `app.json`.
- `app.json`: identificador `com.pulsadorurbano.urbanpulse` y plugin de `expo-notifications`, sin permisos de push en iOS porque requieren una cuenta de pago.

## Criterios de aceptación

1. Un ciudadano con permiso queda registrado al iniciar sesión y al restaurarla.
2. El permiso se pide una vez; si se rechaza, no se registra nada.
3. Al cerrar sesión se pide la baja, y nunca deshace un inicio de sesión posterior.
4. Un fallo de red, de Expo o del backend no afecta al uso de la app.
5. Tocar el aviso abre su incidencia una sola vez.
6. En los entornos sin push no se pide permiso ni se llama al backend.
7. El token push no se escribe en la consola.
8. En una compilación de Android sin clave de Google Maps, la pestaña Mapa muestra un aviso y no monta el mapa. En los demás entornos no cambia.

## Limitaciones

- La compilación propia no tiene clave de Google Maps, así que su pestaña Mapa muestra un aviso en lugar del mapa. Para activarlo hay que añadir la clave, volver a compilar y poner `hasAndroidMapsKey` a `true`.
- Si se cierra sesión sin conexión, el móvil sigue registrado hasta que alguien inicie sesión en él. Hasta entonces podría recibir avisos de la cuenta anterior.
- Si falla el registro, se reintenta al volver a abrir la app o iniciar sesión.
