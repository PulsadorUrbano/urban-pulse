-- Extensiones requeridas para geometrias EPSG:4326 y UUID
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Catalogo de fuentes de datos externas
CREATE TABLE "data_source" (
    "source_key" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "dataset_url" TEXT NOT NULL,
    "attribution" TEXT NOT NULL,
    "license" TEXT NOT NULL,
    "refresh_interval_seconds" INTEGER,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "last_status" TEXT,
    "last_success_at" TIMESTAMPTZ(3),
    "last_data_as_of" TIMESTAMPTZ(3),
    "last_content_hash" TEXT,
    "last_error" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "data_source_pkey" PRIMARY KEY ("source_key")
);

-- 2. Historial de ejecuciones de ingesta
CREATE TABLE "ingestion_run" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "source_key" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),
    "duration_ms" INTEGER,
    "http_status" INTEGER,
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "content_hash" TEXT,
    "records_read" INTEGER NOT NULL DEFAULT 0,
    "records_written" INTEGER NOT NULL DEFAULT 0,
    "data_as_of" TIMESTAMPTZ(3),
    "error_message" TEXT,

    CONSTRAINT "ingestion_run_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ingestion_run_source_key_fkey" FOREIGN KEY ("source_key")
        REFERENCES "data_source"("source_key") ON DELETE CASCADE ON UPDATE CASCADE
);

-- 3. Cartografia de barrios de Malaga (MultiPolygon 2D EPSG:4326)
CREATE TABLE "neighbourhood" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "district_code" TEXT,
    "district_name" TEXT,
    "geom" geometry(MultiPolygon, 4326) NOT NULL,
    "data_as_of" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "neighbourhood_pkey" PRIMARY KEY ("code")
);

-- 4. Estadisticas agregadas de poblacion por barrio (sin microdatos personales)
CREATE TABLE "population_stat" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "neighbourhood_code" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "total_population" INTEGER NOT NULL,
    "men_population" INTEGER,
    "women_population" INTEGER,
    "data_as_of" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "population_stat_pkey" PRIMARY KEY ("id")
);

-- 5. Activos urbanos puntuales (contenedores y fuentes de agua potable)
CREATE TABLE "urban_feature" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "source_key" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "feature_type" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "name" TEXT,
    "address" TEXT,
    "properties" JSONB,
    "geom" geometry(Point, 4326) NOT NULL,
    "data_as_of" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "urban_feature_pkey" PRIMARY KEY ("id")
);

-- 6. Cortes y afectaciones de trafico en via publica
CREATE TABLE "traffic_restriction" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "external_id" TEXT NOT NULL,
    "title" TEXT,
    "restriction_type" TEXT,
    "affectation" TEXT,
    "street" TEXT,
    "schedule" TEXT,
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "geom" geometry(Geometry, 4326) NOT NULL,
    "properties" JSONB,
    "data_as_of" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "traffic_restriction_pkey" PRIMARY KEY ("id")
);

-- 7. Historico de observacion meteorologica AEMET (estacion 6155A)
CREATE TABLE "weather_observation" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "station_id" TEXT NOT NULL,
    "station_name" TEXT,
    "observed_at" TIMESTAMPTZ(3) NOT NULL,
    "temperature_c" DOUBLE PRECISION,
    "min_temperature_c" DOUBLE PRECISION,
    "max_temperature_c" DOUBLE PRECISION,
    "humidity_pct" DOUBLE PRECISION,
    "precipitation_mm" DOUBLE PRECISION,
    "wind_speed_kmh" DOUBLE PRECISION,
    "wind_gust_kmh" DOUBLE PRECISION,
    "wind_direction_deg" DOUBLE PRECISION,
    "pressure_hpa" DOUBLE PRECISION,
    "raw_payload" JSONB,
    "ingested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "weather_observation_pkey" PRIMARY KEY ("id")
);

