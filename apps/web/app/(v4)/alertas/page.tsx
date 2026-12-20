import { redirect } from "next/navigation";
import { alertasAbiertas } from "@/lib/env";

/**
 * `/alertas` no es una vista: los correos usan `/alertas/confirmar`,
 * `/alertas/baja` y las demás. Quien llega aquí va a crear una alerta o a
 * la bandeja.
 */
export default function PaginaAlertas() {
  redirect(alertasAbiertas() ? "/oportunidades/alerta" : "/oportunidades");
}
