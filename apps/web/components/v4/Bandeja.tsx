import {
  DIAS_PUBLICACION_ABIERTA,
  MODALIDADES,
  VALORES_MODALIDAD,
  type ValorModalidad,
} from "@radar-guatecompras/core/modalidades";
import type {
  CompraAbierta,
  PaginaAbiertas,
} from "@radar-guatecompras/core/oportunidades";
import { MINIMO_PARA_MEDIANA } from "@radar-guatecompras/core/estimacion";
import {
  type BusquedaBandeja,
  type VistaBandeja,
} from "@radar-guatecompras/core/parametros";
import {
  PROMESAS,
  type Frecuencia,
} from "@radar-guatecompras/core/alerta-borrador";
import type { Respuesta } from "@radar-guatecompras/core/alertas";
import Link from "next/link";
import type { ReactNode } from "react";
import { puedeRepartirse } from "@/lib/coincidencias";
import { textoDatosAl } from "@/lib/fechas";
import { paginasDe, tamanosDe } from "@/lib/pagina-ui";
import { SinConfirmar, TusAlertas } from "./alerta/TusAlertas";
import { AvisoBandeja } from "./AvisoBandeja";
import { Departamento } from "./Departamento";
import { EnlaceFiltro } from "./EnlaceFiltro";
import { FilaCompra, FilaGrupo } from "./FilaCompra";
import { FiltroLocal } from "./FiltroLocal";
import { FiltrosRubroUnidad } from "./FiltrosRubroUnidad";
import { Icono } from "./iconos";
import { Orden } from "./Orden";
import { Paginacion } from "./Paginacion";
import { PasarFoco, Pendiente } from "./Pendiente";
import { Pestanas } from "./Pestanas";
import { Sirve } from "./Sirve";

/** La alerta cuya bandeja se está viendo. */
export interface AlertaDeBandeja {
  /** Token de ver: va en la URL de cada enlace. */
  ver: string;
  nombre: string;
  frecuencia: Frecuencia;
  /** Algún destinatario ya confirmó. */
  activa: boolean;
  respuestas: Record<string, Respuesta>;
}

export interface OpcionesDeFiltro {
  rubros: string[];
  /** Las unidades de la búsqueda, con su nombre. */
  unidades: { valor: string; nombre: string }[];
}

type Busqueda = BusquedaBandeja & {
  alerta?: string;
  por?: number;
  ordenExplicito?: boolean | undefined;
};

/**
 * Bandeja de oportunidades: búsqueda arriba, pestañas y
 * orden, la lista con el monto típico y, aparte, las que solo coinciden en
 * los productos. La explicación del monto va una vez, al final.
 */
