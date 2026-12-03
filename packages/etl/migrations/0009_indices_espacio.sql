-- Índices más chicos para el plan gratis de Supabase (500 MB).

-- «Ofertas presentadas» por proveedor (analisis.ts, sqlGrupos("proveedor")).
-- El de la 0008 llevaba bid_id (32 caracteres) en el INCLUDE y pesaba casi
-- lo mismo que la tabla (43 MB con 5 meses). Sin INCLUDE, Postgres deduplica
-- el NIT repetido: 2.3 MB. La consulta lee nog y bid_id del heap (bitmap
-- heap scan): ~2 ms por proveedor en vez de ~0.4 ms, con 10 proveedores.
CREATE INDEX bids_oferente_idx_nuevo ON bids (tenderer_id);
DROP INDEX bids_oferente_idx;
ALTER INDEX bids_oferente_idx_nuevo RENAME TO bids_oferente_idx;

-- Ninguna consulta filtra ítems por prefijo UNSPSC (derivar.ts llega a los
-- ítems por nog). tenders_categoria_idx se queda: la lista de rubros de
-- Explorar (SQL_OPCIONES.rubros) salta de valor en valor con él; sin él tarda
-- 172 ms en vez de 0.3 ms.
DROP INDEX items_unspsc_idx;
