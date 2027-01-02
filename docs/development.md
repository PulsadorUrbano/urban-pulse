# Desarrollo

## Requisitos y gestores de paquetes

Cada aplicación tiene su propio manifiesto y lockfile. No hay instalación ni suite común en la raíz.

| Componente | Gestor | Lockfile | Instalación |
| --- | --- | --- | --- |
| Backend | pnpm | `pnpm-lock.yaml` | `pnpm install --frozen-lockfile` |
| Auditoría | pnpm | `pnpm-lock.yaml` | `pnpm install --frozen-lockfile` desde `audit-service/` |
| Notificaciones | pnpm | `pnpm-lock.yaml` | `pnpm install --frozen-lockfile` desde `notification-service/` |
| Web | npm | `package-lock.json` | `npm ci` |
| Móvil | pnpm | `pnpm-lock.yaml` | `pnpm install --frozen-lockfile` |

Se necesita Git, Node.js y el gestor de paquetes indicado para cada componente. Si usas Node.js 22, necesitas al menos la versión 22.12 para el backend y la web, o la 22.13 si también ejecutas el móvil. El backend declara pnpm ≥10.34.8.

Docker con el complemento Compose es necesario para ejecutar la infraestructura en contenedores. Los requisitos de dispositivos, emuladores y Expo están en el [README móvil](../frontend-mobile/README.md).

## Obtención del código

```bash
git clone https://github.com/PulsadorUrbano/urban-pulse.git
cd urban-pulse
git switch dev
```

Para contribuir, crea la rama adecuada según [CONTRIBUTING.md](../CONTRIBUTING.md). En una copia existente, revisa primero el estado local y conserva los cambios pendientes antes de actualizarla.

## Elegir el flujo

