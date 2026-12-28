# 2026-12-12 — Correcciones de benchmarks k6 tras revisión de PR

- Responsable de desarrollo: AdriUMA (nombre configurado en Git local).
- Asistente: OpenCode.
- Modelo: GPT-6 Luna.

## Contexto y alcance

Se atienden observaciones sobre la conservación de los escenarios clásicos de saturación, la consulta geoespacial de la prueba de pico, el criterio de recuperación y el orden del benchmark de escalabilidad. No se ejecutó carga contra un backend ni se midió un despliegue.

## Decisiones y cambios

- Se conservan `steps`, `constant` y `ramping` en `perf/saturacion.js`, con el comando `pnpm run perf:saturacion`, separados de los modos de pico de `perf/stress.js`.
- `MODE=map` usa el endpoint `GET /incidents/map` del catálogo, con `bbox`, `zoom` y límite configurable. El modo mixto reutiliza el JWT ciudadano para alta y lectura del mapa; no exige `CIVIC_ID`.
- La recuperación exige que la fase normal y la de recuperación cumplan los SLO de p95 y errores, además de volver a un p95 no superior a 1,2 veces la referencia. Se añade una prueba unitaria contra el falso positivo de una referencia normal que ya incumple el SLO.
- `scale.js` envía `order=newest|oldest` en sus consultas, mide `newest` por defecto y registra el orden en el informe y el nombre del artefacto.
- Se actualizan `perf/README.md` y el lanzador para describir la ruta de mapa y el orden medido.

## Archivos principales

- [README de rendimiento](../perf/README.md)
- [Prueba de pico](../perf/stress.js)
- [Escenarios de saturación](../perf/saturacion.js)
- [Benchmark de escalabilidad](../perf/scale.js)
- [Evaluación de recuperación](../perf/lib/evaluar-recuperacion.js)
- [Prueba unitaria de recuperación](../test/perf/evaluar-recuperacion.spec.ts)

## Verificación

- [x] `pnpm.cmd run build`: completado.
- [x] `pnpm.cmd run lint`: completado; mostró dos advertencias en pruebas existentes fuera de los archivos modificados.
- [x] `pnpm.cmd test`: 35 archivos y 485 pruebas completados.
- [x] `pnpm.cmd exec vitest run test/perf/evaluar-recuperacion.spec.ts`: 1 archivo y 3 pruebas completados.
- [x] `node --check` en `saturacion.js`, `stress.js`, `scale.js` y `lib/evaluar-recuperacion.js`.
- [x] `bash -n perf/k6.sh` con Git Bash.
- [x] `git diff --check`: sin errores de whitespace.
- [ ] No se ejecutó k6: no está instalado en este entorno. Tampoco se verificó la consulta contra un backend/PostGIS en ejecución.

## Pendiente

Ejecutar los escenarios k6 en un entorno de pruebas autorizado y aislado, con PostGIS preparado para comprobar el endpoint de mapa y con control de las incidencias persistidas por `MODE=create` o `MODE=mixed`.