export function Bandeja({
  busqueda,
  palabras,
  ampliada = null,
  pagina,
  guardadas,
  tamano,
  por,
  actualizacion,
  ahora,
  opciones = { rubros: [], unidades: [] },
  alerta,
  alertas = false,
  grupoAbierto = false,
  ordenExplicito,
}: {
  /** El grupo pedido tiene compras abiertas, pero no con estos filtros. */
  grupoAbierto?: boolean;
  ordenExplicito?: boolean;
  /** Alertas encendidas: sin esto no se ofrece ni se menciona ninguna. */
  alertas?: boolean;
  busqueda: BusquedaBandeja;
  /** Las frases que se buscaron: basta con una. Es lo que dicen los textos. */
  palabras: readonly string[];
  ampliada?: string | null;
  opciones?: OpcionesDeFiltro;
  alerta?: AlertaDeBandeja;
  /** Conteos y filas de la búsqueda. */
  pagina: PaginaAbiertas;
  /** Compras guardadas que siguen abiertas, sin filtros; solo en esa pestaña. */
  guardadas: PaginaAbiertas | null;
  tamano: number;
  /** Tamaño de página de la interfaz (10, 20 o 50). */
  por: number;
  actualizacion: string | null;
  ahora: Date;
}) {
  const { vista } = busqueda;
  const propia: Busqueda = {
    ...busqueda,
    alerta: alerta?.ver,
    por,
    ordenExplicito,
  };
  const { compras } = guardadas ?? pagina;
  const total =
    guardadas !== null
      ? guardadas.total
      : vista === "nuevas"
        ? pagina.nuevas
        : pagina.total;
  const cerradas =
    guardadas === null ? 0 : busqueda.nogs.length - guardadas.total;
  // Filas a paginar: un grupo de casi iguales cuenta una.
  const filas = guardadas === null ? (pagina.filas ?? total) : total;
  const enGrupo = guardadas === null && busqueda.grupo !== null;
  const zona =
    busqueda.departamentos.length === 0
      ? "todo el país"
      : LISTA.format(busqueda.departamentos);
  const conteo = cuenta(busqueda, palabras, total, zona);
  const notaGrupo = !enGrupo
    ? null
    : compras.length > 0
      ? filas === 1
        ? "Queda 1 compra abierta de este grupo."
        : `${numero(filas)} compras casi iguales: misma unidad, mismo día y mismo título salvo el número.`
      : busqueda.pagina > 1
        ? null
        : grupoAbierto
          ? "Ningún concurso de este grupo está en esta búsqueda."
          : "Estos concursos ya cerraron.";
  const yaCerraron =
    cerradas === 0
      ? ""
      : cerradas === 1
        ? "1 concurso guardado ya no está abierto."
        : `${numero(cerradas)} concursos guardados ya no están abiertos.`;
  // Lo que dice la pantalla de esta lista: es lo que se anuncia al cambiarla.
  const frase =
    guardadas !== null
      ? cuentaGuardados(total, yaCerraron)
      : (notaGrupo ??
        (total > 0 ? conteo : sinResultados(busqueda, palabras, pagina)));
  // Con «Más relevantes» separamos las coincidencias que necesitan los productos.
  const separar =
    guardadas === null &&
    busqueda.orden === "relevancia" &&
    palabras.length > 0 &&
    compras.some((c) => c.enTitulo);
  const titulo = separar ? compras.filter((c) => c.enTitulo) : compras;
  const productos = separar ? compras.filter((c) => !c.enTitulo) : [];
  const fila = (compra: CompraAbierta) =>
    compra.casiIguales > 0 ? (
      <FilaGrupo
        key={compra.nog}
        compra={compra}
        ahora={ahora}
        href={enlace({ ...propia, grupo: compra.nog }, vista)}
      />
    ) : (
      <FilaCompra
        key={compra.nog}
        compra={compra}
        meses={pagina.meses}
        ahora={ahora}
        volver={consulta(propia)}
        enGuardados={guardadas !== null}
        pie={
          alertas &&
          alerta &&
          guardadas === null && (
            <Sirve
              ver={alerta.ver}
              nog={compra.nog}
              inicial={alerta.respuestas[compra.nog] ?? null}
            />
          )
        }
      />
    );
  return (
    <div className="oportunidades">
      <Titulo
        actualizacion={actualizacion}
        total={vista === "guardadas" ? undefined : pagina.total}
        accion={alertas && !alerta && <Recibir busqueda={propia} />}
      />
      {alerta ? (
        <EstaAlerta
          alerta={alerta}
          busqueda={busqueda}
          opciones={opciones}
          zona={zona}
        />
      ) : (
        <>
          <FormBusqueda
            busqueda={propia}
            opciones={opciones}
            id="buscar"
            conteos={pagina.porModalidad}
          />
          {alertas && <TusAlertas />}
        </>
      )}
      <section className="list" aria-labelledby="titulo-lista">
        <h2 className="sr" id="titulo-lista">
          Concursos de la búsqueda
        </h2>
        <div className="tb">
          <Pestanas
            activa={vista}
            nogs={busqueda.nogs}
            pestanas={(["todas", "nuevas", "guardadas"] as const).map(
              (otra) => ({
                vista: otra,
                href: enlace({ ...propia, grupo: null }, otra),
                n:
                  otra === "nuevas"
                    ? pagina.nuevas
                    : otra === "todas"
                      ? pagina.total
                      : null,
              }),
            )}
          />
          {guardadas === null && (
            <Orden
              actual={busqueda.orden}
              campos={[
                ...new URLSearchParams(
                  enlace({ ...propia, ordenExplicito: false }, vista).split(
                    "?",
                  )[1],
                ),
              ]}
            />
          )}
        </div>
        <AvisoBandeja
          // Ordenada: los formularios pueden mandar los rubros en otro orden.
          clave={enlace({ ...propia, ordenExplicito: false, por: 10 }, vista)
            .split(/[?&]/)
            .sort()
            .join("&")}
          frase={frase}
          nogs={guardadas === null ? null : busqueda.nogs}
        />
        <div id="panel-compras">
          {guardadas !== null ? (
            <p className="cuenta t-sm mut">
              Se guardan solo en este navegador.
            </p>
          ) : (
            total > 0 && <p className="cuenta t-sm mut">{conteo}</p>
          )}
          {notaGrupo !== null && compras.length > 0 && (
            <p className="t-sm grp-nota">
              {notaGrupo}{" "}
              <EnlaceFiltro
                zona="panel-compras"
                className="lnk"
                href={enlace({ ...propia, grupo: null }, vista)}
                prefetch={false}
              >
                Ver todos los concursos
                <Pendiente zona="panel-compras" />
              </EnlaceFiltro>
            </p>
          )}
          {compras.length > 0 ? (
            <>
              {guardadas === null && (
                <div className="colh" aria-hidden="true">
                  <span>Concurso</span>
                  <span>Monto típico</span>
                  <span>Cierre de ofertas</span>
                </div>
              )}
              {guardadas !== null ? (
                <FiltroLocal etiqueta="Buscar en guardados">
                  <ListaCompras
                    titulo={titulo}
                    productos={productos}
                    separar={separar}
                    palabras={palabras}
                    fila={fila}
                  />
                </FiltroLocal>
              ) : (
                <ListaCompras
                  titulo={titulo}
                  productos={productos}
                  separar={separar}
                  palabras={palabras}
                  fila={fila}
                />
              )}
            </>
          ) : notaGrupo !== null ? (
            <div className="empty">
              <p className="strong">{notaGrupo}</p>
              <p>
                <EnlaceFiltro
                  zona="panel-compras"
                  className="lnk"
                  href={enlace({ ...propia, grupo: null }, "todas")}
                >
                  Ver todos los concursos
                </EnlaceFiltro>
              </p>
            </div>
          ) : total > 0 ? (
            <div className="empty">
              <p className="strong">Esta página no existe.</p>
              <p>
                <EnlaceFiltro
                  zona="panel-compras"
                  className="lnk"
                  href={enlace(propia, vista)}
                >
                  Ir a la primera página
                </EnlaceFiltro>
              </p>
            </div>
          ) : cerradas > 0 ? null : (
            <Vacio
              frase={frase}
              ampliada={ampliada}
              busqueda={propia}
              pagina={pagina}
            />
          )}
          {cerradas > 0 && <p className="more t-sm mut">{yaCerraron}</p>}
          {guardadas === null && compras.length > 0 && (
            <Paginas busqueda={propia} total={filas} tamano={tamano} />
          )}
        </div>
        {compras.length === 0 && total === 0 ? (
          <details className="nota how" id="como">
            <summary>
              Cómo se arma esta lista
              <svg
                className="i calc-chev"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path d="M6 9l6 6 6-6" />
              </svg>
            </summary>
            <NotaLista meses={pagina.meses} />
          </details>
        ) : (
          <p className="nota t-sm mut" id="como">
            <NotaLista meses={pagina.meses} />
          </p>
        )}
      </section>
    </div>
  );
}

