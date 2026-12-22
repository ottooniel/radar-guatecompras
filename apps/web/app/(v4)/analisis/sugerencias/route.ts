import { opcionesAnalisis, sugerir } from "@radar-guatecompras/core/analisis";
import {
  aNombre,
  aProveedorNombre,
  aTitulo,
} from "@radar-guatecompras/core/titulo";
import { obtenerPool } from "@/lib/db";
import { jsonCacheable, jsonError, registrarFallo } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** La unidad se escribe igual que en la ficha y en la alerta. */
const NOMBRES = {
  entidad: aTitulo,
  unidad: aNombre,
  proveedor: aProveedorNombre,
} as const;

const LISTAS = {
  entidad: "entidades",
  unidad: "unidades",
  proveedor: "proveedores",
} as const;

/** Sugerencias para «+ Filtro»: ?campo=entidad|unidad|proveedor&q=texto. */
export async function GET(request: Request): Promise<Response> {
  const search = new URL(request.url).searchParams;
  const campo = search.get("campo") ?? "";
  const q = (search.get("q") ?? "").trim();
  if (!(campo in LISTAS)) {
    return jsonError(400, "campo debe ser entidad, unidad o proveedor");
  }
  if (q.length > 120) {
    return jsonError(400, "q admite hasta 120 caracteres");
  }
  try {
    const opciones = await opcionesAnalisis(obtenerPool());
    const lista = opciones[LISTAS[campo as keyof typeof LISTAS]];
    const nombre = NOMBRES[campo as keyof typeof NOMBRES];
    return jsonCacheable(
      sugerir(lista, q).map((o) => ({
        valor: o.valor,
        nombre: nombre(o.nombre) || o.valor,
      })),
    );
  } catch (error) {
    registrarFallo("GET /analisis/sugerencias", error);
    return jsonError(500, "No se pudo consultar la base");
  }
}
