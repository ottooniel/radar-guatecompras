-- Alertas por correo. Reemplaza subscriptions y alerts_sent (0001), que nunca
-- se usaron. radar_web lee, inserta y actualiza solo estas tablas
-- (alerta_envios solo la lee); nunca borra (una baja es un estado).

DROP TABLE IF EXISTS alerts_sent;
DROP TABLE IF EXISTS subscriptions;

CREATE TABLE alertas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL,
  palabras text[] NOT NULL,
  excluir text[] NOT NULL DEFAULT '{}',
  -- Vacío = todo el país, cualquier rubro, cualquier unidad, todas las abiertas.
  departamentos text[] NOT NULL DEFAULT '{}',
  rubros text[] NOT NULL DEFAULT '{}',
  unidades text[] NOT NULL DEFAULT '{}',
  modalidades text[] NOT NULL DEFAULT '{}',
  frecuencia text NOT NULL CHECK (frecuencia IN ('diaria', 'semanal')),
  estado text NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente', 'activa', 'pausada', 'baja')),
  pausada_hasta timestamptz,
  plan text NOT NULL DEFAULT 'prueba' CHECK (plan IN ('prueba', 'gratis', 'pago')),
  prueba_hasta timestamptz,
  -- Va en los enlaces de ver, editar y pausar: al subir, los de antes mueren.
  enlaces_version int NOT NULL DEFAULT 1,
  -- El destinatario del primer correo del formulario: el único que recibe el
  -- enlace de editar. Sin llave foránea (sería circular).
  creador_id uuid,
  -- HMAC de la IP que la creó (nunca la IP): límite de creaciones.
  ip_hash text,
  creada_en timestamptz NOT NULL DEFAULT now(),
  actualizada_en timestamptz NOT NULL DEFAULT now(),
  ultimo_envio_en timestamptz
);

CREATE INDEX alertas_ip_idx ON alertas (ip_hash, creada_en);

CREATE TABLE alerta_destinatarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alerta_id uuid NOT NULL REFERENCES alertas(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (email = lower(btrim(email))),
  estado text NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente', 'confirmado', 'baja')),
  confirmado_en timestamptz,
  creado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (alerta_id, email)
);
CREATE INDEX alerta_destinatarios_email_idx ON alerta_destinatarios (email);

-- La llena el envío diario. nog sin llave foránea: la poda borra tenders.
CREATE TABLE alerta_envios (
  alerta_id uuid NOT NULL REFERENCES alertas(id) ON DELETE CASCADE,
  nog bigint NOT NULL,
  enviado_en timestamptz NOT NULL DEFAULT now(),
  correo_id text,
  UNIQUE (alerta_id, nog)
);

CREATE TABLE alerta_respuestas (
  alerta_id uuid NOT NULL REFERENCES alertas(id) ON DELETE CASCADE,
  nog bigint NOT NULL,
  destinatario_id uuid REFERENCES alerta_destinatarios(id) ON DELETE SET NULL,
  respuesta text NOT NULL CHECK (respuesta IN ('si', 'no')),
  en timestamptz NOT NULL DEFAULT now(),
  -- Sin destinatario (desde la bandeja) también hay una sola.
  UNIQUE NULLS NOT DISTINCT (alerta_id, nog, destinatario_id)
);

CREATE TABLE correo_registro (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('confirmar', 'alerta')),
  destinatario_id uuid REFERENCES alerta_destinatarios(id) ON DELETE SET NULL,
  proveedor_id text,
  estado text NOT NULL CHECK (estado IN ('enviado', 'fallido', 'tope', 'archivo')),
  detalle text,
  en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX correo_registro_destinatario_idx ON correo_registro (destinatario_id, en);
CREATE INDEX correo_registro_en_idx ON correo_registro (en);

DO $$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY[
    'alertas',
    'alerta_destinatarios',
    'alerta_respuestas',
    'correo_registro'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.%I TO radar_web', tabla);
    EXECUTE format(
      'CREATE POLICY radar_web_select ON public.%I FOR SELECT TO radar_web USING (true)',
      tabla
    );
    EXECUTE format(
      'CREATE POLICY radar_web_insert ON public.%I FOR INSERT TO radar_web WITH CHECK (true)',
      tabla
    );
    EXECUTE format(
      'CREATE POLICY radar_web_update ON public.%I FOR UPDATE TO radar_web USING (true) WITH CHECK (true)',
      tabla
    );
  END LOOP;
END $$;

-- La escribe el envío programado, con el rol del ETL.
ALTER TABLE public.alerta_envios ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.alerta_envios TO radar_web;
CREATE POLICY radar_web_select ON public.alerta_envios
  FOR SELECT TO radar_web USING (true);
