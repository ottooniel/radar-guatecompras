import { enmascarar } from "@radar-guatecompras/core/alerta-borrador";
import { destinatarioDeCorreo } from "@radar-guatecompras/core/alertas";
import type { Metadata } from "next";
import {
  AccionDeCorreo,
  Contenido,
} from "@/components/v4/alerta/AccionDeCorreo";
import { EnlaceMuerto } from "@/components/v4/alerta/EnlaceMuerto";
import { idDeCorreo } from "@/lib/alertas";
import { obtenerPool } from "@/lib/db";
import { aSearchParams, type ParametrosPagina } from "@/lib/search-params";
import "../../oportunidades/alerta/alerta.css";
import { bajaDesdeCorreo } from "../acciones";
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
    return (
      <div className="ok">
        <Contenido vista={DE_BAJA} />
      </div>
    );
  }
  return (
    <AccionDeCorreo
      accion={bajaDesdeCorreo}
      campos={{ t }}
      antes={{
        titulo: "¿Dejar de recibir esta alerta?",
        cuerpo: `Ya no mandaremos el correo de «${destinatario.alerta}» a ${enmascarar(destinatario.email)}.`,
      }}
      boton="Dejar de recibir"
      botonEnviando="Dando de baja…"
    />
  );
}
