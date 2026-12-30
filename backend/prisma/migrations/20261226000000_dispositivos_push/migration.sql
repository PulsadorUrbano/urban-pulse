-- Tokens push de los móviles de la ciudadanía. Solo añade una tabla.
CREATE TABLE "push_devices" (
    "token" VARCHAR(255) NOT NULL,
    "citizen_id" UUID NOT NULL,
    "registered_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_devices_pkey" PRIMARY KEY ("token")
);

CREATE INDEX "push_devices_citizen_id_idx" ON "push_devices"("citizen_id");

ALTER TABLE "push_devices" ADD CONSTRAINT "push_devices_citizen_id_fkey"
FOREIGN KEY ("citizen_id") REFERENCES "citizens"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