-- 8. Historico de prediccion horaria municipal AEMET (municipio 29067)
CREATE TABLE "weather_forecast" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "municipality_code" TEXT NOT NULL,
    "municipality_name" TEXT,
    "issued_at" TIMESTAMPTZ(3) NOT NULL,
    "valid_from" TIMESTAMPTZ(3) NOT NULL,
    "valid_to" TIMESTAMPTZ(3) NOT NULL,
    "temperature_c" DOUBLE PRECISION,
    "feels_like_c" DOUBLE PRECISION,
    "humidity_pct" DOUBLE PRECISION,
    "precipitation_mm" DOUBLE PRECISION,
    "precipitation_prob_pct" DOUBLE PRECISION,
    "wind_speed_kmh" DOUBLE PRECISION,
    "wind_direction" TEXT,
    "sky_state_code" TEXT,
    "sky_state_description" TEXT,
    "raw_payload" JSONB,
    "ingested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "weather_forecast_pkey" PRIMARY KEY ("id")
);

-- 9. Historico de avisos meteorologicos CAP 1.2 AEMET (area 61, filtrado a Malaga)
CREATE TABLE "weather_warning" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "cap_identifier" TEXT NOT NULL,
    "area_code" TEXT NOT NULL,
    "area_name" TEXT,
    "event" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "urgency" TEXT,
    "certainty" TEXT,
    "level" TEXT,
    "headline" TEXT,
    "description" TEXT,
    "sent_at" TIMESTAMPTZ(3) NOT NULL,
    "effective_at" TIMESTAMPTZ(3),
    "onset_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "geom" geometry(MultiPolygon, 4326),
    "raw_payload" JSONB,
    "ingested_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "weather_warning_pkey" PRIMARY KEY ("id")
);

-- Restricciones de unicidad
CREATE UNIQUE INDEX "population_stat_neighbourhood_code_year_key"
    ON "population_stat"("neighbourhood_code", "year");
CREATE UNIQUE INDEX "urban_feature_source_key_external_id_key"
    ON "urban_feature"("source_key", "external_id");
CREATE UNIQUE INDEX "traffic_restriction_external_id_key"
    ON "traffic_restriction"("external_id");
CREATE UNIQUE INDEX "weather_observation_station_id_observed_at_key"
    ON "weather_observation"("station_id", "observed_at");
CREATE UNIQUE INDEX "weather_forecast_municipality_code_issued_at_valid_from_key"
    ON "weather_forecast"("municipality_code", "issued_at", "valid_from");
CREATE UNIQUE INDEX "weather_warning_cap_identifier_area_code_key"
    ON "weather_warning"("cap_identifier", "area_code");

-- Indices espaciales GiST (EPSG:4326)
CREATE INDEX "neighbourhood_geom_gix"
    ON "neighbourhood" USING GIST ("geom");
CREATE INDEX "urban_feature_geom_gix"
    ON "urban_feature" USING GIST ("geom");
CREATE INDEX "traffic_restriction_geom_gix"
    ON "traffic_restriction" USING GIST ("geom");
CREATE INDEX "weather_warning_geom_gix"
    ON "weather_warning" USING GIST ("geom");

-- Indices temporales y de consulta
CREATE INDEX "ingestion_run_source_key_started_at_idx"
    ON "ingestion_run"("source_key", "started_at" DESC);
CREATE INDEX "ingestion_run_started_at_idx"
    ON "ingestion_run"("started_at" DESC);
CREATE INDEX "population_stat_neighbourhood_code_year_idx"
    ON "population_stat"("neighbourhood_code", "year" DESC);
CREATE INDEX "urban_feature_source_key_idx"
    ON "urban_feature"("source_key");
CREATE INDEX "urban_feature_feature_type_idx"
    ON "urban_feature"("feature_type");
CREATE INDEX "traffic_restriction_starts_at_ends_at_idx"
    ON "traffic_restriction"("starts_at", "ends_at");
CREATE INDEX "weather_observation_station_id_observed_at_idx"
    ON "weather_observation"("station_id", "observed_at" DESC);
CREATE INDEX "weather_forecast_municipality_code_valid_from_valid_to_idx"
    ON "weather_forecast"("municipality_code", "valid_from", "valid_to");
CREATE INDEX "weather_forecast_issued_at_idx"
    ON "weather_forecast"("issued_at" DESC);
CREATE INDEX "weather_warning_onset_at_expires_at_idx"
    ON "weather_warning"("onset_at", "expires_at");
