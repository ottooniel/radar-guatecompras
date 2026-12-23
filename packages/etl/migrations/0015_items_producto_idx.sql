-- «Qué esperar» compara compras del mismo producto por su descripción
-- normalizada. La expresión es la de claveProductoSql (core/clave-producto.ts):
-- una prueba falla si dejan de ser iguales. Por expresión y no como columna:
-- llenar una columna reescribe la tabla e infla el disco. Sin CONCURRENTLY:
-- migrar.ts corre cada migración en una transacción.
CREATE INDEX items_producto_idx ON items (
  (md5(trim(regexp_replace(translate(lower(description),'áéíóúüñ','aeiouun'),'[^a-z0-9]+',' ','g')))::uuid)
);

-- Sin esto, hasta el próximo ANALYZE el planificador no conoce la expresión.
ANALYZE items;
