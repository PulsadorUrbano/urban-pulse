-- Indices experimentales para la comparativa antes/despues de la issue #208.
-- Alineados exactamente con las consultas y ordenaciones de IncidentsService.listarPagina
-- en el monolito: orderBy [{ createdAt: desc|asc }, { id: asc }] y filtros combinados.
-- No altera los indices existentes definidos por Prisma.

CREATE INDEX IF NOT EXISTS "idx_k6_incident_created_desc_id"
  ON "Incident" ("createdAt" DESC, "id" ASC);

CREATE INDEX IF NOT EXISTS "idx_k6_incident_created_asc_id"
  ON "Incident" ("createdAt" ASC, "id" ASC);

CREATE INDEX IF NOT EXISTS "idx_k6_incident_civic_created_desc_id"
  ON "Incident" ("civicId", "createdAt" DESC, "id" ASC);

CREATE INDEX IF NOT EXISTS "idx_k6_incident_status_created_desc_id"
  ON "Incident" ("status", "createdAt" DESC, "id" ASC);

CREATE INDEX IF NOT EXISTS "idx_k6_incident_priority_category_created_desc_id"
  ON "Incident" ("priority", "categoryId", "createdAt" DESC, "id" ASC);

ANALYZE "Incident";
