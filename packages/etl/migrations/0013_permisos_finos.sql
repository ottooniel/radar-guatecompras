-- Permisos finos para radar_web. Idempotente. No da LOGIN ni contraseña.
-- Nadie más que el dueño (postgres, el ETL) crea objetos en public.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM radar_web;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE CREATE ON SCHEMA public FROM anon, authenticated;
  END IF;
END $$;

-- La web llama unaccent(...) sin esquema. En local y en CI la extensión queda
-- en public; en Supabase puede estar en extensions. radar_web necesita USAGE en
-- ese esquema, EXECUTE en sus funciones y el esquema en su search_path: sin
-- eso, la búsqueda falla en producción.
-- El search_path va con IN DATABASE porque la extensión es de cada base (y así
-- las bases de prueba no se pisan entre sí).
DO $$
DECLARE
  esquema text;
  funcion record;
  intento int := 0;
BEGIN
  SELECT n.nspname INTO esquema
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE p.proname = 'unaccent'
    AND p.pronargs = 1
    AND p.proargtypes[0] = 'text'::regtype;
  IF esquema IS NULL THEN
    RAISE EXCEPTION 'No existe unaccent(text): corre la migración 0002';
  END IF;

  IF esquema <> 'public' THEN
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO radar_web', esquema);
  END IF;
  FOR funcion IN
    SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS argumentos
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE p.proname = 'unaccent' AND n.nspname = esquema
  LOOP
    EXECUTE format(
      'GRANT EXECUTE ON FUNCTION %I.%I(%s) TO radar_web',
      esquema,
      funcion.proname,
      funcion.argumentos
    );
  END LOOP;

  -- El rol es del clúster: mismos reintentos que la 0012.
  LOOP
    intento := intento + 1;
    BEGIN
      IF esquema = 'public' THEN
        EXECUTE format(
          'ALTER ROLE radar_web IN DATABASE %I SET search_path = public',
          current_database()
        );
      ELSE
        EXECUTE format(
          'ALTER ROLE radar_web IN DATABASE %I SET search_path = public, %I',
          current_database(),
          esquema
        );
      END IF;
      EXIT;
    EXCEPTION
      WHEN serialization_failure THEN
        IF intento >= 8 THEN
          RAISE;
        END IF;
      WHEN OTHERS THEN
        IF SQLERRM NOT LIKE '%tuple concurrently updated%' OR intento >= 8 THEN
          RAISE;
        END IF;
    END;
  END LOOP;
END $$;
