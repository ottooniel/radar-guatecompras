-- Explorar en Análisis (packages/core/src/analisis.ts).

-- Adjudicación vigente y su monto, calculados en la carga (derivar.ts) en vez
-- de unir awards en cada consulta: sin las canceladas («Inhabilitado»).
ALTER TABLE tenders
  ADD COLUMN adjudicado boolean NOT NULL DEFAULT false,
  ADD COLUMN monto_adjudicado_gtq numeric(14,2);
UPDATE tenders AS t
SET adjudicado = true, monto_adjudicado_gtq = a.monto
FROM (
  SELECT nog, sum(amount_gtq) AS monto
  FROM awards
  WHERE status_detail IS DISTINCT FROM 'Inhabilitado'
  GROUP BY nog
) AS a
WHERE a.nog = t.nog;

-- Universo de Explorar: adjudicados con días en evaluación (cierre deducido),
-- el predicado UNIVERSO de analisis.ts. Las consultas (tabla, cifras,
-- histograma, pestañas) leen solo este índice (index-only scan), con los
-- filtros en las columnas incluidas. El orden es el de la tabla de procesos.
CREATE INDEX tenders_analisis_idx
  ON tenders (cierre_ofertas DESC, nog DESC)
  INCLUDE (
    date_published, buyer_nit, unit_gcuc, method_detail, categoria_aprox,
    department, codigo_igss, dias_evaluacion, n_ofertas, monto_adjudicado_gtq
  )
  WHERE adjudicado AND dias_evaluacion IS NOT NULL;
-- Ninguna consulta lo usaba.
DROP INDEX tenders_cierre_idx;

-- «Por proveedor»: adjudicaciones de los procesos filtrados sin leer la tabla.
-- Cubre también lo que hacía awards_nog_idx.
CREATE INDEX awards_nog_cubre_idx
  ON awards (nog) INCLUDE (supplier_id, supplier_name, amount_gtq, status_detail);
DROP INDEX awards_nog_idx;

-- «Ofertas presentadas» de un proveedor: sus ofertas solo por índice.
CREATE INDEX bids_oferente_idx ON bids (tenderer_id, nog) INCLUDE (bid_id, id);
