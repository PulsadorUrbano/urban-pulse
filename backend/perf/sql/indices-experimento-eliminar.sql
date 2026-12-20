-- Elimina unicamente los indices experimentales creados por indices-experimento-crear.sql.
-- Conserva intactos todos los indices originales de las migraciones de Prisma.

DROP INDEX IF EXISTS "idx_k6_incident_created_desc_id";
DROP INDEX IF EXISTS "idx_k6_incident_created_asc_id";
DROP INDEX IF EXISTS "idx_k6_incident_civic_created_desc_id";
DROP INDEX IF EXISTS "idx_k6_incident_status_created_desc_id";
DROP INDEX IF EXISTS "idx_k6_incident_priority_category_created_desc_id";

ANALYZE "Incident";
