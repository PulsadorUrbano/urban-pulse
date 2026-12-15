-- Soporte de ciclo de vida CAP 1.2 (Alert, Update, Cancel) preservando historico
ALTER TABLE "weather_warning"
    ADD COLUMN "msg_type" TEXT NOT NULL DEFAULT 'Alert',
    ADD COLUMN "cap_references" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "superseded_at" TIMESTAMPTZ(3),
    ADD COLUMN "superseded_by" TEXT;

CREATE INDEX "weather_warning_msg_type_superseded_at_expires_at_idx"
    ON "weather_warning"("msg_type", "superseded_at", "expires_at");
