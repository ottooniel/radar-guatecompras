import type { Alerta } from "@radar-guatecompras/core/alertas";
import { opcionesDeAlerta } from "@/lib/formulario-alerta";

/** Los nombres para el resumen; casi ninguna alerta elige unidades. */
export async function unidadesDe(
  alerta: Pick<Alerta, "unidades">,
): Promise<string[]> {
  return alerta.unidades.length === 0
    ? []
    : (await opcionesDeAlerta()).unidades(alerta.unidades).map((u) => u.nombre);
}
