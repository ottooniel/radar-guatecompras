import { enmascarar } from "@radar-guatecompras/core/alerta-borrador";
import { leerAlerta, leerDestinatario } from "@radar-guatecompras/core/alertas";
import { verificar } from "@radar-guatecompras/core/tokens";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Confirmar } from "@/components/v4/alerta/Confirmar";
import { configDeCorreo } from "@/lib/alertas";
import { obtenerPool } from "@/lib/db";
import { alertasAbiertas } from "@/lib/env";
import { aSearchParams, type ParametrosPagina } from "@/lib/search-params";
import "../../oportunidades/alerta/alerta.css";
import { ENLACE_VENCIDO, YA_CONFIRMADO } from "./mensajes";

export const metadata: Metadata = {
  title: "Confirma tu alerta",
  robots: { index: false },
};

const LISTA = new Intl.ListFormat("es", { type: "conjunction" });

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
      <div className="ok">
        <h1 className="t-page">{YA_CONFIRMADO}</h1>
        <p>
          <Link className="lnk" href="/oportunidades">
            Ir a la bandeja
          </Link>
        </p>
      </div>
    );
  }
  if (destinatario === null || alerta === null) {
    return (
      <div className="ok" role="alert">
        <h1 className="t-page">No pudimos abrir este enlace</h1>
        <p>{correo.ok ? ENLACE_VENCIDO : correo.mensaje}</p>
        <p>
          <Link className="lnk" href="/oportunidades/alerta">
            Crear una alerta
          </Link>
        </p>
      </div>
    );
  }
  return (
    <div className="ok">
      <h1 className="t-page">Confirma tu correo</h1>
      <p>
        Alerta para <b className="strong">{enmascarar(destinatario.email)}</b>
      </p>
      <dl className="kv">
        <dt>Vendes</dt>
        <dd>{alerta.palabras.join(", ")}</dd>
        <dt>Entregas en</dt>
        <dd>
          {alerta.departamentos.length === 0
            ? "Todo el país"
            : LISTA.format(alerta.departamentos)}
        </dd>
        {alerta.excluir.length > 0 && (
          <>
            <dt>No te avisamos de</dt>
            <dd>{alerta.excluir.join(", ")}</dd>
          </>
        )}
        {alerta.rubros.length > 0 && (
          <>
            <dt>Rubro aproximado</dt>
            <dd>{alerta.rubros.join(", ")}</dd>
          </>
        )}
        <dt>Cada cuánto</dt>
        <dd>
          {alerta.frecuencia === "diaria" ? "Diario" : "Semanal, los lunes"}
        </dd>
      </dl>
      <Confirmar token={token} />
    </div>
  );
}
