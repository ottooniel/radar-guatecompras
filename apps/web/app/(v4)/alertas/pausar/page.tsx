import { finDePausa, leerAlerta } from "@radar-guatecompras/core/alertas";
import type { Metadata } from "next";
import { AccionDeCorreo } from "@/components/v4/alerta/AccionDeCorreo";
import { EnlaceMuerto } from "@/components/v4/alerta/EnlaceMuerto";
import { Resumen } from "@/components/v4/alerta/Resumen";
import { idDeCorreo } from "@/lib/alertas";
import { obtenerPool } from "@/lib/db";
import { aSearchParams, type ParametrosPagina } from "@/lib/search-params";
import { pausarDesdeCorreo } from "../acciones";
import { unidadesDe } from "../unidades";
import { hastaCuando } from "../vistas";

export const metadata: Metadata = {
  title: "Pausar una alerta",
  robots: { index: false },
};

export default async function PaginaPausar({
  searchParams,
}: {
  searchParams: ParametrosPagina;
}) {
  const t = (await aSearchParams(searchParams)).get("t") ?? "";
  const leido = idDeCorreo(t, "pausar");
  const alerta =
    leido === null ? null : await leerAlerta(obtenerPool(), leido.id);
  if (
    alerta === null ||
    alerta.enlacesVersion !== leido?.version ||
    alerta.estado === "pendiente"
  ) {
    return <EnlaceMuerto />;
  }
  return (
    <AccionDeCorreo
      accion={pausarDesdeCorreo}
      campos={{ t }}
      antes={{
        titulo: "¿Pausar esta alerta una semana?",
        cuerpo: `No mandamos el correo de «${alerta.nombre}» hasta el ${hastaCuando(finDePausa(new Date()))}, a ninguno de sus destinatarios. Después vuelve sola.`,
      }}
      boton="Pausar una semana"
      botonEnviando="Pausando…"
      pie="La búsqueda queda guardada mientras la alerta está en pausa."
    >
      <Resumen alerta={alerta} unidades={await unidadesDe(alerta)} />
    </AccionDeCorreo>
  );
}
