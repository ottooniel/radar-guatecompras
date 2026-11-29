import { leerBusqueda, type BusquedaValida } from "./parametros";

/**
 * Lo que guarda una alerta: los filtros de una búsqueda, sin paginación.
 * Se guarda como JSONB y se vuelve a validar al leerlo, así una alerta
 * vieja no rompe el motor si mañana cambian los filtros.
 */
export type BusquedaGuardada = Omit<BusquedaValida, "pagina" | "limit">;

export type ResultadoBusquedaGuardada =
  { ok: true; busqueda: BusquedaGuardada } | { ok: false; error: string };

/** Cuántos procesos revisa una alerta por corrida. */
export const LIMITE_ALERTA = 50;

export function aBusquedaGuardada(busqueda: BusquedaValida): BusquedaGuardada {
  return {
    q: busqueda.q,
    departamento: busqueda.departamento,
    estado: busqueda.estado,
    modalidad: busqueda.modalidad,
    categoria: busqueda.categoria,
    desde: busqueda.desde,
    hasta: busqueda.hasta,
    soloAdjudicacion: busqueda.soloAdjudicacion,
  };
}

/**
 * Valida lo que viene de la columna JSONB con las mismas reglas que la URL.
 * Acepta `unknown` porque la base puede traer cualquier cosa.
 */
export function leerBusquedaGuardada(
  valor: unknown,
): ResultadoBusquedaGuardada {
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) {
    return { ok: false, error: "La búsqueda guardada no es un objeto" };
  }
  const leido = leerBusqueda(aParametros(valor), "api");
  if (!leido.ok) {
    return leido;
  }
  return { ok: true, busqueda: aBusquedaGuardada(leido.busqueda) };
}

/** Arma la búsqueda que corre el motor: primera página, tope de alerta. */
export function busquedaDeAlerta(
  guardada: BusquedaGuardada,
  limite = LIMITE_ALERTA,
): BusquedaValida {
  return { ...guardada, pagina: 1, limit: limite };
}

/** Los mismos parámetros que usa la web, para enlazar la alerta a /. */
export function aParametros(valor: object): URLSearchParams {
  const datos = valor as Record<string, unknown>;
  const search = new URLSearchParams();
  for (const clave of [
    "q",
    "departamento",
    "estado",
    "modalidad",
    "categoria",
    "desde",
    "hasta",
  ] as const) {
    const campo = datos[clave];
    if (typeof campo === "string" && campo.trim() !== "") {
      search.set(clave, campo);
    } else if (campo !== undefined && campo !== null && campo !== "") {
      search.set(clave, String(campo));
    }
  }
  if (datos.soloAdjudicacion === true) {
    search.set("adjudicacion", "1");
  } else if (
    datos.soloAdjudicacion !== undefined &&
    datos.soloAdjudicacion !== false
  ) {
    search.set("adjudicacion", String(datos.soloAdjudicacion));
  }
  return search;
}