function cuenta(
  busqueda: BusquedaBandeja,
  palabras: readonly string[],
  total: number,
  zona: string,
) {
  const nuevos = busqueda.vista === "nuevas";
  const sustantivo =
    total === 1
      ? nuevos
        ? "concurso nuevo"
        : "concurso abierto"
      : nuevos
        ? "concursos nuevos"
        : "concursos abiertos";
  const de = busqueda.modalidades.length === 0 ? "" : ` de ${cortas(busqueda)}`;
  const con = palabras.length === 0 ? "" : ` con ${entreComillas(palabras)}`;
  return `${numero(total)} ${sustantivo}${de}${con} en ${zona}.`;
}

/** «Guardados» no da el conteo en la lista: está en su pestaña. */
function cuentaGuardados(total: number, yaCerraron: string): string {
  const abiertos =
    total === 0
      ? ""
      : total === 1
        ? "1 concurso guardado abierto."
        : `${numero(total)} concursos guardados abiertos.`;
  return (
    [abiertos, yaCerraron].filter(Boolean).join(" ") ||
    "Todavía no guardas concursos."
  );
}

function sinResultados(
  busqueda: BusquedaBandeja,
  palabras: readonly string[],
  pagina: PaginaAbiertas,
): string {
  if (pagina.consultaVacia) {
    return `«${busqueda.q}» no tiene palabras que se puedan buscar.`;
  }
  if (busqueda.vista === "todas") {
    return hayBusqueda(busqueda)
      ? "No hay concursos abiertos con esta búsqueda."
      : "No hay concursos abiertos en los datos cargados.";
  }
  const de =
    (palabras.length === 0 ? "" : ` de ${O.format(palabras)}`) +
    (busqueda.modalidades.length === 0 ? "" : ` en ${cortas(busqueda)}`);
  const antes =
    pagina.nuevasDiaAnterior === 0
      ? "tampoco llegaron"
      : pagina.nuevasDiaAnterior === 1
        ? "llegó 1"
        : `llegaron ${numero(pagina.nuevasDiaAnterior)}`;
  return `No hubo concursos nuevos${de} desde ayer a las 7:00\u00a0a.\u00a0m. El día anterior ${antes}.`;
}

