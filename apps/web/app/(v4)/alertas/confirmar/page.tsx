import { enmascarar } from "@radar-guatecompras/core/alerta-borrador";
import { leerAlerta, leerDestinatario } from "@radar-guatecompras/core/alertas";
import { verificar } from "@radar-guatecompras/core/tokens";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Hecho } from "@/components/v4/alerta/AccionDeCorreo";
import { Confirmar } from "@/components/v4/alerta/Confirmar";
import { Resumen } from "@/components/v4/alerta/Resumen";
import { configDeCorreo } from "@/lib/alertas";
import { obtenerPool } from "@/lib/db";
import { alertasAbiertas } from "@/lib/env";
import { aSearchParams, type ParametrosPagina } from "@/lib/search-params";
import { unidadesDe } from "../unidades";
import { ENLACE_VENCIDO, YA_CONFIRMADO } from "./mensajes";

export const metadata: Metadata = {
  title: "Confirma tu alerta",
  robots: { index: false },
};

/** Solo muestra: abrir el enlace no confirma (los antivirus los abren). */
export default async function PaginaConfirmar({
  searchParams,
}: {
  searchParams: ParametrosPagina;
}) {
  if (!alertasAbiertas()) {
    notFound();
  }
  const token = (await aSearchParams(searchParams)).get("t") ?? "";
  const correo = configDeCorreo();
  const id = correo.ok
    ? (verificar(correo.config.secreto, token, "confirmar", new Date())?.id ??
      null)
    : null;
  const db = obtenerPool();
  const destinatario = id === null ? null : await leerDestinatario(db, id);
  const alerta =
    destinatario === null ? null : await leerAlerta(db, destinatario.alertaId);
  if (destinatario?.estado === "confirmado") {
    return (
      <Hecho
        vista={{
          titulo: YA_CONFIRMADO,
          cuerpo: "No tienes que hacer nada más.",
          enlace: { texto: "Ver concursos abiertos", href: "/oportunidades" },
        }}
      />
    );
  }
  if (destinatario === null || alerta === null) {
    return (
      <>
        <div role="alert">
          <Hecho
            vista={{
              titulo: "No pudimos abrir este enlace",
              cuerpo: correo.ok ? ENLACE_VENCIDO : correo.mensaje,
              enlace: {
                texto: "Crear una alerta nueva",
                href: "/oportunidades/alerta",
              },
            }}
          />
        </div>
        <p className="nota">
          Si ya tienes una alerta activa, cada correo trae sus propios enlaces
          para pausarla o darte de baja.
        </p>
      </>
    );
  }
  return (
    <Confirmar token={token}>
      <h1>Confirma tu correo</h1>
      <p className="lead">
        Alerta para <b>{enmascarar(destinatario.email)}</b>
      </p>
      <Resumen alerta={alerta} unidades={await unidadesDe(alerta)} />
    </Confirmar>
  );
}
