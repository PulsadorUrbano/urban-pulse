BEGIN;

CREATE SCHEMA IF NOT EXISTS "public";

CREATE TYPE "AccionAuditoria" AS ENUM (
  'incident.created', 'incident.status_changed', 'incident.priority_changed',
  'incident.assignment_changed', 'incident.images_added'
);
CREATE TYPE "TipoActor" AS ENUM ('user', 'service');

CREATE TABLE "audit_events" (
  "event_id" UUID NOT NULL,
  "schema_version" INTEGER NOT NULL,
  "incident_id" UUID NOT NULL,
  "incident_version" BIGINT NOT NULL,
  "action" "AccionAuditoria" NOT NULL,
  "actor_type" "TipoActor" NOT NULL,
  "actor_id" VARCHAR(64) NOT NULL,
  "actor_role" VARCHAR(32),
  "occurred_at" TIMESTAMPTZ(3) NOT NULL,
  "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "correlation_id" UUID NOT NULL,
  "reason_text" VARCHAR(1000),
  "reason_truncated" BOOLEAN NOT NULL DEFAULT false,
  "changes" JSONB NOT NULL,
  CONSTRAINT "audit_events_pkey" PRIMARY KEY ("event_id"),
  CONSTRAINT "audit_events_schema_version_check" CHECK ("schema_version" = 1),
  CONSTRAINT "audit_events_incident_version_check" CHECK ("incident_version" BETWEEN 1 AND 9007199254740991),
  CONSTRAINT "audit_events_actor_check" CHECK (
    ("actor_type" = 'user'
      AND "actor_id" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND "actor_role" IS NOT NULL
      AND "actor_role" IN ('civic','admin','administrative','department','team','technician','analyst'))
    OR ("actor_type" = 'service' AND "actor_id" = 'backend.priority' AND "actor_role" IS NULL
      AND "action" = 'incident.priority_changed')
  ),
  CONSTRAINT "audit_events_reason_check" CHECK (
    ("reason_text" IS NULL AND NOT "reason_truncated")
    OR ("reason_text" IS NOT NULL AND length(btrim("reason_text")) > 0)
  ),
  CONSTRAINT "audit_events_reason_action_check" CHECK (
    ("action" IN ('incident.created','incident.images_added') AND "reason_text" IS NULL)
    OR ("action" IN ('incident.status_changed','incident.priority_changed') AND "reason_text" IS NOT NULL)
    OR "action" = 'incident.assignment_changed'
  ),
  CONSTRAINT "audit_events_changes_check" CHECK (jsonb_typeof("changes") = 'object')
);

CREATE UNIQUE INDEX "audit_events_incident_version_key" ON "audit_events"("incident_id", "incident_version");
CREATE INDEX "audit_events_time_idx" ON "audit_events"("occurred_at" DESC, "event_id" DESC);
CREATE INDEX "audit_events_incident_time_idx" ON "audit_events"("incident_id", "occurred_at" DESC, "event_id" DESC);
CREATE INDEX "audit_events_actor_time_idx" ON "audit_events"("actor_type", "actor_id", "occurred_at" DESC, "event_id" DESC);
CREATE INDEX "audit_events_action_time_idx" ON "audit_events"("action", "occurred_at" DESC, "event_id" DESC);

-- Historial de solo adición; las copias/restauraciones requieren administración de la base.
CREATE FUNCTION impedir_modificacion_auditoria() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'El historial de auditoría es de solo adición' USING ERRCODE = '55000';
END;
$$;
CREATE TRIGGER audit_events_append_only
  BEFORE UPDATE OR DELETE OR TRUNCATE ON "audit_events"
  FOR EACH STATEMENT EXECUTE FUNCTION impedir_modificacion_auditoria();

COMMIT;
