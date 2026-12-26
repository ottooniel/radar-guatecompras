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
  cambiarEnlaces,
  crearAlerta,
  editarAlerta,
  enlaceDeAlerta,
  ErrorDeCorreos,
  leerAlerta,
  LimiteDeAbuso,
  pendientesVigentes,
  type Envio,
} from "@radar-guatecompras/core/alertas";
import { huellaDeIp } from "@radar-guatecompras/core/tokens";
import { headers } from "next/headers";
import {
  alertaDelToken,
  configDeCorreo,
  mandarConfirmaciones,
} from "@/lib/alertas";
import { palabrasBuscables } from "@/lib/formulario-alerta";
import { obtenerPool } from "@/lib/db";
import {
  aFormulario,
  leerValores,
  type Valores,
} from "@/components/v4/alerta/valores";
import { alertasAbiertas, AVISO_APAGADAS, ipDeVisitante } from "@/lib/env";
import { registrarFallo } from "@/lib/http";

export type Resultado =
  | {
      estado: "ok";
      /** Token de ver; `null` solo para la trampa. */
      ver: string | null;
      /** Al editar, el enlace vigente (cambia si cambió la versión). */
      editar?: string;
      nombre: string;
      envios: Envio[];
    }
  | { estado: "errores"; errores: Errores }
  | { estado: "aviso"; mensaje: string };

const aviso = (mensaje: string): Resultado => ({ estado: "aviso", mensaje });
const sinProducto: Resultado = {
  estado: "errores",
  errores: {
    palabras: "Escribe un producto o servicio, por ejemplo «escritorios»",
  },
};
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
    leido.data.palabras = await palabrasBuscables(leido.data.palabras);
    if (leido.data.palabras.length === 0) {
      return sinProducto;
    }
    const ip = ipDeVisitante(await headers());
    const creada = await crearAlerta(
      db,
      leido.data,
      new Date(),
      ip ? huellaDeIp(correo.config.secreto, ip) : null,
    );
    const alerta = (await leerAlerta(db, creada.id))!;
    return {
      estado: "ok",
      ver: enlaceDeAlerta(correo.config.secreto, "ver", alerta, new Date()),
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
    leido.data.palabras = await palabrasBuscables(leido.data.palabras);
    if (leido.data.palabras.length === 0) {
      return sinProducto;
    }
    const nuevos = await editarAlerta(db, antes.id, leido.data, new Date());
    const alerta = (await leerAlerta(db, antes.id))!;
    return {
      estado: "ok",
      ver: enlaceDeAlerta(correo.config.secreto, "ver", alerta, new Date()),
      editar: enlaceDeAlerta(
        correo.config.secreto,
        "editar",
        alerta,
        new Date(),
      ),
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

/**
 * Crear o editar sin JavaScript: el navegador manda el formulario entero y la
 * página vuelve con lo escrito y el resultado.
 */
export async function enviarSinJavaScript(
  _antes: { resultado: Resultado; valores: Valores } | null,
  datos: FormData,
): Promise<{ resultado: Resultado; valores: Valores }> {
  const valores = leerValores(datos);
  const token = datos.get("t");
  if (token === null) {
    const formulario = aFormulario(valores, { palabras: [], excluir: [] });
    const trampa = String(datos.get("sitio_web") ?? "");
    return { resultado: await crear(formulario, trampa), valores };
  }
  try {
    // Con las guardadas, una frase como «agua y jabón» no se parte.
    const antes = await alertaDelToken(String(token), "editar");
    return {
      resultado:
        antes === null
          ? aviso(alertasAbiertas() ? ENLACE_MALO : AVISO_APAGADAS)
          : await editar(String(token), aFormulario(valores, antes)),
      valores,
    };
  } catch (error) {
    registrarFallo("editar alerta sin JavaScript", error);
    return { resultado: aviso(FALLO), valores };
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
    const pendientes = await pendientesVigentes(
      obtenerPool(),
      alerta.id,
      new Date(),
    );
    if (
      pendientes.length === 0 &&
      alerta.destinatarios.some((d) => d.estado === "pendiente")
    ) {
      return aviso("Ese pedido venció. Crea la alerta de nuevo.");
    }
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

/** «Cambiar mis enlaces»: devuelve los nuevos para este navegador. */
export async function renovarEnlaces(
  token: string,
): Promise<
  { ok: true; ver: string; editar: string } | { ok: false; mensaje: string }
> {
  if (!alertasAbiertas()) {
    return { ok: false, mensaje: AVISO_APAGADAS };
  }
  const correo = configDeCorreo();
  if (!correo.ok) {
    return { ok: false, mensaje: correo.mensaje };
  }
  try {
    const alerta = await alertaDelToken(String(token), "editar");
    if (alerta === null) {
      return { ok: false, mensaje: ENLACE_MALO };
    }
    await cambiarEnlaces(obtenerPool(), alerta.id);
    const nueva = { ...alerta, enlacesVersion: alerta.enlacesVersion + 1 };
    const { secreto } = correo.config;
    const ahora = new Date();
    return {
      ok: true,
      ver: enlaceDeAlerta(secreto, "ver", nueva, ahora),
      editar: enlaceDeAlerta(secreto, "editar", nueva, ahora),
    };
  } catch (error) {
    registrarFallo("cambiar enlaces", error);
    return {
      ok: false,
      mensaje: "No pudimos cambiarlos. Inténtalo de nuevo.",
    };
  }
}
