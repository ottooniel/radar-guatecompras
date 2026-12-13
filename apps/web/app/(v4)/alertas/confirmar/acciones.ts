"use server";

import {
  confirmarDestinatario,
  enlaceDeAlerta,
  leerAlerta,
} from "@radar-guatecompras/core/alertas";
import { verificar } from "@radar-guatecompras/core/tokens";
import { configDeCorreo } from "@/lib/alertas";
import { obtenerPool } from "@/lib/db";
import { alertasAbiertas, AVISO_APAGADAS } from "@/lib/env";
import { registrarFallo } from "@/lib/http";
import { ENLACE_VENCIDO, YA_CONFIRMADO } from "./mensajes";

export type Confirmado =
  | {
      ok: true;
      ver: string;
      /** Solo para quien creó la alerta. */
      editar?: string;
      nombre: string;
      departamentos: string[];
    }
  | { ok: false; mensaje: string };

/** Se confirma con este POST, no al abrir el enlace. */
export async function confirmar(
  _antes: Confirmado | null,
  datos: FormData,
): Promise<Confirmado> {
  if (!alertasAbiertas()) {
    return { ok: false, mensaje: AVISO_APAGADAS };
  }
  const correo = configDeCorreo();
  if (!correo.ok) {
    return { ok: false, mensaje: correo.mensaje };
  }
  const { secreto } = correo.config;
  const ahora = new Date();
  const leido = verificar(secreto, String(datos.get("t")), "confirmar", ahora);
  if (leido === null) {
    return { ok: false, mensaje: ENLACE_VENCIDO };
  }
  try {
    const db = obtenerPool();
    const hecho = await confirmarDestinatario(db, leido.id, ahora);
    if (hecho === "ya-confirmado") {
      return { ok: false, mensaje: YA_CONFIRMADO };
    }
    const alerta = hecho === null ? null : await leerAlerta(db, hecho.alertaId);
    if (hecho === null || alerta === null) {
      return { ok: false, mensaje: ENLACE_VENCIDO };
    }
    return {
      ok: true,
      ver: enlaceDeAlerta(secreto, "ver", alerta, ahora),
      ...(hecho.creador && {
        editar: enlaceDeAlerta(secreto, "editar", alerta, ahora),
      }),
      nombre: alerta.nombre,
      departamentos: alerta.departamentos,
    };
  } catch (error) {
    registrarFallo("confirmar alerta", error);
    return { ok: false, mensaje: "No pudimos confirmar. Inténtalo de nuevo." };
  }
}
