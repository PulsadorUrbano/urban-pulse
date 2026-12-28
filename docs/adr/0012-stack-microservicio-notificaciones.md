# ADR 0012: Stack del microservicio de notificaciones (NestJS con TypeScript)

- Estado: Propuesto, pendiente de revisión del equipo.
- Fecha de registro: 2026-12-24.
- Issue: [#305](https://github.com/PulsadorUrbano/urban-pulse/issues/305), dentro de [#302](https://github.com/PulsadorUrbano/urban-pulse/issues/302).
- Relacionados: [ADR 0003 - Stack del backend](0003-backend-stack.md), [ADR 0010 - Microservicio de datos externos](0010-microservicio-datos-externos.md), [ADR 0011 - Microservicio de auditoría](0011-microservicio-auditoria.md).

## Contexto

El requisito [RF14](https://github.com/PulsadorUrbano/urban-pulse/issues/14) pide notificar los cambios relevantes mediante canales configurables. Esta función se implementará en un microservicio propio, que todavía no existe, y antes de inicializarlo hay que elegir su lenguaje y su framework.

Condiciones de partida:

- El trabajo previsto es sobre todo de entrada y salida: recibir cambios de incidencias, decidir a quién avisar y llamar a servicios de envío. No se prevé cálculo intensivo, por lo que el rendimiento del lenguaje no es un criterio decisivo.
- El backend, `context-service` y `audit-service` utilizan NestJS con TypeScript, y los dos frontends también usan TypeScript.
- El backend ya publica cambios de incidencias en RabbitMQ y `audit-service` ya los consume con reintentos y conservación de mensajes fallidos.
- El equipo debe poder revisar y mantener el servicio, no solo quien lo desarrolle.

## Decisión

Desarrollar el microservicio de notificaciones con **NestJS y TypeScript sobre Node.js**, siguiendo las versiones y convenciones de los microservicios existentes:

| Pieza | Elección |
| --- | --- |
| Entorno de ejecución | Node.js 22 o superior |
| Framework | NestJS 12 |
| Lenguaje | TypeScript 6 con ESM |
| Gestor de dependencias | pnpm 10.34.8 |
| Pruebas y análisis estático | Vitest y Oxlint |

El motivo principal es la coherencia con el resto del sistema: el equipo conoce el stack y `audit-service` sirve de referencia para el consumo de mensajes, la configuración, las pruebas y la imagen Docker.

Este ADR solo decide el lenguaje y el framework. Quedan fuera:

- La conexión con el servicio de incidencias y su diagrama, que corresponden a [#303](https://github.com/PulsadorUrbano/urban-pulse/issues/303).
- La inicialización del proyecto y sus dependencias, que corresponden a [#304](https://github.com/PulsadorUrbano/urban-pulse/issues/304).
- Los canales de envío, sus proveedores y la persistencia, pendientes de decidir.

## Alternativas consideradas

- **Spring Boot con Java:** Spring AMQP y Spring Mail resuelven gran parte de la reconexión, los reintentos y el envío de correo, y la responsable del servicio lo domina. Se descarta porque añade otro lenguaje y otras herramientas de compilación al repositorio, normalmente consume más memoria y dificulta que el resto del equipo mantenga el servicio.
- **Go:** encaja bien con un consumidor pequeño, por su concurrencia y sus imágenes ligeras. Se descarta porque también añade un lenguaje nuevo, exige montar más piezas a mano y obligaría a aprenderlo durante la entrega.
- **NestJS con TypeScript:** mantiene un único stack en los servicios y permite partir de patrones ya presentes en el proyecto. Es la alternativa adoptada.

## Consecuencias

Positivas:

- Cualquier miembro del equipo puede revisar y mantener el servicio con las herramientas que ya utiliza.
- El consumidor de `audit-service` sirve de punto de partida y reduce las decisiones pendientes al inicializar el proyecto.

Negativas y riesgos:

- `amqplib`, la librería que usan los servicios actuales, no gestiona por sí sola la reconexión ni los reintentos: si se elige RabbitMQ, habrá que implementarlos y probarlos.
- No existe un paquete compartido entre servicios. Reutilizar código de `audit-service` implica copiarlo y adaptarlo, con riesgo de que las copias diverjan.
- Compartir stack no resuelve el contrato de datos. Los [eventos actuales](../auditoria/contratos.md) identifican a quien realiza el cambio, pero no incluyen al ciudadano que creó la incidencia ni datos de contacto. La forma de obtener el destinatario debe decidirse en #303.
