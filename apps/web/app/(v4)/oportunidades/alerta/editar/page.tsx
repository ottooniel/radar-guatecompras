import { enmascarar } from "@radar-guatecompras/core/alerta-borrador";
import { enlaceDeAlerta } from "@radar-guatecompras/core/alertas";
import { MODALIDADES_ABIERTAS } from "@radar-guatecompras/core/modalidades";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { CambiarEnlaces } from "@/components/v4/alerta/CambiarEnlaces";
import { FormularioAlerta } from "@/components/v4/alerta/FormularioAlerta";
import { Icono } from "@/components/v4/iconos";
import { alertaDelToken, configDeCorreo } from "@/lib/alertas";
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
      <div className="alerta">
        <div className="listo" role="alert">
          <h1 className="t-page">Este enlace ya no sirve</h1>
          <p>
            Puede que haya vencido o que lo hayas cambiado. Usa el del correo
            más reciente.
          </p>
          <div className="acts">
            <Link className="btn btn-pri" href="/oportunidades">
              Ver concursos abiertos
            </Link>
          </div>
        </div>
      </div>
    );
  }
  const opciones = await opcionesDeAlerta();
  // alertaDelToken ya comprobó que hay secreto.
  const correo = configDeCorreo();
  const ver =
    correo.ok &&
    enlaceDeAlerta(correo.config.secreto, "ver", alerta, new Date());
  return (
    <div className="alerta">
      <Link className="volver" href="/oportunidades">
        <Icono nombre="back" />
        Volver a concursos abiertos
      </Link>
      <div className="ph">
        <h1 className="t-page">Edita tu alerta</h1>
        <p className="mut">Los cambios valen desde el próximo aviso.</p>
        {ver && (
          <Link className="lnk" href={`/oportunidades?alerta=${ver}`}>
            Ver la bandeja de esta alerta
          </Link>
        )}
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
    </div>
  );
}
