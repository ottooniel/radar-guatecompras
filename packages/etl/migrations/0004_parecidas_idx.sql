-- «Compras parecidas aquí» busca por unidad y rubro (oportunidades.ts). Sin
-- este índice, cada fila de la bandeja recorre todo el rubro.
CREATE INDEX tenders_unidad_rubro_idx ON tenders (unit_gcuc, categoria_aprox);
