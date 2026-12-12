import type { MetadataRoute } from "next";

/**
 * /analisis y la API arman cada respuesta con consultas pesadas sobre toda la
 * base. Un rastreador que las recorre agota el IO del plan gratis de Supabase
 * (pasó el 11 dic 2026 con claudebot y meta-externalagent). Las oportunidades
 * y la portada sí se pueden indexar. El firewall de Vercel bloquea además a
 * los rastreadores de IA que no respeten este archivo.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/analisis", "/api/"],
      },
    ],
  };
}
