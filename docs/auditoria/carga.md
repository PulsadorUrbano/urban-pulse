# Mediciones locales de auditoría (#282)

- Responsable: Artina (`artina09`), con asistencia de Codex, modelo GPT-6 (variante exacta no expuesta).
- Preparación: 2026-12-20. Estado real y ejecuciones en el [plan](../spec/features/26-12-19-validacion-operacion-auditoria/plan.md).
- Alcance aprobado: [spec](../spec/features/26-12-19-validacion-operacion-auditoria/spec.md). La [integración funcional](pruebas-integradas.md) ya está verificada por separado.

## Ejecutar

Desde `backend/`, con dependencias de ambos servicios y Docker Desktop accesible:

```bash
npm run verify:auditoria-carga -- --humo
```

El humo valida el lanzador, la conectividad de k6 y el informe: dos segundos de calentamiento y tres de medición, manteniendo el volumen inicial. **No acredita los objetivos de rendimiento.** Tras comprobar su salida completa y el cierre, ejecutar:

```bash
npm run verify:auditoria-carga
```

El recorrido completo puede tardar varios minutos: preparación, descarga inicial de `grafana/k6:1.6.1`, calentamiento, medición, reconciliación y cierre. No requiere instalar k6 en Windows. El tag se fija para conservar su formato de resumen `legacy`; el informe guarda también su ID/digest y versión real. No se usan los escenarios generales de `backend/perf/` ni sus datos habituales.

## Carga fija

| Parámetro | Valor |
| --- | --- |
| Preparación | 1.000 incidencias sintéticas `validated`, versión 10 y prioridad low, cada una con ubicación creada en la misma transacción; 10.000 eventos v1 históricos válidos |
| Historia | Alta, validación y ocho prioridades alternas; actores usuario/servicio y fechas dentro de los últimos 30 días UTC |
| Persistencia inicial | Validación de contrato productiva e inserción Prisma real con restricciones e índices, fuera de medición; sin outbox histórica inventada |
| Calentamiento | 30 s, 150 escrituras programadas y cinco VUs; excluido de las métricas evaluadas |
| Producción medida | 120 s, 5 PATCH de prioridad/s: 600 programados sobre incidencias distintas, JWT admin real y transacción/outbox/publicación/consumo reales |
| Lecturas | Cinco VUs totales, rotación fija listado global, filtrado por acción/servicio, página con cursor, detalle e indicadores; pausa de 100 ms por iteración |
| Generador k6 | Contenedor con una CPU y 512 MiB; límites efectivos inspeccionados antes del calentamiento |
| Sonda | Node, reloj monotónico único desde respuesta HTTP confirmada hasta detalle autorizado del UUID esperado; sondeo cada 100 ms tras respuesta, plazo total 30 s, timeout HTTP 3 s |
| Objetivos | Al menos 95 % de confirmadas consultables estrictamente antes de 5 s; p95 de cada ruta estrictamente menor de 500 ms |

Los UUID de la preparación son nuevos por ejecución; distribución, orden de selección, consultas y tasas son fijos. El cursor procede de una página real de la preparación y conserva sus filtros. Se usan índices productivos sin optimizaciones especiales. Las fotos y asignaciones se verifican funcionalmente en #281; este perfil de carga usa cambios de prioridad y la mezcla histórica declarada.

Una tarea que no puede empezar en su intervalo de 200 ms se registra como descartada: no se lanza una ráfaga compensatoria ni se borra del denominador. Cada incidencia recibe una sola escritura durante el ensayo. Se guardan tiempos de escritura, retraso de planificación, confirmación dentro/fuera de ventana, visibilidad, fallos y errores de sondeo por operación, con separación de fases.

La respuesta HTTP es posterior al commit: el retraso observado no mide desde el instante exacto del commit SQL. Incluye la búsqueda SQL del UUID original en outbox y el sondeo HTTP, comparando el detalle con ese cuerpo. No resta relojes de servicios ni utiliza receivedAt para estimar el commit. El timeout no prueba ausencia de commit; la reconciliación posterior consulta todas las filas de outbox, incluidas las de escrituras sin respuesta confirmada.

