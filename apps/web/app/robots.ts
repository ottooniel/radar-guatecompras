import type { MetadataRoute } from "next";
import { leerSitioUrl } from "@/lib/env";

/** SITIO_URL se lee en cada petición, no al compilar. */
export const dynamic = "force-dynamic";

/**
 * /analisis y la API arman cada respuesta con consultas pesadas sobre toda la
 * base. Un rastreador que las recorre agota el IO del plan gratis de Supabase
 * (pasó el 11 dic 2026 con claudebot y meta-externalagent). La portada,
 * Privacidad y Términos se pueden indexar (sitemap.ts). Las oportunidades se
 * pueden rastrear, pero la bandeja y el detalle envían noindex. El firewall de
 * Vercel bloquea además a los rastreadores de IA que no respeten este archivo.
 */
export default function robots(): MetadataRoute.Robots {
  const sitio = leerSitioUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/analisis", "/api/"],
      },
    ],
    sitemap: sitio ? new URL("/sitemap.xml", sitio).toString() : undefined,
  };
}
