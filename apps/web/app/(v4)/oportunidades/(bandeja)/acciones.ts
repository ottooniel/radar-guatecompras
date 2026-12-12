"use server";

import { registrarRespuesta } from "@radar-guatecompras/core/alertas";
import { existeNog } from "@radar-guatecompras/core/consultas";
import { leerNog } from "@radar-guatecompras/core/parametros";
import { revalidatePath } from "next/cache";
import { alertaDelToken } from "@/lib/alertas";
import { obtenerPool } from "@/lib/db";
import { alertasAbiertas } from "@/lib/env";
import { registrarFallo } from "@/lib/http";

/** «¿Te sirve?»: POST de un formulario, con o sin JS. */
export async function responder(datos: FormData): Promise<void> {
  if (!alertasAbiertas()) {
    return;
  }
  const nog = leerNog(String(datos.get("nog")));
  const respuesta = datos.get("respuesta");
  if (!nog.ok || (respuesta !== "si" && respuesta !== "no")) {
    return;
  }
  try {
    const alerta = await alertaDelToken(String(datos.get("alerta")), "ver");
    const db = obtenerPool();
    if (alerta === null || !(await existeNog(db, nog.nog))) {
      return;
    }
    await registrarRespuesta(db, alerta.id, nog.nog, respuesta);
  } catch (error) {
    registrarFallo("responder alerta", error);
    return;
  }
  revalidatePath("/oportunidades");
}
