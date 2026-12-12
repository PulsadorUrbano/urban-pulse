# Descripción de la PR

## Resumen

- Se conservan los escenarios `steps`, `constant` y `ramping` de la issue #187 en `backend/perf/saturacion.js`, separados de la prueba de pico.
- `stress.js` consulta el endpoint real `GET /incidents/map` con `bbox`, `zoom` y límite configurable. El modo mixto puede usar el mismo JWT ciudadano para crear incidencias y consultar el mapa.
- La recuperación solo se declara si la referencia normal y la recuperación cumplen los SLO de p95 y errores, y la latencia vuelve a un máximo de 1,2 veces la referencia. Se añade una prueba para el falso positivo anterior.
- `scale.js` mide `order=newest` por defecto y permite `ORDER=oldest`; el orden utilizado aparece en el informe y en el nombre del resultado.
- Se actualizan el README de rendimiento y el lanzador interactivo.

## Verificaciones ejecutadas

- `pnpm.cmd run build`: correcto.
- `pnpm.cmd run lint`: correcto; quedan dos advertencias en pruebas no modificadas.
- `pnpm.cmd test`: 35 archivos y 485 pruebas correctas.
- La prueba nueva de recuperación: 3 casos correctos.
- Comprobación sintáctica de los scripts JavaScript, `bash -n` de `backend/perf/k6.sh` y `git diff --check`: correctos.

## Pendiente

No se ejecutó k6 contra un backend: k6 no está instalado en el entorno de desarrollo y no se realizaron mediciones en vivo. Queda pendiente ejecutar el benchmark en un entorno de pruebas aislado con la base y PostGIS accesibles. Los modos de creación escriben incidencias que no se eliminan automáticamente.

## Issues

Relacionado: #187.

---

# Requisitos para ejecutar las pruebas

## Comprobaciones automatizadas del backend

Se necesita Node.js 22 o superior y pnpm 10.34.8. Desde `backend/`:

```sh
pnpm install --frozen-lockfile
pnpm run build
pnpm run lint
pnpm test
```

No hace falta conectar la base cloud para estas comprobaciones: `build` genera Prisma y compila; las unitarias no levantan el backend ni requieren sus credenciales de runtime. La instalación solo hace falta si no están instaladas las dependencias.

## Benchmarks k6 de lectura

Se necesita:

- k6 instalado y disponible en `PATH`.
- Una `BASE_URL` accesible desde la máquina donde se ejecuta k6. El backend debe estar iniciado y configurado.
- Un `TOKEN` vigente para las rutas protegidas, con el rol adecuado. El token se obtiene mediante `POST /auth/login` y no debe guardarse en Git ni en este archivo.
- Una base PostgreSQL disponible para los endpoints que leen datos. Si el backend local apunta a la base cloud, configura `DATABASE_URL` en `backend/.env`; si se llama a un backend ya desplegado, la conexión se configura en ese entorno, no en la máquina que ejecuta k6.
- Para `GET /incidents/map`, la instancia necesita PostGIS y la migración espacial aplicada. Un JWT `civic` requiere un perfil ciudadano vinculado.

Ejemplos de lectura:

```sh
BASE_URL=http://localhost:3000 ENDPOINTS=health VUS=1 DURATION_S=2 GAP_S=0 pnpm run perf:baseline
BASE_URL=http://localhost:3000 ENDPOINT=categories MODE=steps pnpm run perf:saturacion
BASE_URL=http://localhost:3000 TOKEN='<jwt>' MODE=map pnpm run perf:stress
```

En PowerShell, define las variables antes del comando y usa `pnpm.cmd`:

```powershell
$env:BASE_URL = 'http://localhost:3000'
$env:TOKEN = '<jwt>'
$env:MODE = 'map'
pnpm.cmd run perf:stress
```

Para `scale.js`, además se necesita un JWT de administración, `FILTER_CIVIC_ID` de un ciudadano con incidencias y un conjunto de más de `PAGE_SIZE` registros (100 por defecto). `DATASET_SIZE` documenta el tamaño preparado; el script no lo cuenta ni lo comprueba. `ORDER` acepta `newest` u `oldest`.

## Pruebas que escriben datos

Usa únicamente una base de pruebas aislada, con permiso para conservar los registros creados. `MODE=create` y `MODE=mixed` insertan incidencias y no las borran; con los valores predeterminados, `mixed` puede crear aproximadamente 6.400. Para un ensayo breve, reduce las tasas y duraciones como en el ejemplo de `backend/perf/README.md`. `MODE=mixed` requiere un JWT ciudadano activo; ese mismo token sirve para crear y consultar el mapa.

Las rutas de escritura de `routes.js` también requieren confirmación en el lanzador o `ALLOW_MUTATIONS=true` al ejecutarse directamente. Sus efectos tampoco se revierten automáticamente.

## Prueba de carga de imágenes en almacenamiento cloud

Tener imágenes ya almacenadas en el bucket no basta para probar `ROUTE=incident_images`: esa ruta sube un archivo de prueba nuevo. Se necesita:

- `S3_BUCKET`, `S3_REGION` y credenciales AWS con permisos apropiados, configurados en el backend. Se pueden proporcionar mediante el perfil AWS o las variables `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` y, si corresponde, `AWS_SESSION_TOKEN`. No incluirlos en Git.
- `TOKEN` de un ciudadano propietario de la incidencia y un `INCIDENT_ID` accesible para ese ciudadano, con menos de ocho fotos.
- `PHOTO_PATH` a un archivo local JPEG, PNG o WebP válido de hasta 5 MiB.
- Ejecutar la comprobación en un entorno de pruebas: la imagen subida y sus referencias quedan persistidas.

CloudFront es opcional: si se configura, deben estar presentes juntas `CLOUDFRONT_DOMAIN`, `CLOUDFRONT_KEY_PAIR_ID` y `CLOUDFRONT_PRIVATE_KEY_BASE64`; si se omite, el backend firma la lectura mediante S3. Las pruebas de mapa, saturación de lecturas y escalabilidad no consultan imágenes ni requieren acceso al bucket. Si se selecciona `incident_detail` y la incidencia tiene fotos, sí se requiere configurar el almacenamiento para generar sus URLs.

## Limitación de este entorno

En esta revisión se ejecutaron build, lint y pruebas unitarias, pero no k6 ni conexiones a los servicios cloud. Antes de medir, verifica acceso de red y credenciales para la base/bucket desde el entorno elegido, y confirma que no se apunta a producción.
