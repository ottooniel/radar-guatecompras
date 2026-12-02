-- La portada sin filtros ordena por fecha de publicación y NOG
-- (SQL_LISTADO). Sin este índice ordenaba toda la tabla en cada visita.
CREATE INDEX tenders_pub_nog_idx
  ON tenders (date_published DESC NULLS LAST, nog DESC);

-- Las listas de filtros (sqlDistintos) saltan de valor en valor por índice.
-- department ya tiene tenders_dept_idx y status_detail encabeza
-- tenders_status_pub_idx.
CREATE INDEX tenders_modalidad_idx ON tenders (method_detail);
CREATE INDEX tenders_category_idx ON tenders (category);
