# GET /incidents/:id/children - Hijas de una principal

- Fecha de revisión: 2027-01-02.
- Estado: implementado en la rama de #337, pendiente de integrar. Verificado por HTTP con JWT y PostgreSQL reales.
- Acceso: `Authorization: Bearer <JWT>` y personal municipal con la principal en su ámbito. La ciudadanía recibe 403.
- Finalidad: mostrar las incidencias agrupadas al abrir la principal. Funciona aunque la agrupación esté desactivada.

## Parámetros

- `limit`: opcional, de 1 a 100; 20 por defecto.
- `cursor`: opcional, el `nextCursor` de la página anterior.

## Respuesta 200

```json
{
  "items": [{
    "id": "00000000-0000-4000-8000-000000000002",
    "title": "Farola apagada",
    "status": "validated",
    "priority": "medium",
    "categoryId": null,
    "principalId": "00000000-0000-4000-8000-000000000001",
    "createdAt": "2026-12-30T10:00:00.000Z",
    "version": 3,
    "urbanContext": null
  }],
  "limit": 20,
  "nextCursor": null
}
```

`urbanContext` es el contexto guardado al crear la incidencia (`weather`, `traffic`, `mobility`, `environment` y `demography`, cada uno anulable) o null. No se consulta ningún servicio externo.

Orden por `id`. Sin hijas, `items` es una lista vacía. No incluye autor, descripción ni fotos: cada hija se abre con `GET /incidents/:id`.

## Errores

- 400: identificador o parámetros no válidos.
- 401 y 403: sin autenticar o sin permiso.
- 404: la principal no existe o está fuera de su ámbito.
- 503: PostgreSQL no está disponible.

## Referencias

- [Controlador](../../../../src/incidents/controllers/agrupacion.controller.ts), [pipe](../../../../src/incidents/pipes/agrupacion.pipe.ts) y [servicio](../../../../src/incidents/services/agrupacion.service.ts).
- [Verificación](../../../../scripts/verificar-api-agrupacion.mjs).
- [Especificación](../../../../../docs/spec/features/27-01-01-unificacion-reportes/spec.md).