/** «compra directa y cotización» */
function cortas({ modalidades }: BusquedaBandeja): string {
  return LISTA.format(
    MODALIDADES.filter((m) => modalidades.includes(m.valor)).map((m) =>
      m.corto.toLocaleLowerCase("es"),
    ),
  );
}

/** Casi nunca hay subastas: su botón sale si hay alguna o si está elegida. */
const FILTROS_MODALIDAD: { valor: ValorModalidad | null; nombre: string }[] = [
  { valor: null, nombre: "Todas" },
  ...MODALIDADES.map((m) => ({ valor: m.valor, nombre: m.corto })),
];

/** Cada opción es un enlace, como las pestañas: sirve sin JS y con teclado. */
function FiltroModalidad({
  busqueda,
  conteos,
}: {
  busqueda: Busqueda;
  conteos: PaginaAbiertas["porModalidad"];
}) {
  return (
    <nav className="fmod" aria-labelledby="fmod-l">
      <span className="sr" id="fmod-l">
        Modalidad
      </span>
      <div className="fmod-o">
        {FILTROS_MODALIDAD.map(({ valor, nombre }) => {
          const activa =
            valor === null
              ? busqueda.modalidades.length === 0
              : busqueda.modalidades.includes(valor);
          if (valor === "subasta" && !activa && !conteos?.subasta) {
            return null;
          }
          return (
            <EnlaceFiltro
              key={nombre}
              zona="panel-compras"
              className="modalidad"
              href={enlace(
                {
                  ...busqueda,
                  modalidades: valor === null ? [] : [valor],
                  grupo: null,
                },
                busqueda.vista,
              )}
              scroll={false}
              prefetch={false}
              aria-current={activa ? "true" : undefined}
            >
              {nombre}{" "}
              {conteos && <span>{numero(conteos[valor ?? "todas"])}</span>}
              <Pendiente zona="panel-compras" />
            </EnlaceFiltro>
          );
        })}
      </div>
    </nav>
  );
}

/** Precarga la alerta con los filtros actuales. */
function Recibir({ busqueda }: { busqueda: Busqueda }) {
  const search = new URLSearchParams();
  const todas = busqueda.modalidades.length === 0;
  agregarFiltros(search, {
    ...busqueda,
    modalidades:
      todas && hayBusqueda(busqueda) ? VALORES_MODALIDAD : busqueda.modalidades,
  });
  search.set("desde", `/oportunidades?${consulta(busqueda)}`);
  const href = `/oportunidades/alerta?${search.toString()}`;
  return (
    <EnlaceFiltro
      className="btn btn-sec"
      href={href}
      modalidadesSiBusca={todas ? VALORES_MODALIDAD : undefined}
    >
      <Icono nombre="mail" />
      Crear alerta por correo
    </EnlaceFiltro>
  );
}

