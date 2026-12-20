import { DEPARTAMENTOS } from "@radar-guatecompras/core/lugares";
import { DIAS_PUBLICACION_ABIERTA } from "@radar-guatecompras/core/modalidades";
import type {
  CompraAbierta,
  PaginaAbiertas,
} from "@radar-guatecompras/core/oportunidades";
import { MINIMO_PARA_MEDIANA } from "@radar-guatecompras/core/estimacion";
import { formatoMontoRedondeado } from "@radar-guatecompras/core/formato";
import {
  VISTAS_BANDEJA,
  type BusquedaBandeja,
  type VistaBandeja,
} from "@radar-guatecompras/core/parametros";
import {
  PROMESAS,
  type Frecuencia,
} from "@radar-guatecompras/core/alerta-borrador";
import type { Respuesta } from "@radar-guatecompras/core/alertas";
import Link from "next/link";
import { textoDatosAl } from "@/lib/fechas";
import { escalaComun, LIMITE } from "@/lib/graficas";
import { SinConfirmar, TusAlertas } from "./alerta/TusAlertas";
import { FilaCompra, FilaGrupo } from "./FilaCompra";
import { FiltrosRubroUnidad } from "./FiltrosRubroUnidad";
import { Icono } from "./iconos";
import { Orden } from "./Orden";
import { Pendiente } from "./Pendiente";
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

type Busqueda = BusquedaBandeja & { alerta?: string };

/**
 * Bandeja de oportunidades (Bandeja62.dc.html): búsqueda arriba, pestañas y
 * orden, la lista con el monto típico y, aparte, las que solo coinciden en
 * los productos. La explicación del monto va una vez, al final.
 */
