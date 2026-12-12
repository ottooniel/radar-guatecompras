"use server";

import {
  enmascarar,
  erroresDe,
  esquemaBorrador,
  esquemaCambios,
  type Errores,
  type Formulario,
} from "@radar-guatecompras/core/alerta-borrador";
import {
  crearAlerta,
  editarAlerta,
  ErrorDeCorreos,
  leerAlerta,
  LimiteDeAbuso,
  type Envio,
} from "@radar-guatecompras/core/alertas";
import { firmar } from "@radar-guatecompras/core/tokens";
import {
  alertaDelToken,
  configDeCorreo,
  mandarConfirmaciones,
} from "@/lib/alertas";
import { obtenerPool } from "@/lib/db";
import { alertasAbiertas, AVISO_APAGADAS } from "@/lib/env";
import { registrarFallo } from "@/lib/http";

export type Resultado =
  | {
      estado: "ok";
      /** Token de ver; `null` solo para la trampa. */
      ver: string | null;
      nombre: string;
      envios: Envio[];
    }
  | { estado: "errores"; errores: Errores }
  | { estado: "aviso"; mensaje: string };

const aviso = (mensaje: string): Resultado => ({ estado: "aviso", mensaje });
const FALLO = "No pudimos guardar. Tus datos siguen aquí: inténtalo de nuevo.";
const ENLACE_MALO = "Este enlace ya no sirve.";

export async function crear(
  formulario: Formulario,
  trampa: string,
): Promise<Resultado> {
  if (!alertasAbiertas()) {
    return aviso(AVISO_APAGADAS);
  }
  // Un robot llena el campo oculto: se le dice que sí y no se guarda nada.
  if (trampa !== "") {
    return { estado: "ok", ver: null, nombre: "", envios: [] };
  }
  const correo = configDeCorreo();
  if (!correo.ok) {
    return aviso(correo.mensaje);
  }
  const leido = esquemaBorrador.safeParse(formulario);
  if (!leido.success) {
    return { estado: "errores", errores: erroresDe(leido.error) };
  }
  try {
    const db = obtenerPool();
    const creada = await crearAlerta(db, leido.data, new Date());
    const alerta = (await leerAlerta(db, creada.id))!;
    return {
      estado: "ok",
      ver: firmar(correo.config.secreto, "ver", creada.id),
      nombre: alerta.nombre,
      envios: await mandarConfirmaciones(
        correo.config,
        alerta,
        creada.destinatarios,
      ),
    };
  } catch (error) {
    if (error instanceof LimiteDeAbuso) {
      return aviso(error.message);
    }
    registrarFallo("crear alerta", error);
    return aviso(FALLO);
  }
}

export async function editar(
  token: string,
  formulario: Formulario,
): Promise<Resultado> {
  if (!alertasAbiertas()) {
    return aviso(AVISO_APAGADAS);
  }
  const correo = configDeCorreo();
  if (!correo.ok) {
    return aviso(correo.mensaje);
  }
  const leido = esquemaCambios.safeParse(formulario);
  if (!leido.success) {
    return { estado: "errores", errores: erroresDe(leido.error) };
  }
  try {
    const antes = await alertaDelToken(String(token), "editar");
    if (antes === null) {
      return aviso(ENLACE_MALO);
    }
    const db = obtenerPool();
    const nuevos = await editarAlerta(db, antes.id, leido.data, new Date());
    const alerta = (await leerAlerta(db, antes.id))!;
    return {
      estado: "ok",
      ver: firmar(correo.config.secreto, "ver", antes.id),
      nombre: alerta.nombre,
      envios: await mandarConfirmaciones(correo.config, alerta, nuevos),
    };
  } catch (error) {
    if (error instanceof ErrorDeCorreos) {
      return { estado: "errores", errores: { correos: error.message } };
    }
    if (error instanceof LimiteDeAbuso) {
      return aviso(error.message);
    }
    registrarFallo("editar alerta", error);
    return aviso(FALLO);
  }
}

/** A los que siguen sin confirmar; la espera de 60 s se cuenta en la base. */
export async function reenviar(ver: string): Promise<Resultado> {
  if (!alertasAbiertas()) {
    return aviso(AVISO_APAGADAS);
  }
  const correo = configDeCorreo();
  if (!correo.ok) {
    return aviso(correo.mensaje);
  }
  try {
    const alerta = await alertaDelToken(String(ver), "ver");
    if (alerta === null) {
      return aviso(ENLACE_MALO);
    }
    const pendientes = alerta.destinatarios.filter(
      (d) => d.estado === "pendiente",
    );
    return {
      estado: "ok",
      ver,
      nombre: alerta.nombre,
      envios:
        pendientes.length === 0
          ? alerta.destinatarios.map((d) => ({
              correo: enmascarar(d.email),
              resultado: "espera" as const,
            }))
          : await mandarConfirmaciones(correo.config, alerta, pendientes),
    };
  } catch (error) {
    registrarFallo("reenviar confirmación", error);
    return aviso("No pudimos reenviar. Inténtalo de nuevo.");
  }
}