/** En la bandeja de una alerta: qué filtra y si ya avisa por correo. */
function EstaAlerta({
  alerta,
  busqueda,
  opciones,
  zona,
}: {
  alerta: AlertaDeBandeja;
  busqueda: BusquedaBandeja;
  opciones: OpcionesDeFiltro;
  zona: string;
}) {
  const partes = [
    busqueda.q ?? "Cualquier producto",
    zona.charAt(0).toLocaleUpperCase("es") + zona.slice(1),
    busqueda.excluir === null ? null : `Sin: ${busqueda.excluir}`,
    busqueda.modalidades.length === 0 ? null : `Modalidad: ${cortas(busqueda)}`,
    busqueda.rubros.length > 0
      ? `Rubro: ${LISTA.format(busqueda.rubros)}`
      : null,
    opciones.unidades.length > 0
      ? `Unidad: ${LISTA.format(opciones.unidades.map((u) => u.nombre))}`
      : null,
  ].filter((parte) => parte !== null);
  return (
    <section className="esta" aria-labelledby="titulo-alerta">
      <TusAlertas
        actual={{
          ver: alerta.ver,
          nombre: alerta.nombre,
          zona: partes[1] ?? "",
        }}
      />
      <h2 className="t-sec" id="titulo-alerta">
        Esta alerta: {alerta.nombre}
      </h2>
      <p className="t-sm mut">{partes.join(". ")}.</p>
      {busqueda.rubros.length > 0 && (
        <p className="t-sm mut3">
          Rubro aproximado, deducido de los productos; no es la categoría
          oficial.
        </p>
      )}
      {alerta.activa ? (
        <p className="t-sm mut">
          Te avisamos por correo. {PROMESAS[alerta.frecuencia]}
        </p>
      ) : (
        <SinConfirmar ver={alerta.ver} />
      )}
    </section>
  );
}

export function BandejaInvalida({
  error,
  actualizacion,
}: {
  error: string;
  actualizacion: string | null;
  /** Se conserva por compatibilidad; la v6.2 no lo usa. */
  ahora?: Date;
}) {
  return (
    <div className="oportunidades">
      <Titulo actualizacion={actualizacion} />
      <div className="empty" role="alert">
        <p className="strong">Ese enlace no es válido.</p>
        <p className="t-sm mut">{error}.</p>
        <p>
          <Link className="lnk" href="/oportunidades">
            Ver todas las compras abiertas
          </Link>
        </p>
      </div>
    </div>
  );
}

function Titulo({
  actualizacion,
  total,
  accion,
}: {
  actualizacion: string | null;
  total?: number;
  accion?: ReactNode;
}) {
  return (
    <header>
      <div className="cabecera">
        <h1 className="t-page">Concursos abiertos</h1>
        {accion}
      </div>
      <p className="mut">
        {total !== undefined && (
          <>
            <b>
              {numero(total)}{" "}
              {total === 1 ? "concurso abierto" : "concursos abiertos"}
            </b>{" "}
            ·{" "}
          </>
        )}
        <span className="stamp">{textoDatosAl(actualizacion)}</span>
      </p>
    </header>
  );
}

/**
 * Qué vende y dónde entrega: GET a /oportunidades, sin JS. Mantiene la
 * pestaña (salvo Guardadas, que no filtra) y el orden. El primer departamento
 * va en la lista; los demás de la búsqueda, como casillas marcadas que se
 * pueden desmarcar. Rubro, unidad y lo que se excluye, en «Más filtros».
 */
