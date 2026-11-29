-- ETL v2: ofertas, versiones con fecha, cierre de ofertas deducido y plazos.
-- Las ofertas son datos publicados por Guatecompras, no señales de nada.

CREATE TABLE bids (
  id bigserial PRIMARY KEY,
  nog bigint NOT NULL REFERENCES tenders(nog) ON DELETE CASCADE,
  bid_id text,
  status text,
  bid_date timestamptz,
  amount_gtq numeric(14,2),
  currency text,
  tenderer_id text,
  tenderer_name text
);
CREATE INDEX bids_nog_idx ON bids (nog);
CREATE INDEX bids_tenderer_idx ON bids (tenderer_id);

-- Una fila por versión (release) del proceso. El archivo mensual trae solo la
-- fecha y el tag de cada versión, no su contenido.
CREATE TABLE tender_events (
  nog bigint NOT NULL REFERENCES tenders(nog) ON DELETE CASCADE,
  orden integer NOT NULL,
  release_id text NOT NULL,
  release_date timestamptz,
  tags text[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (nog, orden)
);

ALTER TABLE tenders
  -- 'NOG' o 'NPG', según el prefijo de tender.id.
  ADD COLUMN tipo_numero text,
  -- Rubro deducido de los códigos UNSPSC de los ítems. No es la categoría
  -- oficial de Guatecompras, que el OCDS no publica.
  ADD COLUMN categoria_aprox text,
  -- Cierre de ofertas deducido de las versiones (ver cierre.ts). NULL si no
  -- se puede deducir. tender_end NO es el cierre.
  ADD COLUMN cierre_ofertas timestamptz,
  ADD COLUMN cierre_regla text,
  -- Primera adjudicación publicada.
  ADD COLUMN fecha_adjudicacion timestamptz,
  -- Días calendario en Guatemala.
  ADD COLUMN dias_abierta integer,
  ADD COLUMN dias_evaluacion integer,
  ADD COLUMN n_ofertas integer,
  ADD COLUMN oferta_min_gtq numeric(14,2),
  ADD COLUMN oferta_max_gtq numeric(14,2);

CREATE INDEX tenders_unidad_modalidad_idx ON tenders (unit_gcuc, method_detail);
CREATE INDEX tenders_categoria_idx ON tenders (categoria_aprox);
CREATE INDEX tenders_cierre_idx ON tenders (cierre_ofertas DESC);

-- Plazo habitual por unidad compradora y modalidad, recalculado tras cada
-- carga con los procesos que hay en la base.
--   metrica 'abierta':    publicación → cierre de ofertas
--   metrica 'evaluacion': cierre de ofertas → adjudicación
-- p25 y p75 son los extremos de «la mitad, entre X y Y».
CREATE TABLE plazos_habituales (
  unit_gcuc text NOT NULL,
  method_detail text NOT NULL,
  metrica text NOT NULL CHECK (metrica IN ('abierta', 'evaluacion')),
  n integer NOT NULL,
  mediana numeric(8,1) NOT NULL,
  p25 numeric(8,1) NOT NULL,
  p75 numeric(8,1) NOT NULL,
  minimo integer NOT NULL,
  maximo integer NOT NULL,
  desde timestamptz,
  hasta timestamptz,
  calculado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (unit_gcuc, method_detail, metrica)
);
