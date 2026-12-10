BEGIN;

ALTER TABLE "Incident" ADD COLUMN "versionAuditoria" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_versionAuditoria_check"
  CHECK ("versionAuditoria" BETWEEN 0 AND 9007199254740991);

CREATE TABLE "audit_outbox" (
  "id" UUID NOT NULL,
  "incidenciaId" UUID NOT NULL,
  "versionIncidencia" BIGINT NOT NULL,
  "evento" JSONB NOT NULL,
  "fechaCreacion" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "fechaPublicacion" TIMESTAMPTZ(3),
  CONSTRAINT "audit_outbox_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "audit_outbox_version_check"
    CHECK ("versionIncidencia" BETWEEN 1 AND 9007199254740991),
  CONSTRAINT "audit_outbox_cuerpo_check" CHECK ((
    jsonb_typeof("evento") = 'object'
    AND "evento" ?& ARRAY['eventId', 'incidentId', 'incidentVersion', 'schemaVersion']
    AND "evento"->>'eventId' = "id"::text
    AND "evento"->>'incidentId' = "incidenciaId"::text
    AND "evento"->'incidentVersion' = to_jsonb("versionIncidencia")
    AND "evento"->'schemaVersion' = '1'::jsonb
  ) IS TRUE)
);

CREATE UNIQUE INDEX "audit_outbox_incidenciaId_versionIncidencia_key"
  ON "audit_outbox"("incidenciaId", "versionIncidencia");
CREATE INDEX "audit_outbox_fechaPublicacion_fechaCreacion_id_idx"
  ON "audit_outbox"("fechaPublicacion", "fechaCreacion", "id");

COMMIT;
