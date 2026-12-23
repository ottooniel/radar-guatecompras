import {
  destinatarioQueResponde,
  leerAlerta,
  tituloDeCompra,
} from "@radar-guatecompras/core/alertas";
import { aTitulo } from "@radar-guatecompras/core/titulo";
import type { Metadata } from "next";
import Link from "next/link";
import { AccionDeCorreo } from "@/components/v4/alerta/AccionDeCorreo";
import { EnlaceMuerto } from "@/components/v4/alerta/EnlaceMuerto";
import { Resumen } from "@/components/v4/alerta/Resumen";
import { idDeCorreo } from "@/lib/alertas";
import { obtenerPool } from "@/lib/db";
import { aSearchParams, type ParametrosPagina } from "@/lib/search-params";
import { responderCorreo } from "../acciones";
import { unidadesDe } from "../unidades";

export const metadata: Metadata = {
  title: "¿Te sirve esta compra?",
  robots: { index: false },
};

export default async function PaginaRespuesta({
  searchParams,
}: {
  searchParams: ParametrosPagina;
}) {
  const parametros = await aSearchParams(searchParams);
  const t = parametros.get("t") ?? "";
  const nog = parametros.get("nog") ?? "";
  const r = parametros.get("r");
  const leido = idDeCorreo(t, "responder");
  if (leido === null || !/^\d{1,15}$/.test(nog) || (r !== "si" && r !== "no")) {
    return <EnlaceMuerto />;
  }
  const db = obtenerPool();
  const destinatario = await destinatarioQueResponde(db, leido.id, nog);
  if (destinatario === null) {
    return <EnlaceMuerto />;
  }
  const alerta = await leerAlerta(db, destinatario.alertaId);
  const titulo = aTitulo(await tituloDeCompra(db, nog)) || `Compra NOG ${nog}`;
  const si = r === "si";
  return (
    <AccionDeCorreo
      key={r}
      accion={responderCorreo}
      campos={{ t, nog, r }}
      antes={{
        titulo: si ? "¿Esta compra sí te sirve?" : "¿Esta compra no te sirve?",
        cuerpo: `Alerta «${destinatario.alerta}». Confirma tu respuesta.`,
      }}
      boton={si ? "Sí, me sirve" : "No me sirve"}
      botonEnviando="Guardando…"
      pie="Tu respuesta nos ayuda a mejorar tus avisos. No oculta ninguna compra."
    >
      <p>
        <Link className="lnk" href={`/oportunidades/${nog}`}>
          {titulo}
        </Link>
      </p>
      {alerta && (
        <Resumen alerta={alerta} unidades={await unidadesDe(alerta)} />
      )}
      <p>
        <Link
          className="lnk"
          href={`/alertas/respuesta?${new URLSearchParams({ t, nog, r: si ? "no" : "si" })}`}
          replace
        >
          {si ? "Mejor responder que no" : "Mejor responder que sí"}
        </Link>
      </p>
    </AccionDeCorreo>
  );
}
