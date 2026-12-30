# Canales de envío de las notificaciones

- Estado: decisión propuesta. Disponible el envío de correos por SMTP, aún sin conectar con los eventos ([#318](https://github.com/PulsadorUrbano/urban-pulse/issues/318)); pendiente el resto.
- Fecha: 2026-12-24.
- Issue: [#309](https://github.com/PulsadorUrbano/urban-pulse/issues/309), dentro de [#302](https://github.com/PulsadorUrbano/urban-pulse/issues/302).
- Relacionados: [comunicación entre incidencias y notificaciones](comunicacion.md), [ADR 0002 - Dos frontends separados](../adr/0002-two-frontend.md) y [RF14](https://github.com/PulsadorUrbano/urban-pulse/issues/14).

RabbitMQ comunica los servicios entre sí. Los canales son el último tramo: cómo recibe el aviso cada persona.

## Decisión

| Aviso | Destinatario | Push móvil | Correo |
| --- | --- | --- | --- |
| Se crea una incidencia | Personal municipal | No | Sí |
| Se asigna un técnico | Técnico asignado | No | Sí |
| Se resuelve una incidencia | Ciudadano que la creó | Sí | Sí |

- **Push móvil:** avisa al momento, solo al ciudadano. El técnico no lo recibe porque el ADR 0002 reserva la app móvil a la ciudadanía y a él le asigna el panel web. Se enviará con el servicio de Expo, porque la app ya está hecha con Expo.
- **Correo:** deja constancia escrita del aviso y llega a todos los perfiles, porque todas las cuentas tienen un email. Se enviará por SMTP para no depender de un proveedor concreto. En desarrollo se usa Mailpit, que captura los correos sin enviarlos.

Cada canal se podrá activar o desactivar por configuración. Las preferencias por usuario quedan para más adelante.

## Cómo funciona

```mermaid
flowchart LR
    N["Notificaciones"]
    ND[("Base de notificaciones")]
    P["Servicio push de Expo"]
    S["Servidor SMTP"]
    CT["Ciudadano"]
    T["Personal, técnico o ciudadano"]

    N -->|Guarda un envío por persona y canal| ND
    N -->|Push| P
    P -->|A través de Google o Apple| CT
    N -->|Correo| S
    S --> T
```

Cada combinación de aviso, persona y canal se guarda como un envío independiente. Si falla el push, el correo sale igualmente, y cada uno se reintenta por separado.

## Trazabilidad

De cada envío se guardan el canal, el estado, los intentos, las fechas y el identificador que devuelva el proveedor.

Esto demuestra que el aviso **se envió y el proveedor lo aceptó**, no que la persona lo haya recibido o leído:

- En el correo, el servidor puede aceptar el mensaje y rechazarlo después, o acabar en la carpeta de spam.
- En el push, los [recibos de Expo](https://docs.expo.dev/push-notifications/sending-notifications/) confirman la entrega a Google o Apple, no al dispositivo.

## Requisitos previos del push

- La app debe pedir permiso y obtener un token por dispositivo. El backend lo guardará asociado al usuario y lo entregará en la consulta interna de destinatarios. Se eliminará al cerrar sesión o cuando Expo indique que ya no es válido.
- Hacen falta una compilación de desarrollo de la app y credenciales de Firebase para Android, cuyo servicio de mensajería es gratuito. Se empezará por Android. Para iOS se necesita además una [cuenta de pago de Apple Developer](https://docs.expo.dev/push-notifications/push-notifications-setup/).

Si el ciudadano no tiene ningún token, por ejemplo porque no ha dado permiso, recibe solo el correo.

## Fuera de alcance

- **Avisos en la web:** una campana con los avisos dentro del panel sería cómoda para el personal y reduciría el número de correos. No se incluye ahora porque exige pantalla, endpoints y estado de lectura propios. Se podría añadir más adelante como otro canal, sin cambiar la comunicación con incidencias.
- La elección del proveedor SMTP real, que se hará cuando exista un entorno desplegado.
- Las push en iOS, mientras no haya una cuenta de pago de Apple Developer.
- Las preferencias de aviso por usuario y la agrupación de correos.

## Riesgos

- Un correo a todo el personal por cada incidencia puede generar ruido. Si ocurre, se valorará agrupar los correos o añadir los avisos en la web.
- Los títulos los escriben los usuarios y salen del sistema en correos y push, por lo que podrían contener datos personales.
