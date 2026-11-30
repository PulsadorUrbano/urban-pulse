BEGIN;
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE INDEX "IncidentLocation_mapa_gist_idx" ON "IncidentLocation"
USING GIST (ST_SetSRID(ST_MakePoint(longitude, latitude), 4326));
COMMIT;
