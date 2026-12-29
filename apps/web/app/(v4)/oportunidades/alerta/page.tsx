import {
  MODALIDADES_CHICAS,
  patronesDe,
} from "@radar-guatecompras/core/modalidades";
import {
  MAX_TEXTO,
  palabrasDeBusqueda,
} from "@radar-guatecompras/core/alerta-borrador";
import { leerBandeja } from "@radar-guatecompras/core/parametros";
import { separarPalabras } from "@radar-guatecompras/core/oportunidades";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormularioAlerta } from "@/components/v4/alerta/FormularioAlerta";
import { Icono } from "@/components/v4/iconos";
import { configDeCorreo } from "@/lib/alertas";
import { opcionesDeAlerta, palabrasBuscables } from "@/lib/formulario-alerta";
import { alertasAbiertas } from "@/lib/env";
import { aSearchParams, type ParametrosPagina } from "@/lib/search-params";
import "./alerta.css";

export const metadata: Metadata = {
  title: "Crea tu alerta",
  robots: { index: false },
};

/** Crear alerta (O3). Se precarga con la búsqueda de la bandeja. */
export default async function PaginaCrearAlerta({
  searchParams,
}: {
  searchParams: ParametrosPagina;
}) {
  if (!alertasAbiertas()) {
    notFound();
  }
  const search = await aSearchParams(searchParams);
  search.delete("vista");
  search.delete("pagina");
  // De dónde vino, para volver sin perder la búsqueda. Solo rutas de aquí.
  const desde = search.get("desde") ?? "";
  search.delete("desde");
  const volver = /^\/oportunidades(?:\/\d+)?(?:\?|$)/u.test(desde)
    ? desde
    : "/oportunidades";
  // De Inicio: el texto tal como se escribió. Manda sobre `q`.
  const vendes = search.get("vendes");
  if (vendes !== null) {
    search.delete("vendes");
    search.delete("q");
  }
  // Una búsqueda que no vale deja el formulario vacío.
  const leido = leerBandeja(search);
  const b = leido.ok ? leido.busqueda : null;
  const correo = configDeCorreo();
  const [opciones, palabras] = await Promise.all([
    opcionesDeAlerta(b?.unidades ?? []),
    // Tal como las separó la bandeja: quitar signos aquí cambia la búsqueda.
    palabrasBuscables(palabrasDeBusqueda(b?.q)),
  ]);
  return (
    <div className="alerta">
      <Link className="volver" href={volver}>
        <Icono nombre="back" />
        {volver.startsWith("/oportunidades/")
          ? "Volver al concurso"
          : "Volver a concursos abiertos"}
      </Link>
      <div className="ph">
        <h1 className="t-page">Crea tu alerta</h1>
        <p className="mut">Dinos qué vendes y a qué correo te avisamos.</p>
      </div>
      {correo.ok ? (
        <FormularioAlerta
          rubros={opciones.rubros}
          volver={volver}
          porOmision={!b?.modalidades.length}
          inicial={{
            texto: vendes?.slice(0, MAX_TEXTO),
            palabras,
            excluir: separarPalabras(b?.excluir),
            todoElPais: (b?.departamentos.length ?? 0) === 0,
            departamentos: b?.departamentos ?? [],
            rubros: b?.rubros ?? [],
            unidades: opciones.unidades,
            modalidades: patronesDe(
              b?.modalidades.length ? b.modalidades : MODALIDADES_CHICAS,
            ),
            frecuencia: "diaria",
          }}
        />
      ) : (
        <p className="empty strong">{correo.mensaje}</p>
      )}
    </div>
  );
}
