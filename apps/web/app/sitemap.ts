import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { urlCanonica } from "@/lib/env";

/** Solo las páginas sin noindex. e2e/seo.spec.ts revisa que siga así. */
const INDEXABLES = ["/", "/privacidad", "/terminos"];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const encabezados = await headers();
  return INDEXABLES.map((ruta) => ({
    url: urlCanonica(ruta, encabezados) ?? ruta,
  }));
}
