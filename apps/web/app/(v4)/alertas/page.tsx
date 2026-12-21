import { redirect } from "next/navigation";
import { alertasAbiertas } from "@/lib/env";
import { aSearchParams, type ParametrosPagina } from "@/lib/search-params";

/**
 * `/alertas` no es una vista: los correos usan `/alertas/confirmar`,
 * `/alertas/baja` y las demás. Quien llega aquí va a crear una alerta o a
 * la bandeja.
 */
export default async function PaginaAlertas({
  searchParams,
}: {
  searchParams: ParametrosPagina;
}) {
  const search = await aSearchParams(searchParams);
  const qs = search.toString();
  const destino = alertasAbiertas()
    ? "/oportunidades/alerta"
    : "/oportunidades";
  redirect(qs === "" ? destino : `${destino}?${qs}`);
}
