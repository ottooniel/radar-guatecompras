import "server-only";
import { leerActualizacion } from "@radar-guatecompras/core/consultas";
import { cache } from "react";
import { obtenerPool } from "./db";

/** Fecha de la última carga correcta; `null` si la base no responde. */
export const leerActualizacionSegura = cache(
  async (): Promise<string | null> => {
    try {
      return await leerActualizacion(obtenerPool());
    } catch {
      return null;
    }
  },
);