function FormBusqueda({
  busqueda,
  opciones,
  id,
  conteos,
}: {
  conteos: PaginaAbiertas["porModalidad"];
  busqueda: Busqueda;
  opciones: OpcionesDeFiltro;
  id: string;
}) {
  const n =
    busqueda.departamentos.length +
    busqueda.rubros.length +
    busqueda.unidades.length +
    Number(busqueda.excluir !== null);
  return (
    <form
      className="bsq"
      action="/oportunidades"
      method="get"
      role="search"
      aria-label="Tu búsqueda"
    >
      <div className="bsq-q">
        <Icono nombre="search" />
        <label className="sr" htmlFor={`${id}-q`}>
          Producto, servicio o NOG
        </label>
        {/* `key`: «Departamento» cambia la URL sin recargar; al volver atrás,
            los campos dicen lo que dice la URL. */}
        <input
          key={busqueda.q}
          className="in"
          id={`${id}-q`}
          name="q"
          type="search"
          maxLength={200}
          autoComplete="off"
          enterKeyHint="search"
          placeholder="Producto, servicio o NOG"
          defaultValue={busqueda.q ?? ""}
        />
        <button className="btn btn-pri" type="submit">
          Buscar
        </button>
      </div>
      {busqueda.vista !== "guardadas" && (
        <FiltroModalidad busqueda={busqueda} conteos={conteos} />
      )}
      <input className="sr abrir-filtros" type="checkbox" id="abrir-filtros" />
      <label className="btn btn-sec boton-filtros" htmlFor="abrir-filtros">
        Filtros{n > 0 && " (" + numero(n) + ")"}
      </label>
      <div className="bsq-d">
        <label className="sr" id={`${id}-d-l`} htmlFor={`${id}-d`}>
          Departamento
        </label>
        <Departamento
          id={`${id}-d`}
          labelledBy={`${id}-d-l`}
          actual={busqueda.departamentos[0] ?? ""}
        />
      </div>
      {busqueda.departamentos.length > 1 && (
        <fieldset className="bsq-todo tambien">
          <legend className="fl">También:</legend>
          {busqueda.departamentos.slice(1).map((departamento) => (
            <label key={departamento} className="chk">
              <input
                type="checkbox"
                name="departamento"
                value={departamento}
                defaultChecked
              />
              {departamento}
            </label>
          ))}
        </fieldset>
      )}
      <details
        className="bsq-todo mas"
        open={
          busqueda.excluir !== null ||
          busqueda.rubros.length + busqueda.unidades.length > 0
        }
      >
        <summary className="lnk">Más filtros</summary>
        <div className="bsq-mas">
          <div>
            <label className="fl" htmlFor={`${id}-x`}>
              Sin estas palabras <span className="opt">(opcional)</span>
            </label>
            <input
              key={busqueda.excluir}
              className="in"
              id={`${id}-x`}
              name="excluir"
              maxLength={200}
              autoComplete="off"
              defaultValue={busqueda.excluir ?? ""}
            />
          </div>
          <FiltrosRubroUnidad
            key={[...busqueda.rubros, ...busqueda.unidades].join("|")}
            id={id}
            rubros={opciones.rubros}
            elegidos={busqueda.rubros}
            unidades={opciones.unidades}
          />
          <button className="btn btn-pri" type="submit">
            Aplicar filtros
          </button>
        </div>
      </details>
      {busqueda.modalidades.map((modalidad) => (
        <input
          key={modalidad}
          type="hidden"
          name="modalidad"
          value={modalidad}
        />
      ))}
      {busqueda.vista !== "guardadas" && (
        <input type="hidden" name="vista" value={busqueda.vista} />
      )}
      {(busqueda.ordenExplicito ?? busqueda.orden !== "relevancia") && (
        <input type="hidden" name="orden" value={busqueda.orden} />
      )}
      {"por" in busqueda && busqueda.por !== 10 && (
        <input type="hidden" name="por" value={String(busqueda.por)} />
      )}
    </form>
  );
}

function Vacio({
  frase,
  ampliada,
  busqueda,
  pagina,
}: {
  frase: string;
  busqueda: Busqueda;
  ampliada: string | null;
  pagina: PaginaAbiertas;
}) {
  if (busqueda.vista === "guardadas") {
    return (
      <div className="empty">
        <p className="strong">{frase}</p>
        <p className="t-sm mut">
          Usa «Guardar» en un concurso para tenerlo a mano aquí.
        </p>
      </div>
    );
  }
  if (pagina.consultaVacia) {
    return (
      <div className="empty">
        <p className="strong">{frase}</p>
        <p className="t-sm mut">
          Usa el nombre de un producto o servicio, por ejemplo «escritorios».
        </p>
        <AccionesVacio />
      </div>
    );
  }
  if (busqueda.vista === "todas") {
    return (
      <div className="empty">
        <p className="strong">{frase}</p>
        <BuscarSueltas busqueda={busqueda} q={ampliada} />
        <QuitarModalidad busqueda={busqueda} />
        {hayBusqueda(busqueda) && <AccionesVacio />}
      </div>
    );
  }
  return (
    <div className="empty">
      <p className="strong">{frase}</p>
      {pagina.total > 0 && (
        <p>
          <EnlaceFiltro
            zona="panel-compras"
            className="lnk"
            href={enlace({ ...busqueda, grupo: null }, "todas")}
            scroll={false}
            prefetch={false}
          >
            Ver todos los abiertos
            <Pendiente zona="panel-compras" />
          </EnlaceFiltro>
        </p>
      )}
      {pagina.total === 0 && <BuscarSueltas busqueda={busqueda} q={ampliada} />}
      <QuitarModalidad busqueda={busqueda} />
      {hayBusqueda(busqueda) && pagina.total === 0 && <AccionesVacio />}
    </div>
  );
}

