import { enmascarar } from "@radar-guatecompras/core/alerta-borrador";
import { MODALIDADES_ABIERTAS } from "@radar-guatecompras/core/modalidades";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { CambiarEnlaces } from "@/components/v4/alerta/CambiarEnlaces";
import { FormularioAlerta } from "@/components/v4/alerta/FormularioAlerta";
import { alertaDelToken } from "@/lib/alertas";
import { opcionesDeAlerta } from "@/lib/formulario-alerta";
import { alertasAbiertas } from "@/lib/env";
import { aSearchParams, type ParametrosPagina } from "@/lib/search-params";
import "../alerta.css";

export const metadata: Metadata = {
  title: "Editar alerta",
  robots: { index: false },
};

export default async function PaginaEditarAlerta({
  searchParams,
}: {
  searchParams: ParametrosPagina;
}) {
  if (!alertasAbiertas()) {
    notFound();
  }
  const token = (await aSearchParams(searchParams)).get("t") ?? "";
  const alerta = await alertaDelToken(token, "editar");
  if (alerta === null) {
    return (
      <div className="empty" role="alert">
        <p className="strong">Este enlace ya no sirve.</p>
        <p>
          <Link className="lnk" href="/oportunidades">
            Ir a la bandeja
          </Link>
        </p>
      </div>
    );
  }
  const opciones = await opcionesDeAlerta();
  return (
    <>
      <div className="ph">
        <h1 className="t-page">Edita tu alerta</h1>
        <p className="t-sm mut">Los cambios valen desde el próximo aviso.</p>
      </div>
      <FormularioAlerta
        token={token}
        rubros={opciones.rubros}
        destinatarios={alerta.destinatarios.map((d) => ({
          id: d.id,
          correo: enmascarar(d.email),
          confirmado: d.estado === "confirmado",
        }))}
        inicial={{
          palabras: alerta.palabras,
          excluir: alerta.excluir,
          todoElPais: alerta.departamentos.length === 0,
          departamentos: alerta.departamentos,
          rubros: alerta.rubros,
          unidades: opciones.unidades(alerta.unidades),
          modalidades:
            alerta.modalidades.length === 0
              ? [...MODALIDADES_ABIERTAS]
              : alerta.modalidades,
          frecuencia: alerta.frecuencia,
        }}
      />
      <CambiarEnlaces token={token} />
    </>
  );
}
