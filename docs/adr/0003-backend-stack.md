# ADR 0003: Stack del backend (NestJS con TypeScript)

- Estado: Propuesto, pendiente de revisión formal; stack ya implementado.
- Fecha de registro: 2026-11-30.
- Relacionados: [ADR 0002 - Dos frontends separados](0002-two-frontend.md), [ADR 0006 - Autenticación por doble token](0006-sistema-token.md), [ADR 0007 - Almacenamiento de fotos](0007-almacenamiento-fotos.md), [ADR 0010 - Microservicio de datos externos](0010-microservicio-datos-externos.md).

## Contexto

Urban Pulse necesita una API común para la aplicación ciudadana y el panel municipal definidos en el ADR 0002. Ambos clientes deben operar sobre las mismas incidencias, identidades y reglas de negocio, aunque sus interfaces y perfiles de uso sean distintos.

El backend debe recibir reportes con ubicación, permitir su consulta y gestionar validaciones, prioridades y asignaciones con permisos e historial. Los cambios auditados deben conservar la coherencia entre el estado de la incidencia y su registro de cambios. Las fotos requieren integración con almacenamiento externo y sus referencias deben quedar asociadas a la incidencia.

Condiciones de partida:

- Los dos clientes utilizan TypeScript; compartir lenguaje facilita comprender los contratos, aunque sus tipos no sustituyen la validación de las peticiones HTTP.
- El equipo necesita una estructura común para repartir funcionalidades y probar la lógica sin depender de una base de datos o de AWS en cada prueba unitaria.
- La persistencia del backend utiliza PostgreSQL, con PostGIS en la infraestructura de Compose y Prisma para el acceso a datos. Este ADR decide su integración en la API; no sustituye la decisión específica sobre la base de datos ni su modelo.
- El proyecto universitario necesita un despliegue reproducible y una complejidad operativa asumible. Autenticación e incidencias pueden compartir inicialmente un proceso y una base de datos.
- La ingesta de datos externos tiene requisitos propios de independencia. Su separación se trata en el ADR 0010 y todavía es una propuesta.

La [arquitectura](../architecture.md), el [README del backend](../../backend/README.md) y el [catálogo de endpoints](../../backend/docs/spec/endpoint/README.md) aportan el contexto funcional. Para registrar el stack se han contrastado con los manifiestos, la configuración y los módulos de esta copia del repositorio; algunos textos históricos describen estados anteriores.

## Decisión

Utilizar **NestJS con TypeScript sobre Node.js**, con el adaptador HTTP de Express, para ofrecer una API REST compartida por los dos frontends. Organizar el backend principal como un monolito modular: módulos por funcionalidad, controladores para HTTP, pipes para validar entradas, guards para controlar el acceso y servicios inyectables para la lógica de negocio.

El stack de referencia está definido en [package.json](../../backend/package.json), [tsconfig.json](../../backend/tsconfig.json) y el lockfile del backend:

| Pieza | Elección | Motivo |
| --- | --- | --- |
| Entorno de ejecución | Node.js; versión 22 en Docker y CI, manifiesto con mínimo 22 | Entorno común para desarrollo, compilación y ejecución del JavaScript generado. |
| Framework HTTP | NestJS 12 con `@nestjs/platform-express` | Módulos, inyección de dependencias y mecanismos comunes para controlar y validar las peticiones. |
| Lenguaje | TypeScript 6 en modo estricto, ESM y resolución NodeNext | Tipar servicios y contratos internos y detectar errores antes de ejecutar; conservar decoradores y metadatos requeridos por NestJS. |
| Persistencia | Prisma 7 con `@prisma/adapter-pg` | Cliente generado desde el esquema, consultas tipadas y transacciones para cambios de dominio e historiales. |
| Configuración | `@nestjs/config` y variables de entorno | Configuración por entorno y validación de valores obligatorios sin incorporar secretos al código. |
| Autenticación | `@nestjs/jwt`, guards y `bcryptjs` | Validar identidad en el servidor y almacenar contraseñas con hash. La estrategia de sesión se trata en el ADR 0006. |
| Contrato de API | HTTP REST y Swagger/OpenAPI con `@nestjs/swagger` | Contratos consumibles desde ambos clientes y documentación consultable durante el desarrollo. |
| Pruebas | Vitest 4 y `@nestjs/testing` | Pruebas unitarias con dobles de las dependencias y comprobación de la composición de servicios cuando proceda. |
| Calidad | Oxlint con comprobación de tipos y Prettier | Análisis estático y formato común del código. |
| Dependencias y distribución | pnpm 10.34.8, lockfile e imagen Docker multietapa | Instalación reproducible, compilación previa y ejecución de la API junto con la infraestructura de Compose. |

Las versiones indican la referencia del manifiesto al registrar este ADR; las resoluciones concretas se mantienen en `backend/pnpm-lock.yaml`.

