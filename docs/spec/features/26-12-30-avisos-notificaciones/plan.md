# 2026-12-30 — Plan de implementación: generación y envío de avisos

- Desarrolladora responsable: Sofía Si Villalba Jiménez.
- Asistente de IA: Claude Code.
- Modelo de IA: Claude Opus 5.6 (`claude-opus-5-6`).
- Especificación: [Comportamiento y criterios](spec.md).
- Rama: `feature/302-notificaciones-completas`, creada desde `feature/312-consumidor-idempotente` en `b9da063b`.
- Estado: implementado y verificado en local y en un móvil Android real.

## Mapa de archivos

Rutas relativas a `notification-service/`, salvo las tres últimas filas.

| Acción | Archivo | Responsabilidad |
| --- | --- | --- |
| Crear | `src/backend/` | Pedir los destinatarios y eliminar móviles |
| Modificar | `src/consumo/procesador-eventos.service.ts` | Decidir los avisos de cada evento |
| Crear | `src/push/push.service.ts` | Enviar a Expo y consultar recibos |
| Crear | `src/envios/` | Enviar los pendientes, reintentar y revisar recibos |
| Modificar | `prisma/` | Intentos, fechas, errores y envíos por móvil |
| Modificar | `src/configuracion/entorno.ts` y `src/app.module.ts` | Canales y conexión con el backend |
| Crear | `test/backend/`, `test/push/` y `test/envios/` | Pruebas unitarias |
| Crear | `scripts/verificar-flujo.mjs` | Prueba de principio a fin |
| Modificar | `docker-compose.yml`, los `.env.example` y el workflow | Variables y logs de la migración |
| Modificar | `docs/` y los README | Activación, fallos y arquitectura |
| Modificar | `backend/docs/spec/endpoint/` | Las rutas internas ya tienen consumidor |

## Tareas

- [x] Generar los avisos. Criterios 1 y 2.
- [x] Enviarlos con reintentos. Criterios 4 y 6.
- [x] Enviar push y revisar los recibos. Criterio 7.
- [x] Probar el recorrido completo. Criterios 1 a 8.
- [x] Documentar la activación, los fallos y la arquitectura.
- [x] Reintentar los recibos temporales y mantener la reserva durante todo el envío, tras la revisión de la PR. Criterios 9 y 10.
- [x] Recibir en un móvil Android real un push enviado por el servicio.

## Comprobaciones

| Comprobación | Comando | Resultado real |
| --- | --- | --- |
| Unitarias | `pnpm test` | 162 correctas |
| Compilación, tipos, lint y Prisma | `pnpm build`, `pnpm typecheck`, `pnpm lint` y `pnpm prisma:validate` | Correctos |
| Registro, consumidor y correo | `pnpm verify:registro`, `pnpm verify:consumidor` y `pnpm verify:correo` | Correctas |
| Recorrido completo | `pnpm verify:flujo` | Correcta |
| Compose con el backend y los canales activos | `docker compose --profile notifications up` en un proyecto aislado | Servicios en marcha, consumidor conectado y token interno aceptado |

`verify:flujo` arranca el backend y notificaciones compilados y usa la API del backend para crear, asignar y resolver incidencias. Además de los tres avisos, comprobó un evento repetido, notificaciones detenido, RabbitMQ caído, el servidor de correo caído y dos recibos de Expo: uno con un error temporal y otro con el móvil dado de baja. Adelanta en la base las esperas de un minuto (reintento) y de 15 minutos (recibo).

`verify:registro` comprobó además con PostgreSQL que dos instancias no repiten un envío más largo que la reserva.

En `verify:flujo`, Expo se sustituye por un servidor local. Un compañero probó aparte el recorrido real en su Android: el push enviado por el servicio llega y, al tocarlo, se abre la incidencia.

Prueba manual del 1 de enero de 2027: los tres correos, enviados con `CorreoService` a través de Gmail, llegan a una cuenta real y se ven bien. También se probó el recorrido completo con Gmail, el backend y RabbitMQ: el alta llega al personal (administrador y técnico), la asignación solo al técnico y la resolución solo al ciudadano. Validar la incidencia o ponerla en curso no envía nada.

## Decisiones

- Antes de enviar un aviso se reserva durante un minuto, y la reserva se renueva mientras dura el envío. Si el servicio se detiene, vence y el aviso se recupera solo. El número de intento identifica a quien lo reservó: solo esa instancia puede anotar el resultado.
- Un aviso puede repetirse si el servicio se detiene entre enviarlo y anotarlo, o si pierde la base más de un minuto a mitad de un envío y otra instancia lo retoma.
- De los errores de un recibo solo se reintenta `MessageRateExceeded`, el único para el que Expo lo recomienda. Los recibos de un aviso esperan a que termine su envío y se anotan juntos.
- Cada repetición añade una fila a `push_deliveries`, con su número de envío y su recibo.
- Los envíos se buscan en la base cada 5 segundos, sin otra cola: basta para este volumen y sobrevive a los reinicios.
- Un 404 del backend se trata como fallo, no como «sin destinatarios»: las incidencias no se borran, así que indica una dirección mal configurada.
- Cada canal tiene su propio ciclo de envío, para que un servidor de correo que no responde no retrase los push.
- Si la incidencia se reabre antes de enviar el aviso de resolución, el backend ya no devuelve destinatarios. Un móvil dado de baja que se detecte en ese momento se elimina en el siguiente push.
- Se envía una petición a Expo por móvil. Es más sencillo que agruparlas y un móvil con error no afecta a los demás.