## Recursos y aislamiento

Se reutiliza `backend/scripts/auditoria/entorno-integrado.mjs`: PostGIS, audit-db y RabbitMQ nuevos, migraciones reales, puertos dinámicos y credenciales exclusivas. No se leen credenciales personales para conectarse. El runner compila ambos servicios y conserva sus límites externos: S3/geocodificación sustituidos, contexto y Observe fuera del ensayo.

Backend, audit-service, productor y sonda comparten un proceso Node del host. El manifiesto registra CPU/modelo y RAM del equipo, recursos de Docker, límites efectivos de cada contenedor, versiones e imágenes/digests, índices, memoria/CPU del proceso Node y límite V8. Una cuota Docker nula significa sin cuota individual, limitada por la VM/host; no se sustituye por una capacidad inventada. Se comparan configuración y recursos antes/después.

Para que k6 en Docker Desktop alcance el backend, **solo este lanzador** escucha en `0.0.0.0` en un puerto efímero; mantiene JWT y permisos reales. No cambia el bind de producción ni el valor por defecto del verificador funcional. k6 usa `host.docker.internal`; en Linux nativo se añade `host-gateway`. El archivo de configuración con el JWT vive exclusivamente en el temporal propio y no se incluye en informes. No se envían resultados a Grafana Cloud.

El contenedor k6 tiene nombre y etiquetas del proyecto aislado. Al finalizar, fallar o cancelar, se espera a las tareas/sondas, se retira k6 y se aplica el cierre comprobado del entorno: aplicaciones/pools/transporte, contenedores/red y temporal propio; se conservan los tres volúmenes. La cancelación por señal no se considera ensayada solo por disponer del manejador.

## Informes y dictamen

Cada ejecución que completa la preparación/manifiesto guarda sus evidencias en `docs/auditoria/resultados-carga/urbanpulse-integrada-.../`: `resultado.json` y `resumen.md`. Fallos anteriores se comunican en terminal; no generan una medición ficticia. El JSON contiene configuración, revisión Git, estado local y SHA-256 de los scripts, recursos, resumen k6 por ruta, todas las muestras numéricas y reconciliación final, sin JWT ni cuerpos de eventos. Los logs extensos no se versionan.

El p95 por ruta incluye todos los intentos iniciados dentro de la ventana medida, también los fallidos, y se acompaña de errores/recuentos y p95 de éxitos separado. El calentamiento no alimenta esas métricas; las solicitudes iniciadas dentro de la ventana pueden terminar durante el plazo de cierre. No se promedia el p95 de las cinco rutas para ocultar una lenta.

- `CUMPLIDO`: escenario completo, 600 confirmadas dentro de ventana sin descartes/errores, lecturas completas, recursos estables, reconciliación íntegra sin pendientes, y ambos objetivos superados.
- `INCUMPLIDO`: recorrido completo válido que incumple un objetivo; conserva el resultado y termina con código no cero.
- `INCOMPLETO`: falta carga, recursos, muestras, integridad o cierre, o se produce un error; no acredita objetivos y termina con código no cero.
- `HUMO_NO_ACREDITA`: recorrido corto correcto; no permite marcar CA5 superado.

Un evento confirmado no observado permanece en el denominador y bloquea el éxito, aunque posteriormente se recupere durante la reconciliación. El resultado solo demuestra este perfil local, con ambos servicios compartiendo recursos del host; no permite inferir capacidad cloud, alta disponibilidad ni latencia de AWS.

## Retirada de información del anfitrión: 2026-12-31

Se retira el campo `procesosHost` de los informes `urbanpulse-integrada-60aea27ddd53` (una aparición) y `urbanpulse-integrada-728e8fb935da` (dos apariciones), incluidos los inventarios anteriores y posteriores al ensayo. El generador deja de ejecutar Get-Process/ps y de guardar nombres o listados de procesos de otras aplicaciones. Se mantienen los recursos agregados (CPU, RAM total/disponible), versiones, límites de contenedores y las medidas del propio proceso Node del ensayo.

