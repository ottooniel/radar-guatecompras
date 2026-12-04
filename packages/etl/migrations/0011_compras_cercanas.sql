-- Compras cercanas (packages/core/src/compras-cercanas.ts): compras directas
-- de una misma unidad al mismo proveedor (y del mismo producto, si hay código
-- IGSS), cada una entre Q80,000 y el límite de compra directa, que juntas lo pasan en
-- pocos días. Se recalcula completa en cada carga (derivar.ts,
-- recalcularComprasCercanas). Es un indicador, no una acusación.
--
-- Una fila por compra (NOG y proveedor) que cae en un grupo; solo esas. Los
-- datos del grupo (suma, fechas, monto típico) se calculan al consultar: un
-- grupo grande no repite sus cifras en cada fila.
CREATE TABLE compras_cercanas (
  -- Días máximos entre una compra y la anterior del grupo: 0 o 7.
  ventana smallint NOT NULL CHECK (ventana IN (0, 7)),
  -- U{unit_gcuc}-P{NIT}-C{código IGSS o 0}-{AAAAMMDD de la primera compra}.
  grupo text NOT NULL,
  nog bigint NOT NULL REFERENCES tenders (nog) ON DELETE CASCADE,
  supplier_id text NOT NULL,
  unit_gcuc text NOT NULL,
  buyer_nit text,
  -- NULL: el título no trae código IGSS («sin código de producto»).
  codigo_igss text,
  department text,
  categoria_aprox text,
  -- Día de la adjudicación de ese proveedor, en Guatemala.
  fecha date NOT NULL,
  -- Suma de sus adjudicaciones vigentes en el NOG.
  monto numeric(14, 2) NOT NULL,
  PRIMARY KEY (ventana, grupo, nog)
);

-- Los grupos de un NOG (ficha y columnas del CSV).
CREATE INDEX compras_cercanas_nog_idx ON compras_cercanas (nog);
-- Listar grupos por entidad, unidad, proveedor o periodo.
CREATE INDEX compras_cercanas_entidad_idx ON compras_cercanas (buyer_nit, ventana);
CREATE INDEX compras_cercanas_unidad_idx ON compras_cercanas (unit_gcuc, ventana);
CREATE INDEX compras_cercanas_proveedor_idx ON compras_cercanas (supplier_id, ventana);
CREATE INDEX compras_cercanas_fecha_idx ON compras_cercanas (ventana, fecha);
