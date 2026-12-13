"use server";

import type { ResultadoDeAccion } from "@/components/v4/alerta/AccionDeCorreo";
import {
  darDeBaja,
  destinatarioQueResponde,
  enlaceDeAlerta,
  finDePausa,
  leerAlerta,
  pausarAlerta,
  registrarRespuesta,
} from "@radar-guatecompras/core/alertas";
import { configDeCorreo, idDeCorreo } from "@/lib/alertas";
import { obtenerPool } from "@/lib/db";
import { registrarFallo } from "@/lib/http";
import { DE_BAJA, FALLO, hastaCuando, NO_SIRVE, RESPONDIDA } from "./vistas";

const texto = (datos: FormData, campo: string) => String(datos.get(campo));

export async function responderCorreo(
  _antes: ResultadoDeAccion | null,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const leido = idDeCorreo(texto(datos, "t"), "responder");
  const nog = texto(datos, "nog");
  const r = texto(datos, "r");
  if (leido === null || !/^\d{1,15}$/.test(nog) || (r !== "si" && r !== "no")) {
    return { error: NO_SIRVE };
  }
  try {
    const db = obtenerPool();
    const destinatario = await destinatarioQueResponde(db, leido.id, nog);
    if (destinatario === null) {
      return { error: NO_SIRVE };
    }
    await registrarRespuesta(db, destinatario.alertaId, nog, r, leido.id);
    return RESPONDIDA;
  } catch (error) {
    registrarFallo("responder desde el correo", error);
    return { error: FALLO };
  }
}

export async function pausarDesdeCorreo(
  _antes: ResultadoDeAccion | null,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const leido = idDeCorreo(texto(datos, "t"), "pausar");
  const correo = configDeCorreo();
  if (leido === null || !correo.ok) {
    return { error: NO_SIRVE };
  }
  try {
    const db = obtenerPool();
    const alerta = await leerAlerta(db, leido.id);
    const ahora = new Date();
    if (
      alerta === null ||
      alerta.enlacesVersion !== leido.version ||
      !(await pausarAlerta(db, alerta.id, ahora))
    ) {
      return { error: NO_SIRVE };
    }
    const fecha = hastaCuando(finDePausa(ahora));
    return {
      estado: { texto: "Pausada" },
      titulo: `Alerta pausada hasta el ${fecha}`,
      cuerpo:
        "Vuelve sola después de esa fecha. Mientras tanto puedes ver sus compras en la bandeja.",
      enlace: {
        texto: "Ver la bandeja de la alerta",
        href: `/oportunidades?alerta=${enlaceDeAlerta(correo.config.secreto, "ver", alerta, ahora)}`,
      },
    };
  } catch (error) {
    registrarFallo("pausar desde el correo", error);
    return { error: FALLO };
  }
}

export async function bajaDesdeCorreo(
  _antes: ResultadoDeAccion | null,
  datos: FormData,
): Promise<ResultadoDeAccion> {
  const leido = idDeCorreo(texto(datos, "t"), "baja");
  if (leido === null) {
    return { error: NO_SIRVE };
  }
  try {
    return (await darDeBaja(obtenerPool(), leido.id, new Date()))
      ? DE_BAJA
      : { error: NO_SIRVE };
  } catch (error) {
    registrarFallo("baja desde el correo", error);
    return { error: FALLO };
  }
}
