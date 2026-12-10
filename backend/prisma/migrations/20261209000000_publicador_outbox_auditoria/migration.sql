BEGIN;

ALTER TABLE "audit_outbox"
  ADD COLUMN "intentosPublicacion" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "proximoIntentoPublicacion" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "tokenPublicacion" UUID,
  ADD COLUMN "reservaPublicacionHasta" TIMESTAMPTZ(3),
  ADD COLUMN "ultimoErrorPublicacion" VARCHAR(40),
  ADD CONSTRAINT "audit_outbox_intentos_check" CHECK ("intentosPublicacion" >= 0),
  ADD CONSTRAINT "audit_outbox_reserva_check" CHECK (
    ("tokenPublicacion" IS NULL) = ("reservaPublicacionHasta" IS NULL)
  );

CREATE INDEX "audit_outbox_pendientes_publicacion_idx"
  ON "audit_outbox"("fechaPublicacion", "proximoIntentoPublicacion", "fechaCreacion", "id");

COMMIT;
