-- Las parecidas por unidad y rubro solo leen el NOG de tenders: con él en el
-- índice no se abre la tabla (1,828 páginas de disco en una visita en frío).
-- Sin CONCURRENTLY: migrar.ts corre cada migración en una transacción.
CREATE INDEX tenders_unidad_rubro_idx_nuevo ON tenders (unit_gcuc, categoria_aprox) INCLUDE (nog);
DROP INDEX tenders_unidad_rubro_idx;
ALTER INDEX tenders_unidad_rubro_idx_nuevo RENAME TO tenders_unidad_rubro_idx;