function BuscarSueltas({
  busqueda,
  q,
}: {
  busqueda: Busqueda;
  q: string | null;
}) {
  if (busqueda.alerta !== undefined || !q) {
    return null;
  }
  return (
    <p>
      <EnlaceFiltro
        zona="panel-compras"
        usarQDelEnlace
        className="lnk"
        href={enlace({ ...busqueda, q, grupo: null }, busqueda.vista)}
        scroll={false}
        prefetch={false}
      >
        {`Buscar cualquiera de estas palabras: ${q}`}
        <Pendiente zona="panel-compras" />
      </EnlaceFiltro>
    </p>
  );
}

/** En la bandeja de una alerta no: ahí el filtro es de la alerta. */
function QuitarModalidad({ busqueda }: { busqueda: Busqueda }) {
  if (busqueda.modalidades.length === 0 || busqueda.alerta !== undefined) {
    return null;
  }
  return (
    <p>
      <EnlaceFiltro
        zona="panel-compras"
        className="lnk"
        href={enlace(
          { ...busqueda, modalidades: [], grupo: null },
          busqueda.vista,
        )}
        scroll={false}
        prefetch={false}
      >
        Buscar en todas las modalidades
        <Pendiente zona="panel-compras" />
      </EnlaceFiltro>
    </p>
  );
}

const CHIPS_VACIO = ["guantes", "papelería", "cloro"] as const;

function AccionesVacio() {
  return (
    <>
      <div className="vacio-acc">
        <Link className="btn btn-pri" href="/oportunidades">
          Ver todos los concursos abiertos
          <PasarFoco />
        </Link>
      </div>
      <p className="t-sm mut">Prueba con otra palabra:</p>
      <div className="vacio-chips">
        {CHIPS_VACIO.map((chip) => (
          <Link
            key={chip}
            href={`/oportunidades?q=${encodeURIComponent(chip)}`}
          >
            {chip}
            <PasarFoco />
          </Link>
        ))}
      </div>
    </>
  );
}

function NotaLista({ meses }: { meses: number }) {
  return (
    <>
      Incluimos concursos vigentes que no han llegado a su fecha de cierre y, si
      no la publican, los de los últimos {DIAS_PUBLICACION_ABIERTA} días. El
      monto típico es lo adjudicado en compras con la misma descripción en todo
      el país {enUltimosMeses(meses)}; si hay menos de {MINIMO_PARA_MEDIANA} o
      el concurso pide varios productos, en compras de la misma unidad y el
      mismo rubro. Son montos totales, no precios por unidad. La dosis, el
      modelo o el tamaño pueden ser otros. El rubro lo deducimos de los
      productos y no es la categoría oficial. Con {MINIMO_PARA_MEDIANA} compras
      o más damos la mediana y dónde quedó la mitad. «Sin datos para comparar»:
      el concurso no publica su unidad o su rubro. La fecha de cierre es la
      publicada en los datos abiertos y puede cambiar: confírmala en
      Guatecompras antes de ofertar.{" "}
      <Link href="/analisis#calc" prefetch={false}>
        Cómo calculamos las cifras
      </Link>
    </>
  );
}

