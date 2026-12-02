-- Ficha de análisis (packages/core/src/proceso-analisis.ts).

-- «Parecidos»: mismo comprador, modalidad y rubro. Con las cifras en el
-- índice no lee la tabla. Cubre también la proporción de la ficha
-- (buyer_nit, method_detail), así que reemplaza al índice de la 0006.
CREATE INDEX tenders_parecidos_idx
  ON tenders (buyer_nit, method_detail, categoria_aprox)
  INCLUDE (nog, dias_evaluacion, n_ofertas);
DROP INDEX tenders_buyer_modalidad_idx;

-- «Mismo producto»: el código IGSS del título, calculado en la carga
-- (derivar.ts, con codigoIgssSql de core) en vez de en cada consulta.
-- La expresión es la de codigoIgssSql al 2 dic 2026.
ALTER TABLE tenders ADD COLUMN codigo_igss text;
UPDATE tenders
SET codigo_igss = replace(
  substring(unaccent(title) FROM '(?i)codigo\s+igss\s*:?\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)'),
  ',', ''
)
WHERE title ILIKE '%igss%';
CREATE INDEX tenders_codigo_igss_idx
  ON tenders (codigo_igss)
  WHERE codigo_igss IS NOT NULL;