export function Bandeja({
  busqueda,
  pagina,
  guardadas,
  tamano,
  actualizacion,
  ahora,
  opciones = { rubros: [], unidades: [] },
  alerta,
  alertas = false,
}: {
  /** Alertas encendidas: sin esto no se ofrece ni se menciona ninguna. */
  alertas?: boolean;
  busqueda: BusquedaBandeja;
  opciones?: OpcionesDeFiltro;
  alerta?: AlertaDeBandeja;
  /** Conteos y filas de la búsqueda. */
  pagina: PaginaAbiertas;
  /** Compras guardadas que siguen abiertas, sin filtros; solo en esa pestaña. */
  guardadas: PaginaAbiertas | null;
  tamano: number;
  actualizacion: string | null;
  ahora: Date;
}) {
  const { vista } = busqueda;
  const propia: Busqueda = { ...busqueda, alerta: alerta?.ver };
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
  // v6.2: con «Más relevantes» y una búsqueda, las que solo coinciden en los
  // productos van aparte, con la razón.
  const separar =
    guardadas === null &&
    busqueda.orden === "relevancia" &&
    busqueda.q !== null &&
    compras.some((c) => c.enTitulo);
  const titulo = separar ? compras.filter((c) => c.enTitulo) : compras;
  const productos = separar ? compras.filter((c) => !c.enTitulo) : [];
  // v6.2: una escala común para los montos de la página, escrita una vez.
  const montos = escalaComun(
    compras.filter((c) => c.casiIguales === 0).map((c) => c.parecidas),
  );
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
        escala={
          montos.dominio !== null &&
          compra.parecidas !== null &&
          montos.cabe(compra.parecidas)
            ? montos.dominio
            : undefined
        }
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
    <>
      <Titulo actualizacion={actualizacion} />
      {alerta ? (
        <EstaAlerta
          alerta={alerta}
          busqueda={busqueda}
          opciones={opciones}
          zona={zona}
        />
      ) : (
        <>
          <FormBusqueda busqueda={busqueda} opciones={opciones} id="buscar" />
          {alertas && <Recibir busqueda={busqueda} />}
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
            pestanas={VISTAS_BANDEJA.map((otra) => ({
              vista: otra,
              href: enlace({ ...propia, grupo: null }, otra),
              n:
                otra === "nuevas"
                  ? pagina.nuevas
                  : otra === "todas"
                    ? pagina.total
                    : null,
            }))}
          />
          {guardadas === null && (
            <Orden
              actual={busqueda.orden}
              campos={[
                ...new URLSearchParams(
                  enlace({ ...propia, orden: "relevancia" }, vista).split(
                    "?",
                  )[1],
                ),
              ]}
            />
          )}
        </div>
        <div id="panel-compras">
          {guardadas !== null ? (
            <p className="cuenta t-sm mut">
              Se guardan solo en este navegador.
            </p>
          ) : (
            total > 0 && (
              <p className="cuenta t-sm mut">{cuenta(busqueda, total, zona)}</p>
            )
          )}
          {enGrupo && compras.length > 0 && (
            <p className="t-sm grp-nota">
              {numero(filas)} compras casi iguales: misma unidad, mismo día y
              mismo título salvo el número.{" "}
              <Link
                className="lnk"
                href={enlace({ ...propia, grupo: null }, vista)}
                prefetch={false}
              >
                Ver todos los concursos
                <Pendiente zona="panel-compras" />
              </Link>
            </p>
          )}
          {compras.length > 0 ? (
            <>
              <div className="colh" aria-hidden="true">
                <span>Concurso</span>
                <span>Monto típico en compras parecidas</span>
                <span />
              </div>
              {montos.dominio !== null && (
                <p className="escala t-sm mut">
                  Montos típicos en la misma escala, de Q0 a{" "}
                  {formatoMontoRedondeado(
                    String(Math.round(montos.dominio.hasta)),
                  )}
                  {montos.dominio.limite === null
                    ? ""
                    : `; la línea punteada es el límite de compra directa, ${formatoMontoRedondeado(String(LIMITE))}`}
                  .
                </p>
              )}
              <ol
                className="rows items"
                aria-label={
                  separar
                    ? `Concursos con «${busqueda.q}» en el título`
                    : "Concursos"
                }
              >
                {titulo.map(fila)}
              </ol>
              {productos.length > 0 && (
                <section className="aparte" aria-labelledby="titulo-aparte">
                  <h2 className="t-sec" id="titulo-aparte">
                    «{busqueda.q}» aparece en sus productos, no en el título
                  </h2>
                  <p className="t-sm mut">
                    Pueden pedir {busqueda.q} junto con otras cosas. Revisa la
                    lista de productos en Guatecompras.
                  </p>
                  <ol className="rows items" aria-labelledby="titulo-aparte">
                    {productos.map(fila)}
                  </ol>
                </section>
              )}
            </>
          ) : total > 0 ? (
            <div className="empty">
              <p className="strong">Esta página no existe.</p>
              <p>
                <Link className="lnk" href={enlace(propia, vista)}>
                  Ir a la primera página
                </Link>
              </p>
            </div>
          ) : cerradas > 0 ? null : (
            <Vacio busqueda={propia} pagina={pagina} />
          )}
          {cerradas > 0 && (
            <p className="more t-sm mut">
              {cerradas === 1
                ? "1 concurso guardado ya no está abierto."
                : `${numero(cerradas)} concursos guardados ya no están abiertos.`}
            </p>
          )}
          {guardadas === null && compras.length > 0 && (
            <Paginas busqueda={propia} total={filas} tamano={tamano} />
          )}
        </div>
        <p className="nota t-sm mut" id="como">
          Solo concursos donde todavía puedes ofertar, publicados en los últimos{" "}
          {DIAS_PUBLICACION_ABIERTA} días. El monto típico es lo adjudicado por
          la misma unidad en el mismo rubro {enUltimosMeses(pagina.meses)}; el
          rubro lo deducimos de los productos y no es la categoría oficial. Con{" "}
          {MINIMO_PARA_MEDIANA} compras o más damos la mediana y dónde quedó la
          mitad; la línea punteada es el límite de compra directa, Q90,000. «Sin
          datos para comparar»: el concurso no publica su unidad o su rubro. El
          cierre oficial está en la ficha de Guatecompras.{" "}
          <Link href="/analisis#calc" prefetch={false}>
            Cómo calculamos las cifras
          </Link>
        </p>
      </section>
    </>
  );
}

function cuenta(busqueda: BusquedaBandeja, total: number, zona: string) {
  const nuevos = busqueda.vista === "nuevas";
  const sustantivo =
    total === 1
      ? nuevos
        ? "concurso nuevo"
        : "concurso abierto"
      : nuevos
        ? "concursos nuevos"
        : "concursos abiertos";
  const con = busqueda.q === null ? "" : ` con «${busqueda.q}»`;
  return `${numero(total)} ${sustantivo}${con} en ${zona}.`;
}

/** «Recibir estos concursos por correo»: la alerta precargada con la búsqueda. */
function Recibir({ busqueda }: { busqueda: BusquedaBandeja }) {
  const search = new URLSearchParams();
  agregarFiltros(search, { ...busqueda });
  const href = `/oportunidades/alerta${search.size > 0 ? `?${search.toString()}` : ""}`;
  return (
    <div className="recibir">
      <Link className="btn btn-pri" href={href}>
        <Icono nombre="mail" />
        {busqueda.q === null
          ? "Recibir concursos por correo"
          : "Recibir estos concursos por correo"}
      </Link>
      <p className="t-sm mut">
        {busqueda.q === null
          ? "Escribe qué vendes y te escribimos cuando se publique un concurso nuevo."
          : `Te escribimos cuando se publique uno nuevo con «${busqueda.q}».`}
      </p>
    </div>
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
    <>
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
    </>
  );
}

function Titulo({ actualizacion }: { actualizacion: string | null }) {
  return (
    <div className="ph6">
      <h1 className="t-page">Concursos abiertos</h1>
      <span className="stamp">{textoDatosAl(actualizacion)}</span>
    </div>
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
}: {
  busqueda: BusquedaBandeja;
  opciones: OpcionesDeFiltro;
  id: string;
}) {
  return (
    <form
      className="bsq"
      action="/oportunidades"
      method="get"
      role="search"
      aria-label="Tu búsqueda"
    >
      <div className="bsq-q">
        <label className="fl" htmlFor={`${id}-q`}>
          Producto o servicio
        </label>
        <input
          className="in"
          id={`${id}-q`}
          name="q"
          type="search"
          maxLength={200}
          autoComplete="off"
          enterKeyHint="search"
          placeholder="Por ejemplo: guantes, papelería"
          defaultValue={busqueda.q ?? ""}
        />
      </div>
      <div className="bsq-d">
        <label className="fl" htmlFor={`${id}-d`}>
          Dónde entregas
        </label>
        <select
          className="in"
          id={`${id}-d`}
          name="departamento"
          defaultValue={busqueda.departamentos[0] ?? ""}
        >
          <option value="">Todo el país</option>
          {DEPARTAMENTOS.map((departamento) => (
            <option key={departamento} value={departamento}>
              {departamento}
            </option>
          ))}
        </select>
      </div>
      <button className="btn btn-sec bsq-b" type="submit">
        <Icono nombre="search" />
        Buscar
      </button>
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
        className="bsq-todo"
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
              className="in"
              id={`${id}-x`}
              name="excluir"
              maxLength={200}
              autoComplete="off"
              defaultValue={busqueda.excluir ?? ""}
            />
          </div>
          <FiltrosRubroUnidad
            id={id}
            rubros={opciones.rubros}
            elegidos={busqueda.rubros}
            unidades={opciones.unidades}
          />
        </div>
      </details>
      {busqueda.vista !== "guardadas" && (
        <input type="hidden" name="vista" value={busqueda.vista} />
      )}
      {busqueda.orden !== "relevancia" && (
        <input type="hidden" name="orden" value={busqueda.orden} />
      )}
    </form>
  );
}

function Vacio({
  busqueda,
  pagina,
}: {
  busqueda: BusquedaBandeja;
  pagina: PaginaAbiertas;
}) {
  if (busqueda.vista === "guardadas") {
    return (
      <div className="empty">
        <p className="strong">Todavía no guardas concursos.</p>
        <p className="t-sm mut">
          Usa «Guardar» en un concurso para tenerlo a mano aquí.
        </p>
      </div>
    );
  }
  if (pagina.consultaVacia) {
    return (
      <div className="empty">
        <p className="strong">
          «{busqueda.q}» no tiene palabras que se puedan buscar.
        </p>
        <p className="t-sm mut">
          Usa el nombre de un producto o servicio, por ejemplo «escritorios».
        </p>
      </div>
    );
  }
  if (busqueda.vista === "todas") {
    return (
      <div className="empty">
        <p className="strong">
          {hayBusqueda(busqueda)
            ? "No hay concursos abiertos con esta búsqueda."
            : "No hay concursos abiertos en los datos cargados."}
        </p>
      </div>
    );
  }
  const de = busqueda.q === null ? "" : ` de ${busqueda.q}`;
  return (
    <div className="empty">
      <p className="strong">
        No hubo concursos nuevos{de} desde ayer a las 7:00&nbsp;a.&nbsp;m.{" "}
        {pagina.nuevasDiaAnterior === 0
          ? "El día anterior tampoco llegaron."
          : pagina.nuevasDiaAnterior === 1
            ? "El día anterior llegó 1."
            : `El día anterior llegaron ${numero(pagina.nuevasDiaAnterior)}.`}
      </p>
      {pagina.total > 0 && (
        <p>
          <Link
            className="lnk"
            href={enlace({ ...busqueda, grupo: null }, "todas")}
            scroll={false}
            prefetch={false}
          >
            Ver todos los abiertos
            <Pendiente zona="panel-compras" />
          </Link>
        </p>
      )}
    </div>
  );
}

function Paginas({
  busqueda,
  total,
  tamano,
}: {
  busqueda: BusquedaBandeja;
  total: number;
  tamano: number;
}) {
  if (total <= tamano) {
    return null;
  }
  const { vista, pagina } = busqueda;
  const desde = (pagina - 1) * tamano + 1;
  const hasta = Math.min(pagina * tamano, total);
  return (
    <nav className="more t-sm" aria-label="Páginas">
      <span className="mut num">
        De la {numero(desde)} a la {numero(hasta)} de {numero(total)}.
      </span>
      {pagina > 1 && (
        <Link
          className="lnk"
          href={enlace(busqueda, vista, pagina - 1)}
          prefetch={false}
        >
          Ver las anteriores
          <Pendiente zona="panel-compras" />
        </Link>
      )}
      {hasta < total && (
        <Link
          className="lnk"
          href={enlace(busqueda, vista, pagina + 1)}
          prefetch={false}
        >
          Ver las siguientes
          <Pendiente zona="panel-compras" />
        </Link>
      )}
    </nav>
  );
}

function hayBusqueda(busqueda: BusquedaBandeja): boolean {
  return (
    busqueda.q !== null ||
    busqueda.excluir !== null ||
    busqueda.departamentos.length > 0 ||
    busqueda.rubros.length > 0 ||
    busqueda.unidades.length > 0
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
  if (busqueda.orden !== "relevancia") {
    search.set("orden", busqueda.orden);
  }
  if (busqueda.grupo !== null) {
    search.set("grupo", busqueda.grupo);
  }
  if (pagina > 1) {
    search.set("pagina", String(pagina));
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
}

function enUltimosMeses(meses: number): string {
  return meses === 0
    ? "en los datos cargados"
    : meses === 1
      ? "en el último mes cargado"
      : `en los últimos ${meses} meses cargados`;
}

const LISTA = new Intl.ListFormat("es", { type: "conjunction" });

function numero(valor: number): string {
  return valor.toLocaleString("en-US");
}