function ListaCompras({
  titulo,
  productos,
  separar,
  palabras,
  fila,
}: {
  titulo: CompraAbierta[];
  productos: CompraAbierta[];
  separar: boolean;
  palabras: readonly string[];
  fila: (compra: CompraAbierta) => ReactNode;
}) {
  const puedeSerMixta = palabras.some(puedeRepartirse);
  return (
    <>
      <ol
        className="rows items"
        aria-label={
          separar
            ? `Concursos con ${entreComillas(palabras)} en el título`
            : "Concursos"
        }
      >
        {titulo.map(fila)}
      </ol>
      {productos.length > 0 && (
        <section className="aparte" aria-labelledby="titulo-aparte">
          <h2 className="t-sec" id="titulo-aparte">
            {puedeSerMixta
              ? "Coincidencias en la lista de productos"
              : `${entreComillas(palabras)} aparece en sus productos, no en el título`}
          </h2>
          <p className="t-sm mut">
            {puedeSerMixta
              ? "Algunos términos también pueden aparecer en el título."
              : `Pueden pedir ${O.format(palabras)} junto con otras cosas.`}{" "}
            Revisa la lista de productos en Guatecompras.
          </p>
          <ol className="rows items" aria-labelledby="titulo-aparte">
            {productos.map(fila)}
          </ol>
        </section>
      )}
    </>
  );
}

function Paginas({
  busqueda,
  total,
  tamano,
}: {
  busqueda: Busqueda;
  total: number;
  tamano: number;
}) {
  const paginas = paginasDe(total, tamano);
  return (
    <Paginacion
      pagina={busqueda.pagina}
      total={total}
      tamano={tamano}
      zona="panel-compras"
      // Guardados no depende de la búsqueda.
      conBusqueda={busqueda.vista !== "guardadas"}
      anterior={
        busqueda.pagina > 1
          ? enlace(busqueda, busqueda.vista, busqueda.pagina - 1)
          : null
      }
      siguiente={
        busqueda.pagina < paginas
          ? enlace(busqueda, busqueda.vista, busqueda.pagina + 1)
          : null
      }
      tamanos={tamanosDe((por) =>
        enlace({ ...busqueda, por }, busqueda.vista, 1),
      )}
    />
  );
}

function hayBusqueda(busqueda: BusquedaBandeja): boolean {
  return (
    busqueda.q !== null ||
    busqueda.excluir !== null ||
    busqueda.departamentos.length > 0 ||
    busqueda.rubros.length > 0 ||
    busqueda.unidades.length > 0 ||
    busqueda.modalidades.length > 0
  );
}

/** La búsqueda de esta página, sin los NOG guardados (van en el navegador). */
function consulta(busqueda: Busqueda): string {
  return enlace(busqueda, busqueda.vista, busqueda.pagina).split("?")[1] ?? "";
}

function enlace(busqueda: Busqueda, vista: VistaBandeja, pagina = 1): string {
  const search = new URLSearchParams();
  if (busqueda.alerta !== undefined) {
    // Los filtros viven en la alerta, no en la URL.
    search.set("alerta", busqueda.alerta);
  } else {
    agregarFiltros(search, busqueda);
  }
  search.set("vista", vista);
  if (busqueda.ordenExplicito ?? busqueda.orden !== "relevancia") {
    search.set("orden", busqueda.orden);
  }
  if (busqueda.grupo !== null) {
    search.set("grupo", busqueda.grupo);
  }
  if (pagina > 1) {
    search.set("pagina", String(pagina));
  }
  if ((busqueda.por ?? 10) !== 10) {
    search.set("por", String(busqueda.por));
  }
  return `/oportunidades?${search.toString()}`;
}

function agregarFiltros(search: URLSearchParams, busqueda: Busqueda): void {
  if (busqueda.q !== null) {
    search.set("q", busqueda.q);
  }
  for (const departamento of busqueda.departamentos) {
    search.append("departamento", departamento);
  }
  if (busqueda.excluir !== null) {
    search.set("excluir", busqueda.excluir);
  }
  for (const rubro of busqueda.rubros) {
    search.append("rubro", rubro);
  }
  for (const unidad of busqueda.unidades) {
    search.append("unidad", unidad);
  }
  for (const modalidad of busqueda.modalidades) {
    search.append("modalidad", modalidad);
  }
}

function enUltimosMeses(meses: number): string {
  return meses === 0
    ? "en los datos cargados"
    : meses === 1
      ? "en el último mes cargado"
      : `en los últimos ${meses} meses cargados`;
}

const LISTA = new Intl.ListFormat("es", { type: "conjunction" });
const O = new Intl.ListFormat("es", { type: "disjunction" });

/** «cloro» o «escobas» */
const entreComillas = (palabras: readonly string[]) =>
  O.format(palabras.map((palabra) => `«${palabra}»`));

function numero(valor: number): string {
  return valor.toLocaleString("en-US");
}
