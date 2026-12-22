import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { claveProductoSql } from "./clave-producto";

it("el índice de la 0015 usa la misma expresión que la consulta", async () => {
  const sql = await readFile(
    new URL(
      "../../etl/migrations/0015_items_producto_idx.sql",
      import.meta.url,
    ),
    "utf8",
  );
  expect(sql).toContain(`(${claveProductoSql("description")})`);
});
