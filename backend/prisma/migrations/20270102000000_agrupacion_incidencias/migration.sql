-- Agrupación de incidencias en una principal (#338). Solo añade: las existentes quedan sueltas.
CREATE TYPE "TipoAgrupacion" AS ENUM ('union', 'separacion');

ALTER TABLE "Incident" ADD COLUMN "principalId" UUID;
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_principalId_fkey"
FOREIGN KEY ("principalId") REFERENCES "Incident"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Incident" ADD CONSTRAINT "Incident_principal_distinta_check" CHECK ("principalId" <> id);
CREATE INDEX "Incident_principalId_idx" ON "Incident"("principalId");

CREATE TABLE "grouping_changes" (
    "id" UUID NOT NULL,
    "incident_id" UUID NOT NULL,
    "principal_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" "TipoAgrupacion" NOT NULL,
    "cause" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "grouping_changes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "grouping_changes_motivo_check" CHECK (btrim("cause") <> '')
);

CREATE INDEX "grouping_changes_incident_id_created_at_id_idx" ON "grouping_changes"("incident_id", "created_at", "id");
CREATE INDEX "grouping_changes_principal_id_idx" ON "grouping_changes"("principal_id");
CREATE INDEX "grouping_changes_user_id_idx" ON "grouping_changes"("user_id");

ALTER TABLE "grouping_changes" ADD CONSTRAINT "grouping_changes_incident_id_fkey"
FOREIGN KEY ("incident_id") REFERENCES "Incident"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "grouping_changes" ADD CONSTRAINT "grouping_changes_principal_id_fkey"
FOREIGN KEY ("principal_id") REFERENCES "Incident"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "grouping_changes" ADD CONSTRAINT "grouping_changes_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TRIGGER conservar_agrupaciones BEFORE UPDATE OR DELETE ON "grouping_changes" FOR EACH ROW EXECUTE FUNCTION impedir_alterar_historial();
CREATE TRIGGER conservar_agrupaciones_truncate BEFORE TRUNCATE ON "grouping_changes" FOR EACH STATEMENT EXECUTE FUNCTION impedir_alterar_historial();

-- Solo hay un nivel. El bloqueo de la principal evita que dos uniones simultáneas encadenen grupos.
CREATE FUNCTION comprobar_principal_incidencia() RETURNS trigger AS $$
DECLARE principal_superior UUID;
BEGIN
 SELECT "principalId" INTO principal_superior FROM "Incident" WHERE id = NEW."principalId" FOR SHARE;
 IF principal_superior IS NOT NULL THEN
  RAISE EXCEPTION 'La incidencia principal ya pertenece a otra';
 END IF;
 IF EXISTS (SELECT 1 FROM "Incident" WHERE "principalId" = NEW.id) THEN
  RAISE EXCEPTION 'La incidencia tiene incidencias hijas';
 END IF;
 RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER comprobar_principal BEFORE INSERT OR UPDATE OF "principalId" ON "Incident"
FOR EACH ROW WHEN (NEW."principalId" IS NOT NULL) EXECUTE FUNCTION comprobar_principal_incidencia();
