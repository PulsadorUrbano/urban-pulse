-- Bootstrap idempotente de cuentas e incidencias fijas para las pruebas k6 del monolito.
-- Seguro para reejecutarse multiples veces en un entorno controlado: repara roles,
-- estado activo, contrasenas, vinculo ciudadano y ubicaciones sin borrar incidencias
-- ni alterar tablas inmutables de historial. No realiza ninguna operacion sobre S3.

BEGIN;

DO $$
DECLARE
  c_admin_id CONSTANT uuid := 'a6000000-0000-4000-8000-000000000001';
  c_citizen_id CONSTANT uuid := 'a6000000-0000-4000-8000-000000000002';
  c_admin_user CONSTANT text := 'k6_admin';
  c_admin_email CONSTANT text := 'k6_admin@urbanpulse.perf';
  c_citizen_user CONSTANT text := 'k6_citizen';
  c_citizen_email CONSTANT text := 'k6_citizen@urbanpulse.perf';
  -- Hash bcrypt (coste 10) de: K6PerfPass123!
  c_password_hash CONSTANT text := '$2b$10$CF41VabJppfgkU4ZYKJJmOiwJGmu4e9ojBuBJROhbORlm7SekWbbO';

  v_admin_id uuid;
  v_citizen_id uuid;
  v_category_ids uuid[];
  v_cat_count integer;
  v_inc_id uuid;
  v_cat_id uuid;
  v_status "IncidentStatus";
  v_priority "IncidentPriority";
  v_created_tz timestamptz;
  v_created_utc timestamp;
  v_lat double precision;
  v_lon double precision;
  i integer;