| Trabajo | Entorno | Procedimiento principal |
| --- | --- | --- |
| API y autenticación | Backend y PostgreSQL accesible. | [Backend](../backend/README.md). |
| Interfaz web | Vite y navegador; API para las solicitudes de autenticación. | [Web](../frontend-web/README.md). |
| Aplicación ciudadana | Expo, navegador o dispositivo, y backend o mock para los flujos de datos. | [Móvil](../frontend-mobile/README.md). |
| Aplicación web en contenedores | Docker Compose con PostgreSQL/PostGIS, backend y panel web. | [Despliegue](deployment.md). |
| Microservicio de auditoría y flujo completo | Node.js, PostgreSQL propio y RabbitMQ; backend y web para consultas públicas. | [Auditoría](../audit-service/README.md), [perfil Compose](deployment.md#auditoría-opcional) y [activación](auditoria/operacion.md#activación-por-etapas). |
| Base del microservicio de notificaciones | Node.js y PostgreSQL propio. | [Notificaciones](../notification-service/README.md) y [perfil Compose](deployment.md#notificaciones-opcional). |

Cada README contiene los comandos de instalación, arranque y calidad de su componente. Si partes de una base de datos vacía en Compose, sigue los [pasos de migración y arranque](deployment.md#construcción-y-arranque) para aplicar las migraciones antes de iniciar el backend. Para el flujo simulado móvil, inicia su servidor mock antes de utilizarlo. Compose espera a que la base de datos esté saludable para iniciar la API.

## Configuración local

| Archivo o entorno | Alcance | Referencia |
| --- | --- | --- |
| `backend/.env` | Variables del backend local, a partir de su ejemplo. | [Configuración del backend](../backend/README.md). |
| `.env` de la raíz | Credenciales de base de datos y entorno del backend en Compose. | [Despliegue](deployment.md). |
| Entorno de Vite | URL base de autenticación web mediante `VITE_BACKEND_URL`. | [Web](../frontend-web/README.md). |
| Entorno de Expo | URL del backend y del mock móvil. | [Móvil](../frontend-mobile/README.md). |

Conserva cualquier archivo local existente y no versiones credenciales. Los valores de los ejemplos son de desarrollo. La lista completa de variables y sus valores predeterminados se mantiene en el documento del componente correspondiente.

## Arranque conjunto con puertos automáticos

### Requisitos previos

Las dependencias de cada componente deben estar instaladas previamente y PostgreSQL debe estar en marcha y tener las migraciones aplicadas. El lanzador no instala paquetes, inicia la base de datos ni cambia archivos .env.

El teléfono debe poder acceder al ordenador por LAN. El túnel de Expo no publica automáticamente backend ni mock. Que un servicio escuche en un puerto no demuestra que el login funcione ni que el teléfono pueda acceder a él; esas comprobaciones requieren el entorno y dispositivo correspondientes. Los comandos individuales de cada componente siguen disponibles.

### Comandos

Desde la raíz del repositorio:

```sh
node scripts/desarrollo.mjs
node scripts/desarrollo.mjs --mock
node scripts/desarrollo.mjs --host 192.168.1.20
```

El primer comando inicia backend, web y Expo. El segundo añade json-server. El tercero indica la dirección LAN del ordenador cuando hay varias interfaces de red; sustituye el ejemplo por tu dirección. Se pueden combinar --mock y --host.

Compila el backend antes de arrancarlo y elige puertos disponibles; cuando los servicios están arrancados, muestra sus direcciones. Las URLs generadas para el proxy web y el backend móvil prevalecen durante esa ejecución. Con --mock también se proporciona al móvil la dirección del servidor simulado.

Sin --mock no se inicia json-server. Se conserva el fallback móvil existente y cualquier URL mock configurada previamente: puede fallar si no hay un servidor externo disponible.

### Parada y cambios del backend

El backend coordinado no usa watch. Para aplicar cambios del backend, detén y vuelve a ejecutar el comando. Si termina uno de los procesos, se cierra toda la sesión para evitar consumidores con direcciones obsoletas. Ctrl+C detiene los procesos creados por el lanzador.

## Local frente a contenedores

En local, cada aplicación utiliza las herramientas y el entorno de su proceso. Docker Compose ejecuta PostgreSQL/PostGIS, el backend y el panel web. Los puertos y volúmenes se describen en la [guía de despliegue](deployment.md). La aplicación móvil se inicia aparte con Expo.

Para combinar una aplicación local con un servicio en contenedor, utiliza una dirección accesible desde el consumidor. Los nombres internos de Compose no son direcciones del anfitrión; en un teléfono, `localhost` se refiere al propio dispositivo.

## Comprobaciones

El publicador del backend se verifica desde `backend/` mediante `npm run verify:publicador`. Usa PostGIS/RabbitMQ, proyecto y base nuevos, puertos dinámicos y volúmenes separados que se conservan. Comprueba reservas concurrentes, publicación persistente, broker caído, mensajes sin destino y recuperación con posibles duplicados. Para activar/desactivar y configurar el publicador, consulta el [README del backend](../backend/README.md#publicación-de-auditoría); resultados en el [plan de #257](spec/features/26-12-09-publicador-outbox-auditoria/plan.md).

El consumidor de #262 se verifica desde `audit-service/` con `npm run verify:consumer`: PostgreSQL/RabbitMQ aislados, proyecto/base nuevos, puertos dinámicos y volúmenes conservados. Comprueba commits/ack, concurrencia, conflictos, huecos, caídas, reintentos, fallidos y reenvío individual, sin conectarse a la base principal. Incluye puntos controlados de fallos diferenciados de cortes/reinicios reales. Configuración y CLI en el [guía de operación](auditoria/operacion.md#consumidor-y-recuperación); procedencia y límites de la evidencia en el [plan de #262](spec/features/26-12-13-consumidor-auditoria/plan.md).

Para auditoría, utiliza los comandos de su [README](../audit-service/README.md). La infraestructura se comprueba desde `audit-service/` con `npm run verify:infra` (equivalente a `pnpm run verify:infra`): construye las imágenes en un proyecto Compose de prueba separado, comprueba migración/reaplicación, duplicados, solo adición, salud y recuperación tras caída de la base, y persistencia de configuración del broker tras reinicio. Su alcance es la infraestructura; el flujo completo dispone del [verificador integrado](auditoria/pruebas-integradas.md), ejecutado desde backend con `npm run verify:auditoria`.

La prueba usa el proyecto `urbanpulse-audit-verificacion` y los puertos locales 43190, 54330, 56730 y 15673. Requiere Docker Desktop disponible desde la terminal. Al finalizar retira los contenedores/red del proyecto de prueba y conserva sus volúmenes para poder inspeccionarlos. No utiliza los volúmenes de la aplicación ni modifica archivos `.env`.

- Comprueba `node --version` y la versión de npm o pnpm antes de instalar.
- Utiliza el lockfile del componente y la instalación de la tabla inicial.
- Para comprobar la API, consulta Swagger y `/health` según el [README del backend](../backend/README.md).
- Para probar en un teléfono, sigue la preparación de red y dispositivo del [README móvil](../frontend-mobile/README.md).
- Ejecuta las comprobaciones de calidad del componente según [contribución](../CONTRIBUTING.md).

Los procedimientos originales se contrastaron por lectura de manifiestos, scripts y configuración. Las comprobaciones posteriores de auditoría y sus limitaciones se registran en su [plan](spec/features/08-12-26-infraestructura-auditoria/plan.md).

## Consultas de auditoría (#267)

El backend ofrece GET /audit/events, GET /audit/events/:eventId y GET /audit/statistics exclusivamente a usuarios activos admin/auditor, validando JWT y rol actual en la base principal incluso con DEV_MODE. El servicio interno autentica cada consulta con AUDIT_INTERNAL_TOKEN; no recibe JWT del usuario ni consulta la base principal.

Activar AUDIT_QUERY_ENABLED=true en ambos procesos; configurar origen AUDIT_SERVICE_URL y token aleatorio base64url de 32 bytes en backend, el mismo token y otra clave AUDIT_CURSOR_SECRET de 32 bytes en audit-service. No reutilizar JWT_SECRET. Compose local usa http://audit-service:3001 y exige AUDIT_INTERNAL_ALLOW_HTTP=true explícito: no cifra transporte, usar HTTPS en entornos no confiables. Mantener secretos fuera de Git y rotarlos coordinadamente; la rotación de cursor invalida recorridos anteriores. Desactivado conserva salud/consumidor y responde 503 a consultas públicas autorizadas.

Filtros: incidentId, actorType, actorId compatible con tipo, action, from/to UTC reales; se intersectan y rechazan repeticiones, anidaciones, vacíos y desconocidos. Listado: limit=20 por defecto, máximo 100, cursor opaco autenticado ligado a filtros, orden occurredAt/eventId descendente, sin instantánea entre páginas. Cambiar limit está permitido; cambiar filtros exige reiniciar. Motivo y changes solo en detalle.

Indicadores: granularity=day|week|month, UTC con semanas desde lunes; ambos extremos temporales o ninguno (últimos 30 días incluyendo hoy), máximo 366 inclusivos; cinco acciones y períodos con ceros. Una sentencia garantiza coherencia de sumas. coverageStartedAt=null porque no existe activación global confirmada; consistency=eventual. Caídas y timeouts son 503, nunca resultados vacíos ficticios.

Verificación nueva, desde backend: `npm run verify:consultas-auditoria`. Requiere dependencias de ambos componentes ya instaladas y Docker accesible; compila audit-service automáticamente, crea proyecto/bases con nombres únicos (PostGIS y PostgreSQL), conserva volúmenes y no usa bases habituales, AWS ni telemetría. Incluye HTTP real de módulos de consultas/autenticación sin arrancar el AppModule con Observe; no demuestra integración externa de telemetría ni recorrido completo #279. Regresión del consumidor, desde audit-service: `npm run verify:consumer`. No borrar volúmenes para repetir.