CREATE INDEX "weather_warning_expires_at_idx"
    ON "weather_warning"("expires_at" DESC);

-- Semilla inicial del catalogo de fuentes externas
INSERT INTO "data_source" (
    "source_key",
    "provider",
    "name",
    "dataset_url",
    "attribution",
    "license",
    "refresh_interval_seconds",
    "enabled"
) VALUES
(
    'malaga_neighbourhoods',
    'malaga_open_data',
    'Cartografia de barrios de Malaga',
    'https://datosabiertos.malaga.eu/recursos/urbanismoEInfraestructura/planimetria/callejero/da_cartografiaBarrio-4326.geojson',
    'Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0)',
    'CC BY 4.0',
    604800,
    true
),
(
    'malaga_population',
    'malaga_open_data',
    'Padron municipal de habitantes por barrios de Malaga',
    'https://datosabiertos.malaga.eu/recursos/demografia/padron/2021/padronbarrios.csv',
    'Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0)',
    'CC BY 4.0',
    NULL,
    true
),
(
    'malaga_traffic_restrictions',
    'malaga_open_data',
    'Cortes de trafico de Malaga',
    'https://datosabiertos.malaga.eu/recursos/transporte/trafico/da_cortesTrafico-4326.geojson',
    'Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0)',
    'CC BY 4.0',
    86400,
    true
),
(
    'malaga_containers_rsu',
    'malaga_open_data',
    'Contenedores de residuos solidos urbanos (RSU)',
    'https://datosabiertos.malaga.eu/recursos/ambiente/limasa/da_rsu-4326.geojson',
    'Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0)',
    'CC BY 4.0',
    86400,
    true
),
(
    'malaga_containers_packaging',
    'malaga_open_data',
    'Contenedores de envases y plasticos',
    'https://datosabiertos.malaga.eu/recursos/ambiente/limasa/da_envases-4326.geojson',
    'Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0)',
    'CC BY 4.0',
    86400,
    true
),
(
    'malaga_containers_paper',
    'malaga_open_data',
    'Contenedores de papel y carton',
    'https://datosabiertos.malaga.eu/recursos/ambiente/limasa/da_papelCarton-4326.geojson',
    'Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0)',
    'CC BY 4.0',
    86400,
    true
),
(
    'malaga_containers_glass',
    'malaga_open_data',
    'Contenedores de vidrio',
    'https://datosabiertos.malaga.eu/recursos/ambiente/contenedores/da_amb_contenedoresvidrio-4326.geojson',
    'Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0)',
    'CC BY 4.0',
    86400,
    true
),
(
    'malaga_drinking_fountains',
    'malaga_open_data',
    'Fuentes de agua potable de Malaga',
    'https://datosabiertos.malaga.eu/recursos/ambiente/fuentesaguapotable/da_medioAmbiente_fuentes-4326.geojson',
    'Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0)',
    'CC BY 4.0',
    604800,
    true
),
(
    'aemet_observation',
    'aemet',
    'Observacion meteorologica convencional AEMET (estacion 6155A)',
    'https://opendata.aemet.es/opendata/api/observacion/convencional/datos/estacion/6155A',
    'Agencia Estatal de Meteorología (AEMET) - AEMET OpenData',
    'Nota legal AEMET OpenData',
    3600,
    true
),
(
    'aemet_forecast',
    'aemet',
    'Prediccion horaria municipal AEMET (Malaga 29067)',
    'https://opendata.aemet.es/opendata/api/prediccion/especifica/municipio/horaria/29067',
    'Agencia Estatal de Meteorología (AEMET) - AEMET OpenData',
    'Nota legal AEMET OpenData',
    21600,
    true
),
(
    'aemet_warning',
    'aemet',
    'Avisos meteorologicos CAP 1.2 AEMET (area 61 - Malaga)',
    'https://opendata.aemet.es/opendata/api/avisos_cap/ultimoelaborado/area/61',
    'Agencia Estatal de Meteorología (AEMET) - AEMET OpenData',
    'Nota legal AEMET OpenData',
    1800,
    true
)
ON CONFLICT ("source_key") DO NOTHING;
