"use server";

import {
  registrarRespuesta,
  type Respuesta,
} from "@radar-guatecompras/core/alertas";
import { existeNog } from "@radar-guatecompras/core/consultas";
import { leerNog } from "@radar-guatecompras/core/parametros";
import { alertaDelToken } from "@/lib/alertas";
import { obtenerPool } from "@/lib/db";
import { alertasAbiertas, AVISO_APAGADAS } from "@/lib/env";
import { registrarFallo } from "@/lib/http";

export type ResultadoSirve =
  { ok: true; respuesta: Respuesta } | { error: string };

/**
 * «¿Te sirve?»: POST de un formulario, con o sin JS. Sin JS, Next vuelve a
 * pintar la bandeja con la respuesta; con JS, Sirve.tsx usa el resultado y no
 * hace falta revalidar.
 */
export async function responder(datos: FormData): Promise<ResultadoSirve> {
  if (!alertasAbiertas()) {
    return { error: `${AVISO_APAGADAS}. No guardamos tu respuesta.` };
  }
  const nog = leerNog(String(datos.get("nog")));
  const respuesta = datos.get("respuesta");
  if (!nog.ok || (respuesta !== "si" && respuesta !== "no")) {
    return { error: "No encontramos esa compra. No guardamos tu respuesta." };
  }
  try {
    const alerta = await alertaDelToken(String(datos.get("alerta")), "ver");
    if (alerta === null) {
      return {
        error:
          "El enlace de esta alerta ya no sirve. Ábrela desde tu último correo.",
      };
    }
    const db = obtenerPool();
    if (!(await existeNog(db, nog.nog))) {
      return { error: "No encontramos esa compra. No guardamos tu respuesta." };
    }
    await registrarRespuesta(db, alerta.id, nog.nog, respuesta);
  } catch (error) {
    registrarFallo("responder alerta", error);
    return { error: "No pudimos guardar tu respuesta. Inténtalo de nuevo." };
  }
  return { ok: true, respuesta };
}

/** La misma, como acción del formulario: sin JS el resultado no se usa. */
export async function responderSinJs(datos: FormData): Promise<void> {
  await responder(datos);
}
