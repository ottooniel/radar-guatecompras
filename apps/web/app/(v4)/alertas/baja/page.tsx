import { enmascarar } from "@radar-guatecompras/core/alerta-borrador";
import {
  destinatarioDeCorreo,
  leerAlerta,
} from "@radar-guatecompras/core/alertas";
import type { Metadata } from "next";
import { AccionDeCorreo, Hecho } from "@/components/v4/alerta/AccionDeCorreo";
import { EnlaceMuerto } from "@/components/v4/alerta/EnlaceMuerto";
import { Resumen } from "@/components/v4/alerta/Resumen";
import { idDeCorreo } from "@/lib/alertas";
import { obtenerPool } from "@/lib/db";
import { aSearchParams, type ParametrosPagina } from "@/lib/search-params";
import { bajaDesdeCorreo } from "../acciones";
import { unidadesDe } from "../unidades";
import { DE_BAJA } from "../vistas";

export const metadata: Metadata = {
  title: "Dejar de recibir una alerta",
  robots: { index: false },
};

export default async function PaginaBaja({
  searchParams,
}: {
  searchParams: ParametrosPagina;
}) {
  const t = (await aSearchParams(searchParams)).get("t") ?? "";
  const leido = idDeCorreo(t, "baja");
  const destinatario =
    leido === null ? null : await destinatarioDeCorreo(obtenerPool(), leido.id);
  if (destinatario === null) {
    return <EnlaceMuerto />;
  }
  if (destinatario.estado === "baja") {
    return <Hecho vista={DE_BAJA} />;
  }
  const alerta = await leerAlerta(obtenerPool(), destinatario.alertaId);
  return (
    <AccionDeCorreo
      accion={bajaDesdeCorreo}
      campos={{ t }}
      antes={{
        titulo: "¿Dejar de recibir esta alerta?",
        cuerpo: (
          <>
            Ya no mandaremos el correo de «{destinatario.alerta}» a{" "}
            <b>{enmascarar(destinatario.email)}</b>.
          </>
        ),
      }}
      boton="Dejar de recibir"
      botonEnviando="Dando de baja…"
      pie="Puedes crear otra alerta cuando quieras."
    >
      {alerta && (
        <Resumen alerta={alerta} unidades={await unidadesDe(alerta)} />
      )}
    </AccionDeCorreo>
  );
}
