-- La ficha cuenta todos los procesos del comprador y cuántos son compra
-- directa (SQL_FICHA, `proporcion`). Con solo tenders_buyer_idx leía cada
-- fila de la tabla; en compradores grandes eran miles de lecturas. Con
-- method_detail en el índice, el conteo lee solo el índice.
CREATE INDEX tenders_buyer_modalidad_idx
  ON tenders (buyer_nit) INCLUDE (method_detail);

-- Queda cubierto por el índice nuevo.
DROP INDEX tenders_buyer_idx;
