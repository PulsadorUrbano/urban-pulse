-- Relleno incremental hasta un tamano objetivo de la tabla "Incident" para la issue #208.
-- Uso recomendado (se pasa k6.target_size antes de ejecutar este script):
--   { echo "SELECT set_config('k6.target_size', '100000', false);"; cat preparar-dataset.sql; } | psql "$DATABASE_URL" -v ON_ERROR_STOP=1
--
-- Caracteristicas:
--   - Incremental e idempotente hacia arriba: si la tabla ya tiene >= target_size filas no inserta nada.
--   - Inserta en lotes de 10.000 filas con COMMIT por lote (evita consumo excesivo de RAM por el
--     trigger diferido incidencia_con_ubicacion).
--   - Respeta todas las restricciones y triggers del monolito (ubicacion, longitudes de titulo,
--     transiciones e historial). No toca S3 ni IncidentImage.
--   - Las incidencias no pueden borrarse por trigger: para probar un tamano menor (p. ej. 1.000),
--     restaura una snapshot limpia o con menos filas.

DO $$
DECLARE
  v_objetivo bigint;
  v_actual bigint;
  v_pendientes bigint;
  v_lote integer;
  v_tamano_lote CONSTANT integer := 10000;
  v_insertadas bigint := 0;

  v_admin_id uuid;
  v_k6_citizen_id uuid;
  v_citizen_ids uuid[];
  v_citizen_count integer;
  v_category_ids uuid[];
  v_cat_count integer;