BEGIN
  -- 1. Asegurar o reparar usuario administrador fijo (k6_admin).
  SELECT id INTO v_admin_id
  FROM users
  WHERE id = c_admin_id
     OR username = c_admin_user
     OR email = c_admin_email
  ORDER BY (id = c_admin_id) DESC, created_at ASC
  LIMIT 1;

  IF v_admin_id IS NULL THEN
    INSERT INTO users (id, username, email, password, role, "isActive")
    VALUES (c_admin_id, c_admin_user, c_admin_email, c_password_hash, 'admin', true);
    v_admin_id := c_admin_id;
  ELSE
    UPDATE users
    SET username = 'k6_admin_dup_' || substr(replace(id::text, '-', ''), 1, 8)
    WHERE id <> v_admin_id AND username = c_admin_user;

    UPDATE users
    SET email = 'k6_admin_dup_' || substr(replace(id::text, '-', ''), 1, 8) || '@urbanpulse.perf'
    WHERE id <> v_admin_id AND email = c_admin_email;

    UPDATE users
    SET username = c_admin_user,
        email = c_admin_email,
        password = c_password_hash,
        role = 'admin',
        "isActive" = true
    WHERE id = v_admin_id;
  END IF;

  -- 2. Asegurar o reparar usuario ciudadano fijo (k6_citizen) y su perfil en citizens.
  SELECT id INTO v_citizen_id
  FROM users
  WHERE id = c_citizen_id
     OR username = c_citizen_user
     OR email = c_citizen_email
  ORDER BY (id = c_citizen_id) DESC, created_at ASC
  LIMIT 1;

  IF v_citizen_id IS NULL THEN
    INSERT INTO users (id, username, email, password, role, "isActive")
    VALUES (c_citizen_id, c_citizen_user, c_citizen_email, c_password_hash, 'civic', true);
    v_citizen_id := c_citizen_id;
  ELSE
    UPDATE users
    SET username = 'k6_citizen_dup_' || substr(replace(id::text, '-', ''), 1, 8)
    WHERE id <> v_citizen_id AND username = c_citizen_user;

    UPDATE users
    SET email = 'k6_citizen_dup_' || substr(replace(id::text, '-', ''), 1, 8) || '@urbanpulse.perf'
    WHERE id <> v_citizen_id AND email = c_citizen_email;

    UPDATE users
    SET username = c_citizen_user,
        email = c_citizen_email,
        password = c_password_hash,
        role = 'civic',
        "isActive" = true
    WHERE id = v_citizen_id;
  END IF;

  INSERT INTO citizens (user_id, phone)
  VALUES (v_citizen_id, NULL)
  ON CONFLICT (user_id) DO NOTHING;

  -- 3. Cargar categorias activas para asignar a las incidencias fijas si existen.
  SELECT array_agg(id ORDER BY code ASC)
  INTO v_category_ids
  FROM "Category"
  WHERE "isActive" = true;

  v_cat_count := coalesce(array_length(v_category_ids, 1), 0);

  -- 4. Asegurar 25 incidencias fijas de k6_citizen (IDs ...0101 a ...0125) con ubicacion
  --    dentro de Malaga y trazabilidad coherente con las restricciones del monolito.
  FOR i IN 1..25 LOOP
    v_inc_id := ('a6000000-0000-4000-8000-0000000001' || lpad(i::text, 2, '0'))::uuid;
    IF v_cat_count > 0 THEN
      v_cat_id := v_category_ids[1 + ((i - 1) % v_cat_count)];
    ELSE
      v_cat_id := NULL;
    END IF;

    v_status := CASE WHEN i <= 15 THEN 'reported'::"IncidentStatus"
                     ELSE 'validated'::"IncidentStatus" END;
    v_priority := (ARRAY['low', 'medium', 'high'])[1 + ((i - 1) % 3)]::"IncidentPriority";
    v_created_tz := now() - ((i * 2) || ' days')::interval;
    v_created_utc := v_created_tz AT TIME ZONE 'UTC';
    v_lat := 36.685 + (((i - 1) % 5) * 0.015);
    v_lon := -4.465 + (((i - 1) / 5) * 0.025);

    IF NOT EXISTS (SELECT 1 FROM "Incident" WHERE id = v_inc_id) THEN
      INSERT INTO "Incident" (
        id, title, description, "civicId", "categoryId", status, priority, "createdAt"
      )
      VALUES (
        v_inc_id,
        'Incidencia fija k6 #' || lpad(i::text, 2, '0'),
        'Incidencia fija idempotente para pruebas de rendimiento k6.',
        v_citizen_id,
        v_cat_id,
        v_status,
        v_priority,
        v_created_utc
      );

      INSERT INTO "IncidentLocation" ("incidentId", latitude, longitude, accuracy, "createdAt")
      VALUES (v_inc_id, v_lat, v_lon, 10.0, v_created_utc);

      INSERT INTO status_changes (id, incident_id, user_id, new_status, cause, created_at)
      VALUES (
        gen_random_uuid(),
        v_inc_id,
        v_citizen_id,
        'reported',
        'Registro de incidencia',
        v_created_tz
      );

      IF v_status = 'validated' THEN
        INSERT INTO status_changes (id, incident_id, user_id, new_status, cause, created_at)
        VALUES (
          gen_random_uuid(),
          v_inc_id,
          v_admin_id,
          'validated',
          'Validacion inicial de prueba k6',
          v_created_tz + interval '1 hour'
        );
      END IF;
    ELSE
      -- Reparar campos mutables sin forzar transiciones de estado prohibidas por trigger.
      UPDATE "Incident"
      SET "civicId" = v_citizen_id,
          "categoryId" = coalesce("categoryId", v_cat_id)
      WHERE id = v_inc_id;

      INSERT INTO "IncidentLocation" ("incidentId", latitude, longitude, accuracy, "createdAt")
      VALUES (v_inc_id, v_lat, v_lon, 10.0, v_created_utc)
      ON CONFLICT ("incidentId") DO UPDATE
      SET latitude = EXCLUDED.latitude,
          longitude = EXCLUDED.longitude,
          accuracy = EXCLUDED.accuracy;

      INSERT INTO status_changes (id, incident_id, user_id, new_status, cause, created_at)
      SELECT gen_random_uuid(), v_inc_id, v_citizen_id, 'reported', 'Registro de incidencia', v_created_tz
      WHERE NOT EXISTS (
        SELECT 1 FROM status_changes WHERE incident_id = v_inc_id
      );
    END IF;
  END LOOP;

  RAISE NOTICE 'Bootstrap k6 completado: admin=% (%), citizen=% (%)',
    c_admin_user, v_admin_id, c_citizen_user, v_citizen_id;
END $$;

COMMIT;
