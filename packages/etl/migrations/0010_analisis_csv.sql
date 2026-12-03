-- CSV de Explorar (analisis.ts, procesosCsv y adjudicacionesCsv): todos los
-- procesos adjudicados, tengan o no cierre de ofertas deducido. Con 1 mes,
-- 1,382 de 15,748 adjudicados no tienen días en evaluación (el 100 % del
-- artículo 54, arrendamientos, casos de excepción...).
--
-- El índice de la 0008 se queda con el predicado más amplio en vez de sumar
-- otro igual (espacio en el plan gratis): Explorar (UNIVERSO, que además pide
-- dias_evaluacion IS NOT NULL) lo sigue leyendo solo por índice y filtra
-- dias_evaluacion, que va en el INCLUDE.
CREATE INDEX tenders_analisis_idx_nuevo
  ON tenders (cierre_ofertas DESC, nog DESC)
  INCLUDE (
    date_published, buyer_nit, unit_gcuc, method_detail, categoria_aprox,
    department, codigo_igss, dias_evaluacion, n_ofertas, monto_adjudicado_gtq
  )
  WHERE adjudicado;
DROP INDEX tenders_analisis_idx;
ALTER INDEX tenders_analisis_idx_nuevo RENAME TO tenders_analisis_idx;