BEGIN
  v_objetivo := nullif(current_setting('k6.target_size', true), '')::bigint;
  IF v_objetivo IS NULL OR v_objetivo < 1 THEN
    RAISE EXCEPTION 'Debes configurar k6.target_size con un entero positivo antes de ejecutar preparar-dataset.sql.';
  END IF;

  SELECT count(*) INTO v_actual FROM "Incident";
  IF v_actual >= v_objetivo THEN
    RAISE NOTICE 'La tabla Incident ya tiene % filas (objetivo: %). No se insertan filas adicionales.', v_actual, v_objetivo;
    RETURN;
  END IF;

  SELECT id INTO v_admin_id
  FROM users
  WHERE username = 'k6_admin' AND role = 'admin' AND "isActive" = true
  LIMIT 1;

  IF v_admin_id IS NULL THEN
    SELECT id INTO v_admin_id
    FROM users
    WHERE role IN ('admin', 'administrative') AND "isActive" = true
    ORDER BY created_at ASC
    LIMIT 1;
  END IF;

  SELECT u.id INTO v_k6_citizen_id
  FROM users u
  JOIN citizens c ON c.user_id = u.id
  WHERE u.username = 'k6_citizen' AND u."isActive" = true
  LIMIT 1;

  SELECT array_agg(c.user_id ORDER BY c.user_id)
  INTO v_citizen_ids
  FROM citizens c
  JOIN users u ON u.id = c.user_id
  WHERE u."isActive" = true;

  v_citizen_count := coalesce(array_length(v_citizen_ids, 1), 0);
  IF v_citizen_count = 0 THEN
    RAISE EXCEPTION 'No hay ciudadanos activos en la BD. Ejecuta antes backend/perf/sql/bootstrap-k6.sql.';
  END IF;

  IF v_k6_citizen_id IS NULL THEN
    v_k6_citizen_id := v_citizen_ids[1];
  END IF;
  IF v_admin_id IS NULL THEN
    v_admin_id := v_k6_citizen_id;
  END IF;

  SELECT array_agg(id ORDER BY code ASC)
  INTO v_category_ids
  FROM "Category"
  WHERE "isActive" = true;
  v_cat_count := coalesce(array_length(v_category_ids, 1), 0);

  v_pendientes := v_objetivo - v_actual;
  RAISE NOTICE 'Filas actuales: %. Objetivo: %. Se insertaran % incidencias en lotes de %.',
    v_actual, v_objetivo, v_pendientes, v_tamano_lote;

  DROP TABLE IF EXISTS pg_temp.k6_lote_escala;
  CREATE TEMP TABLE k6_lote_escala (
    id uuid NOT NULL,
    title text NOT NULL,
    description text NOT NULL,
    civic_id uuid NOT NULL,
    category_id uuid,
    status "IncidentStatus" NOT NULL,
    priority "IncidentPriority" NOT NULL,
    created_tz timestamptz NOT NULL,
    latitude double precision NOT NULL,
    longitude double precision NOT NULL
  ) ON COMMIT DELETE ROWS;

  WHILE v_pendientes > 0 LOOP
    v_lote := least(v_pendientes, v_tamano_lote)::integer;

    INSERT INTO k6_lote_escala (
      id, title, description, civic_id, category_id, status, priority, created_tz, latitude, longitude
    )
    WITH base AS (
      SELECT
        g,
        gen_random_uuid() AS id,
        random() AS r_estado,
        random() AS r_prioridad,
        random() AS r_fecha,
        random() AS r_lat,
        random() AS r_lon,
        random() AS r_cat,
        random() AS r_civ
      FROM generate_series(1, v_lote) AS g
    )
    SELECT
      b.id,
      'Incidencia escala #' || (v_actual + v_insertadas + b.g)::text AS title,
      'Registro sintetico generado para pruebas de escalabilidad k6.' AS description,
      CASE
        WHEN b.g % 50 = 0 THEN v_k6_citizen_id
        ELSE v_citizen_ids[1 + floor(b.r_civ * v_citizen_count)::int]
      END AS civic_id,
      CASE
        WHEN v_cat_count > 0 THEN v_category_ids[1 + floor(b.r_cat * v_cat_count)::int]
        ELSE NULL
      END AS category_id,
      (CASE
        WHEN b.r_estado < 0.50 THEN 'reported'
        WHEN b.r_estado < 0.85 THEN 'validated'
        ELSE 'rejected'
      END)::"IncidentStatus" AS status,
      (CASE
        WHEN b.r_prioridad < 0.45 THEN 'low'
        WHEN b.r_prioridad < 0.80 THEN 'medium'
        ELSE 'high'
      END)::"IncidentPriority" AS priority,
      now() - (b.r_fecha * 365.0) * interval '1 day' AS created_tz,
      36.66 + b.r_lat * 0.12 AS latitude,
      -4.50 + b.r_lon * 0.20 AS longitude
    FROM base b;

    INSERT INTO "Incident" (
      id, title, description, "civicId", "categoryId", status, priority, "createdAt"
    )
    SELECT
      id, title, description, civic_id, category_id, status, priority, created_tz AT TIME ZONE 'UTC'
    FROM k6_lote_escala;

    INSERT INTO "IncidentLocation" ("incidentId", latitude, longitude, accuracy, "createdAt")
    SELECT
      id, latitude, longitude, 12.0, created_tz AT TIME ZONE 'UTC'
    FROM k6_lote_escala;

    INSERT INTO status_changes (id, incident_id, user_id, new_status, cause, created_at)
    SELECT
      gen_random_uuid(), id, civic_id, 'reported'::"IncidentStatus", 'Registro de incidencia', created_tz
    FROM k6_lote_escala;

    INSERT INTO status_changes (id, incident_id, user_id, new_status, cause, created_at)
    SELECT
      gen_random_uuid(),
      id,
      v_admin_id,
      status,
      CASE WHEN status = 'validated' THEN 'Validada en carga de escala'
           ELSE 'Rechazada en carga de escala' END,
      least(created_tz + interval '1 hour', now())
    FROM k6_lote_escala
    WHERE status <> 'reported';

    COMMIT;

    v_insertadas := v_insertadas + v_lote;
    v_pendientes := v_pendientes - v_lote;
    RAISE NOTICE 'Progreso dataset escala: % / % filas insertadas (total estimado: %).',
      v_insertadas, (v_objetivo - v_actual), (v_actual + v_insertadas);
  END LOOP;

  DROP TABLE IF EXISTS pg_temp.k6_lote_escala;
END $$;

ANALYZE "Incident";
ANALYZE "IncidentLocation";
ANALYZE status_changes;
