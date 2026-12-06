-- RLS en todas las tablas de public, sin FORCE: el dueño (ETL y, hoy, la web)
-- sigue pasando. anon y authenticated pierden todo, solo si esos roles existen
-- (Supabase); en local y en CI no están y este bloque no corre.
-- radar_web es de solo lectura, sin LOGIN ni contraseña: Otto los pone en
-- Supabase. No hay default privileges para radar_web: cada tabla nueva que la
-- web lea se concede en su migración.

DO $$
DECLARE
  tabla text;
BEGIN
  FOR tabla IN
    SELECT tablename FROM pg_tables WHERE schemaname = 'public'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',
      tabla
    );
  END LOOP;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
     AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
    ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
      REVOKE ALL ON TABLES FROM anon, authenticated;
    ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
      REVOKE ALL ON SEQUENCES FROM anon, authenticated;
  END IF;
END $$;

-- El rol es del clúster. Las pruebas migran varias bases a la vez y dos
-- CREATE/ALTER ROLE pueden pisar la misma fila de pg_authid.
DO $$
DECLARE
  intento int := 0;
BEGIN
  LOOP
    intento := intento + 1;
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'radar_web') THEN
        CREATE ROLE radar_web NOLOGIN;
      END IF;
      ALTER ROLE radar_web SET statement_timeout = '15s';
      EXIT;
    EXCEPTION
      WHEN duplicate_object OR serialization_failure THEN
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

GRANT USAGE ON SCHEMA public TO radar_web;

-- subscriptions, alerts_sent y schema_migrations no se leen desde la web.
GRANT SELECT ON TABLE
  public.tenders,
  public.items,
  public.awards,
  public.buyers,
  public.etl_runs,
  public.bids,
  public.plazos_habituales,
  public.compras_cercanas
TO radar_web;

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY[
    'tenders',
    'items',
    'awards',
    'buyers',
    'etl_runs',
    'bids',
    'plazos_habituales',
    'compras_cercanas'
  ]
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS radar_web_select ON public.%I',
      tabla
    );
    EXECUTE format(
      'CREATE POLICY radar_web_select ON public.%I FOR SELECT TO radar_web USING (true)',
      tabla
    );
  END LOOP;
END $$;