Es una retirada de información personal posterior a la medición: no se repite la carga ni se cambian muestras, fechas, recursos restantes, resultados, resúmenes o dictámenes. Los hashes de fuentes siguen identificando los scripts originales de aquellas ejecuciones; no se sustituyen por hashes del generador corregido. El dato retirado sigue en commits anteriores de la rama; integrar esta PR con squash evita incorporarlo a la historia de dev, pero no elimina los commits ya publicados en GitHub. No se reescribe ni se fuerza el historial como parte de esta corrección.

## Resultado verificado: 2026-12-20

Recorrido completo de Artina, proyecto `urbanpulse-integrada-728e8fb935da`: **CUMPLIDO** para este perfil local. Evidencias originales: [resumen](resultados-carga/urbanpulse-integrada-728e8fb935da/resumen.md) y [JSON con recursos y muestras](resultados-carga/urbanpulse-integrada-728e8fb935da/resultado.json). Se comprobaron los hashes de los scripts contra el manifiesto y se recalculó el dictamen desde las muestras antes del ajuste menor de espera descrito más abajo.

- 10.000 eventos iniciales; 150 escrituras de calentamiento excluidas y 600 medidas, todas confirmadas dentro de ventana y observadas, sin descartes ni errores. Tasa lograda: 5 cambios/s.
- 600/600 consultables antes de 5 s; máximo observado 1.358,26 ms. Desde respuesta HTTP confirmada, incluidos lookup y sondeo; no desde el instante exacto del commit.
- 5.345 lecturas medidas, aproximadamente 44,54/s, con cinco VUs y cero errores.

| Ruta | Peticiones | Errores | p95 ms |
| --- | --- | --- | --- |
| Global | 1.068 | 0 | 20 |
| Filtrado | 1.068 | 0 | 20 |
| Cursor | 1.070 | 0 | 22,55 |
| Detalle | 1.069 | 0 | 18 |
| Indicadores | 1.070 | 0 | 34 |

Equipo: Intel i7-1165G7, ocho CPU lógicas, RAM total 8.379.490.304 bytes; Docker 28.4.0, ocho CPU y 3.999.506.432 bytes disponibles para la VM. Node 24.14.0 sin cuota de CPU individual; k6 con una CPU y 512 MiB efectivos. Ambos servicios y sonda comparten proceso host. El JSON registra límites por contenedor, versiones/digests, índices y recursos antes/después, sin cambios de configuración durante el ensayo.

Al terminar la ventana se observaron cinco filas de outbox pendientes; las consultas de recuentos se hacen por separado y no forman una instantánea. La reconciliación posterior confirma 750 originales del ensayo, 10.750 eventos persistidos, cero ausentes/pendientes y cero mensajes listos en las tres colas. Cierre verificado de aplicaciones, pools y transporte, contenedores/red y temporales propios; tres volúmenes conservados. No se interpreta el backlog transitorio de fin de ventana como pérdida ni se omite del informe.

El humo anterior permanece [INCOMPLETO](resultados-carga/urbanpulse-integrada-60aea27ddd53/resumen.md) por el nombre incorrecto de cola en su reconciliación. Sus datos no se mezclan con esta medición. El aviso legacy no afecta al dictamen; se mantiene k6 fijado. El recorrido completo mostró un aviso de espera negativa de aproximadamente 0,31 ms al cruzar el plazo entre dos lecturas del reloj: después se corrige calculando una sola vez el tiempo restante. El caso límite y la cancelación de esa función se comprueban localmente, sin alterar datos, carga, umbrales ni informes originales y sin repetir la carga costosa. No equivale a ensayar cancelación del entorno completo.

APIs contrastadas con documentación oficial: [constant-vus](https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/constant-vus/), [métricas personalizadas](https://grafana.com/docs/k6/latest/using-k6/metrics/create-custom-metrics/) y [handleSummary](https://grafana.com/docs/k6/latest/results-output/end-of-test/custom-summary/). Los cambios de formato de resumen entre versiones obligan a mantener la versión fijada o adaptar explícitamente el parser.
