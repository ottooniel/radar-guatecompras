import { palabrasDeBusqueda } from "@radar-guatecompras/core/alerta-borrador";
import {
  consultaDeAlerta,
  leerRespuestas,
  type Alerta,
} from "@radar-guatecompras/core/alertas";
import { patronesDe, valoresDe } from "@radar-guatecompras/core/modalidades";
import { buscarAbiertas } from "@radar-guatecompras/core/oportunidades";
import {
  leerBandeja,
  MAX_GUARDADAS,
  type BusquedaBandeja,
} from "@radar-guatecompras/core/parametros";
import { leerTamanoUi } from "@/lib/pagina-ui";
import type { Metadata } from "next";
import { Bandeja, BandejaInvalida } from "@/components/v4/Bandeja";
import { leerActualizacionSegura } from "@/lib/actualizacion";
import { leerAhora } from "@/lib/ahora";
import { alertaDelToken } from "@/lib/alertas";
import { obtenerPool } from "@/lib/db";
import { alertasAbiertas } from "@/lib/env";
import {
  consultaAmpliada,
  opcionesDeAlerta,
  palabrasBuscables,
} from "@/lib/formulario-alerta";
import { aSearchParams, type ParametrosPagina } from "@/lib/search-params";
import "./bandeja.css";

export const metadata: Metadata = {
  title: "Oportunidades",
  robots: { index: false },
  alternates: { canonical: "/oportunidades" },
};

export default async function PaginaOportunidades({
  searchParams,
}: {
  searchParams: ParametrosPagina;
}) {
  const ahora = leerAhora();
  const search = await aSearchParams(searchParams);
  const token = search.get("alerta");
  const alerta = token === null ? null : await alertaDelToken(token, "ver");
  if (alerta !== null) {
    // Los filtros son los de la alerta; de la URL solo pestaña, página y grupo.
    for (const clave of [...search.keys()]) {
      if (!["vista", "orden", "pagina", "nog", "grupo"].includes(clave)) {
        search.delete(clave);
      }
    }
    search.set("vista", search.get("vista") ?? "nuevas");
  }
  const leido = leerBandeja(search, "todas");
  if ((token !== null && alerta === null) || !leido.ok) {
    return (
      <BandejaInvalida
        error={leido.ok ? "El enlace de la alerta ya no sirve" : leido.error}
        actualizacion={await leerActualizacionSegura()}
        ahora={ahora}
      />
    );
  }
  const busqueda =
    alerta === null ? leido.busqueda : conAlerta(leido.busqueda, alerta);
  if (!search.has("orden") && !busqueda.q) busqueda.orden = "cierre";
  // Como en la alerta: una frase pide todas sus palabras y la coma separa
  // alternativas.
  const palabras = alerta?.palabras ?? palabrasDeBusqueda(busqueda.q);
  const por = leerTamanoUi(search.get("por"));
  const pool = obtenerPool();
  const enGuardadas = busqueda.vista === "guardadas";
  const [pagina, guardadas, actualizacion, opciones, visibles] =
    await Promise.all([
      buscarAbiertas(pool, {
        ...(alerta === null
          ? {
              palabras,
              departamentos: busqueda.departamentos,
              excluir: busqueda.excluir,
              rubros: busqueda.rubros,
              unidades: busqueda.unidades,
              modalidades: patronesDe(busqueda.modalidades),
            }
          : consultaDeAlerta(alerta)),
        contarModalidades: alerta === null && !enGuardadas,
        soloNuevas: busqueda.vista === "nuevas",
        // v4.2: las compras casi iguales van en una fila; «Ver las N» las abre.
        agrupar: !enGuardadas,
        grupo: enGuardadas ? null : busqueda.grupo,
        orden: busqueda.orden,
        porProducto: true,
        pagina: busqueda.pagina,
        // En «Guardadas» solo hacen falta los conteos de las otras pestañas.
        limit: enGuardadas ? 0 : por,
        ahora,
      }),
      enGuardadas
        ? buscarAbiertas(pool, {
            nogs: busqueda.nogs,
            porProducto: true,
            pagina: 1,
            limit: MAX_GUARDADAS,
            ahora,
          })
        : null,
      leerActualizacionSegura(),
      opcionesDeAlerta(busqueda.unidades),
      // La consulta original permite distinguir una búsqueda vacía de una sin filtros.
      palabras.length > 1 ? palabrasBuscables(palabras) : palabras,
    ]);
  // Sin filas puede ser que el grupo cerró o que los filtros o «Nuevos» lo
  // dejan fuera: no se dice «ya cerraron» de algo que sigue abierto.
  const grupoAbierto =
    !enGuardadas &&
    busqueda.grupo !== null &&
    pagina.compras.length === 0 &&
    (
      await buscarAbiertas(pool, {
        grupo: busqueda.grupo,
        pagina: 1,
        limit: 1,
        ahora,
      })
    ).compras.length > 0;
  return (
    <Bandeja
      ordenExplicito={search.has("orden")}
      grupoAbierto={grupoAbierto}
      busqueda={busqueda}
      palabras={pagina.consultaVacia ? [] : visibles}
      ampliada={
        alerta === null &&
        !enGuardadas &&
        pagina.total === 0 &&
        !pagina.consultaVacia
          ? await consultaAmpliada(visibles)
          : null
      }
      pagina={pagina}
      guardadas={guardadas}
      tamano={por}
      por={por}
      actualizacion={actualizacion}
      ahora={ahora}
      alertas={alertasAbiertas()}
      opciones={opciones}
      alerta={
        alerta === null || token === null
          ? undefined
          : {
              ver: token,
              nombre: alerta.nombre,
              frecuencia: alerta.frecuencia,
              activa: alerta.destinatarios.some(
                (d) => d.estado === "confirmado",
              ),
              respuestas: await leerRespuestas(
                pool,
                alerta.id,
                (guardadas ?? pagina).compras.map((c) => c.nog),
              ),
            }
      }
    />
  );
}

function conAlerta(base: BusquedaBandeja, alerta: Alerta): BusquedaBandeja {
  return {
    ...base,
    q: alerta.palabras.join(", "),
    excluir: alerta.excluir.join(", ") || null,
    departamentos: alerta.departamentos,
    rubros: alerta.rubros,
    unidades: alerta.unidades,
    modalidades: valoresDe(alerta.modalidades),
  };
}
