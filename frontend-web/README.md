# Frontend web de Urban Pulse

Interfaz React y Vite para el panel municipal, escrita en TypeScript estricto. Incluye el acceso del personal municipal y la validación de incidencias, conectados al backend NestJS.

## Instalación y arranque

El componente usa npm y `package-lock.json`. Desde la raíz:

```bash
cd frontend-web
npm ci
npm run dev
```

Abre la dirección que muestre Vite. Consulta los requisitos de Node y npm en [desarrollo](../docs/development.md).

## API

`src/constants/config.ts` utiliza `VITE_BACKEND_URL` como URL base. Si no se define, usa `/api`. El archivo `.env.example` documenta las variables; cópialo a `.env.local` si necesitas cambiarlas.

En desarrollo, `vite.config.ts` redirige `/api` a `URBAN_PULSE_PROXY_URL` (por defecto `http://localhost:3000`) y elimina ese prefijo: `/api/auth/me` se envía como `/auth/me` al backend. Las imágenes de las incidencias se sirven igual: `/uploads/incidents/...` del backend se carga como `/api/uploads/incidents/...`.

En el despliegue con Compose, Nginx sirve la aplicación compilada y aplica el mismo proxy `/api/` al backend de la red interna. Consulta la [guía de despliegue](../docs/deployment.md).

El proxy `/api/` admite cuerpos de hasta 42 MiB para permitir tandas de ocho fotos de 5 MiB más el contenido multipart. El backend mantiene el límite de ocho archivos, 5 MiB por foto, formatos admitidos y autorización. Las peticiones que superan 42 MiB reciben `413` en Nginx. Para aplicar cambios de esta plantilla, reconstruye y recrea el servicio `frontend-web`; reiniciar una imagen anterior no incorpora el archivo actualizado.

Si la API se sirve desde otro origen, define `VITE_BACKEND_URL` con esa dirección; el backend tendría que permitir CORS, que hoy no activa.

### Comportamiento con el backend

| Funcionalidad | Endpoints | Sin conexión con el backend |
| --- | --- | --- |
| Inicio de sesión | `POST /auth/login`, `GET /auth/me` | En desarrollo, usa los usuarios simulados de `src/mocks/auth-mock.ts` y muestra un aviso, igual que la app móvil; en producción, muestra un error. Un `401` nunca cae al mock. |
| Restaurar sesión al recargar | `GET /auth/me` | Conserva la sesión guardada; un `401` la cierra. Una sesión simulada se descarta en cuanto el backend responde y no puede resolver incidencias. |
| Detalle de incidencia | `GET /incidents/:id` | Muestra el error y permite reintentar; no hay datos simulados. |
| Mapa municipal | `GET /incidents/map` | Muestra el error y permite reintentar; el listado sigue disponible y no se sustituyen resultados por ejemplos. |
| Validar con prioridad | `PATCH /incidents/:id/status` y `PATCH /incidents/:id/priority` | Muestra el error. |
| Descartar con motivo | `PATCH /incidents/:id/status` | Muestra el error. |

Solo el personal municipal accede al panel: las cuentas `civic` se rechazan y se remiten a la app móvil (ADR 0002). Administración (`admin` y `administrative`) puede abrir una incidencia desde el listado o el mapa; se conserva también el enlace directo `?incidencia=<id>`.

## Mapa del panel municipal

Tras iniciar sesión con el backend desde la entrada habitual `/`, el panel de administración muestra el mapa junto al listado. Al moverlo o cambiar el zoom se consulta automáticamente el área visible; las incidencias aparecen agrupadas al alejar y como puntos desde zoom 16. Estado, prioridad, categoría y fechas se comparten con el listado; el orden solo afecta al listado.

Desde un punto, «Ver detalle» abre la vista existente. Al volver se mantienen filtros, centro y zoom y se recargan las incidencias. Los fallos de mapa, listado y catálogo se muestran por separado. El panel real no incluye el selector de escenarios ni los dos ejemplos de la vista de desarrollo.

Requiere el backend con `GET /incidents/map` y su migración PostGIS preparada por los responsables de backend. La [ficha del endpoint](../backend/docs/spec/endpoint/get-incidents-map/README.md) describe el contrato. La comprobación del recorrido real con Docker se ha aplazado; las pruebas automatizadas del frontend no acreditan ese recorrido.

## Vista de desarrollo del mapa

Con `npm run dev`, abre `/map-preview.html` en la dirección que indique Vite para revisar el mapa con ejemplos ficticios del contrato de backend. El selector permite comprobar puntos, agrupaciones, un grupo con límites coincidentes, carga, vacío, error con reintento, resultados parciales y catálogo no disponible. Al acercar una agrupación, el ejemplo pasa a puntos desde zoom 16, sin calcular grupos en el navegador. «Ver detalle» solo confirma la selección; todavía no navega ni consulta la API de incidencias.

Esta entrada es exclusiva de desarrollo y no se incluye en el build del panel. La capa cartográfica sí necesita conexión con el proveedor de teselas. Se configura mediante `VITE_MAP_TILE_URL` y `VITE_MAP_TILE_ATTRIBUTION`, documentadas en `.env.example`.

## Scripts y comprobaciones

Desde `frontend-web/`:

| Comando | Función |
| --- | --- |
| `npm run dev` | Servidor Vite para desarrollo. |
| `npm run typecheck` | Comprobar tipos con TypeScript. |
| `npm run lint` | Ejecutar ESLint (con `typescript-eslint`). |
| `npm run build` | Comprobar tipos y generar la aplicación con Vite. |
| `npm run preview` | Previsualizar localmente el resultado de build. |
| `npm test` | Ejecutar las pruebas con Vitest. |
| `npm run test:watch` | Ejecutar Vitest en modo observación. |

## Estructura del subproyecto

La estructura y los nombres siguen a `frontend-mobile/src` para que los dos clientes describan los mismos datos de la misma forma.

| Ruta | Contenido |
| --- | --- |
| `src/main.tsx` y `src/App.tsx` | Entrada de React, sesión compartida y selección de pantallas. |
| `src/components/` | Vistas (`login-view.tsx`, `incident-validation-view.tsx`) y sus piezas: formulario de login, cuentas de prueba, consola técnica, cabecera, galería, resolución y modal de cierre de sesión. |
| `src/hooks/` | `use-auth.ts`, `use-incident-validation.ts` y `use-theme.ts`. |
| `src/services/` | `http.ts`, `auth.service.ts`, `token.service.ts`, `session-storage.service.ts` e `incident.service.ts`. |
| `src/types/` | Contratos de usuario, token, sesión e incidencias, alineados con el backend y el móvil. |
| `src/constants/config.ts` | URL del backend y de sus archivos. |
| `src/mocks/` | Usuarios simulados para el respaldo del login en desarrollo; no se incluyen en el build de producción. |
| `src/__tests__/` | Pruebas automatizadas. |
| `vite.config.ts`, `tailwind.config.ts`, `eslint.config.js`, `postcss.config.js` y `tsconfig.json` | Herramientas de desarrollo. `eslint.config.js` y `postcss.config.js` siguen en JavaScript porque esas herramientas lo exigen. |

Guías: [arquitectura](../docs/architecture.md), [desarrollo](../docs/development.md), [despliegue](../docs/deployment.md), [contribución](../CONTRIBUTING.md) y [ADRs](../docs/adr/).