Los límites de responsabilidad son los siguientes:

- `AuthModule` concentra registro, login y validación de identidad; `IncidentsModule`, incidencias, categorías, permisos de dominio y fotos; `PrismaModule`, el acceso compartido a PostgreSQL; `HealthModule`, la comprobación básica de salud. La composición se mantiene en [AppModule](../../backend/src/app.module.ts).
- Los clientes envían peticiones y presentan resultados. El backend valida las entradas y decide los permisos; una pantalla oculta o un tipo TypeScript no constituyen una autorización.
- Los servicios usan transacciones de Prisma cuando la modificación de una incidencia debe guardarse junto con su historial. No se añaden capas de repositorio o abstracciones sin una necesidad concreta.
- Las fotos se integran mediante servicios y el SDK de AWS dentro del módulo de incidencias. La elección de S3 y CloudFront y sus consecuencias corresponden al ADR 0007.

Esta decisión no convierte las propuestas relacionadas en funcionalidades disponibles. En particular, el código actual emite y valida un JWT: no acredita la renovación mediante refresh token descrita en el ADR 0006. Tampoco se da por implementado el microservicio de contexto del ADR 0010, el dashboard propuesto ni la unificación de reportes.

## Alternativas consideradas

Las siguientes alternativas permiten evaluar la elección registrada; no se dispone de un acta que acredite una comparación histórica del equipo.

El borrador previo del ADR (29 de noviembre de 2026) recoge además una valoración cualitativa de la experiencia del equipo: se tenía mayor familiaridad con Spring Boot, poca con .NET y una experiencia intermedia con Node.js. Según ese borrador, se descartó Spring Boot por la complejidad percibida de la solución para este proyecto y .NET por el esfuerzo de aprendizaje; Node.js se consideró un equilibrio asumible entre aprendizaje y complejidad. Esta valoración documentada en el borrador no sustituye un acta formal ni acredita una comparación de rendimiento entre tecnologías.

- **Express directamente con TypeScript.** Reduce la estructura inicial, pero obliga a acordar y mantener por separado la organización, la inyección de dependencias, la validación y la autorización. NestJS aporta un marco común para los módulos del equipo.
- **Fastify directamente con TypeScript.** Es una alternativa para una API Node.js, pero también requiere definir esas convenciones. No se han medido diferencias de rendimiento que justifiquen sustituir el adaptador Express actual; un cambio futuro debe comprobar compatibilidad y comportamiento.
- **Spring Boot con Java.** Permite una API modular y transaccional, pero añade un lenguaje y herramientas distintos de los utilizados en los dos clientes. Se prioriza mantener TypeScript en el proyecto.
- **FastAPI o Django con Python.** Son opciones para construir la API, pero introducen otro ecosistema para la lógica principal. El tratamiento futuro de datos externos puede evaluarse por separado sin condicionar la API de incidencias.
- **Microservicios para autenticación, incidencias y asignaciones desde el inicio.** Permiten despliegues independientes, pero añaden comunicación remota y coordinación de datos a operaciones que hoy pueden resolverse en una transacción local. Se mantiene el backend principal modular y se reserva la separación para necesidades justificadas, como la propuesta de contexto externo.

## Consecuencias

Positivas:

- Los dos clientes consumen una única implementación de las reglas, permisos y persistencia del dominio.
- El equipo comparte lenguaje y dispone de convenciones para desarrollar funcionalidades en paralelo.
- La inyección de dependencias facilita sustituir PostgreSQL, AWS y otras integraciones en las pruebas unitarias.
- El backend principal se compila y despliega como un servicio; los cambios auditados no requieren transacciones distribuidas entre módulos.
- El contrato se puede revisar mediante las fichas de endpoints y Swagger, y la CI ejecuta compilación, análisis y pruebas unitarias.

Negativas y riesgos:

- NestJS añade convenciones, decoradores y configuración de compilación que el equipo debe conocer. TypeScript no valida por sí solo los datos recibidos en ejecución.
- Los módulos comparten proceso y despliegue: un fallo o una tarea intensiva puede afectar al conjunto. La modularidad no aporta aislamiento operativo ni escalado independiente.
- Prisma exige mantener coherentes esquema, cliente generado y migraciones. El SQL espacial o las restricciones específicas de PostgreSQL pueden requerir SQL explícito y revisión adicional.
- La atomicidad de PostgreSQL no se extiende a S3; los fallos parciales de las operaciones con fotos requieren compensación o limpieza, como recoge el ADR 0007.
- Las pruebas unitarias no acreditan el funcionamiento de PostgreSQL, AWS, los dispositivos ni el rendimiento bajo carga. El stack elegido no demuestra por sí solo que se soporte un volumen concreto de incidencias.
- Una evolución hacia microservicios deberá definir contratos, fallos parciales y propiedad de los datos antes de separar módulos. La propuesta del ADR 0010 no implica dividir todo el backend.
