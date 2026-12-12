# Título de la PR

`feat: normalizar direcciones de incidencias desde coordenadas`

## Descripción

### Resumen

Al crear una incidencia sin dirección manual, el backend obtiene una dirección desde sus coordenadas mediante geocodificación inversa con Nominatim y la guarda usando el modelo `Address` existente.

### Cambios de esta revisión

- La dirección manual conserva prioridad.
- La espera en cola se limita a un segundo. Si vence, la consulta se descarta y no se ejecuta después.
- El timeout cubre tanto la petición como la lectura del cuerpo JSON.
- Ante timeout, fallo del proveedor o respuesta incompleta, la incidencia se crea con `location.address: null`.
- Se corrige el `User-Agent` de Nominatim en el valor predeterminado y en ambos ejemplos de entorno.
- La especificación y el plan están juntos en `backend/docs/spec/features/26-11-22-geocodificar-direcciones-incidencias/`.
- Se ha integrado la punta de `dev` y resuelto el conflicto en el servicio, módulo y pruebas de incidencias.

### Compatibilidad y alcance

- No cambia la forma de la petición ni se añaden campos o rutas HTTP.
- No se añaden columnas ni migraciones.
- No hay cambios netos de este feature en `frontend-mobile/` ni `frontend-web/` al comparar con `dev`.
- La petición al proveedor envía únicamente las coordenadas, no el título, descripción, token ni identidad.

### Verificación

- `pnpm.cmd test`: 564 pruebas correctas en 39 archivos.
- `pnpm.cmd run build`: correcto.
- `pnpm.cmd run lint`: sin errores; quedan dos advertencias preexistentes en pruebas de seed y autenticación.
- Prettier y `git diff --check`: correctos.
- No se hicieron peticiones reales a Nominatim durante las pruebas.

### Coordinación pendiente

- [ ] Confirmar en la revisión que se ha comentado con el equipo el envío de coordenadas a Nominatim y que se acepta este tratamiento.

La aplicación de producción debe respetar la política de uso de Nominatim. La limitación y la caché son por proceso; varias réplicas requieren un limitador compartido o un proveedor/servicio propio.

Closes #210
