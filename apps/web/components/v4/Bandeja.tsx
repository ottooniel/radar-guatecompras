import { DEPARTAMENTOS } from "@radar-guatecompras/core/lugares";
import { DIAS_PUBLICACION_ABIERTA } from "@radar-guatecompras/core/modalidades";
import type { PaginaAbiertas } from "@radar-guatecompras/core/oportunidades";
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
import { textoActualizado } from "@/lib/fechas";
import { responder } from "@/app/(v4)/oportunidades/(bandeja)/acciones";
import { SinConfirmar, TusAlertas } from "./alerta/TusAlertas";
import { FilaCompra, FilaGrupo } from "./FilaCompra";
import { FiltrosRubroUnidad } from "./FiltrosRubroUnidad";
import { Pendiente } from "./Pendiente";
import { Pestanas } from "./Pestanas";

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

/** Bandeja de oportunidades (O1-Bandeja.dc.html). */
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
  const conBusqueda = alerta !== undefined || hayBusqueda(busqueda);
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
  return (
    <>
      <Titulo actualizacion={actualizacion} ahora={ahora} />
      {!conBusqueda && (
        <div className="empty invitacion">
          <h2 className="t-sec">Busca las compras de tu rubro</h2>
          <p>
            Escribe qué vendes y dónde entregas para ver solo tus compras.
            {alertas &&
              " Con una alerta, cada mañana te mandamos las compras abiertas nuevas que publicó Guatecompras."}
          </p>
          {alertas && (
            <>
              <p>
                <Link className="btn btn-sec" href="/oportunidades/alerta">
                  Crear mi alerta gratis
                </Link>
              </p>
              <TusAlertas />
            </>
          )}
          <FormBusqueda
            busqueda={busqueda}
            opciones={opciones}
            alertas={alertas}
            id="buscar"
          />
          <p className="t-sm mut">
            Mientras tanto, estas son las compras abiertas más recientes de todo
            el país.
          </p>
        </div>
      )}
      <div className={conBusqueda ? "bd" : "bd sola"}>
        {conBusqueda && (
          <Buscando
            busqueda={busqueda}
            pagina={pagina}
            opciones={opciones}
            alerta={alerta}
            alertas={alertas}
            zona={
              busqueda.departamentos.length === 0
                ? "Todo el país"
                : LISTA.format(busqueda.departamentos)
            }
          />
        )}
        <section className="list" aria-labelledby="titulo-lista">
          <h2 className="sr" id="titulo-lista">
            {conBusqueda ? "Compras de la búsqueda" : "Compras abiertas"}
          </h2>
          <div className="lh">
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
            <p className="sort t-sm mut3">Más recientes primero</p>
          </div>
          <div id="panel-compras">
            {guardadas !== null && (
              <p className="t-sm mut guardadas-nota">
                Se guardan solo en este navegador.
              </p>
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
                  Ver todas las compras
                </Link>
              </p>
            )}
            {compras.length > 0 ? (
              <ol className="rows items">
                {compras.map((compra) =>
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
                      pie={
                        alerta &&
                        guardadas === null && (
                          <Sirve alerta={alerta} nog={compra.nog} />
                        )
                      }
                    />
                  ),
                )}
              </ol>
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
                  ? "1 compra guardada ya no está abierta."
                  : `${numero(cerradas)} compras guardadas ya no están abiertas.`}
              </p>
            )}
            {guardadas === null && compras.length > 0 && (
              <Paginas busqueda={propia} total={filas} tamano={tamano} />
            )}
          </div>
          <details className="how">
            <summary>Cómo calculamos el plazo y las compras parecidas</summary>
            <p>
              Se muestran las compras publicadas en los últimos{" "}
              {DIAS_PUBLICACION_ABIERTA} días. El plazo habitual es una
              estimación, no la fecha oficial: días entre la publicación y el
              paso a evaluación en compras anteriores de la misma unidad y
              modalidad. «Compras parecidas aquí» son las de la misma unidad y
              el mismo rubro adjudicadas {enUltimosMeses(pagina.meses)}; el
              rubro lo deducimos de los códigos de los productos y no es la
              categoría oficial. El cierre oficial está en la ficha de
              Guatecompras.
            </p>
          </details>
        </section>
      </div>
    </>
  );
}

export function BandejaInvalida({
  error,
  actualizacion,
  ahora,
}: {
  error: string;
  actualizacion: string | null;
  ahora: Date;
}) {
  return (
    <>
      <Titulo actualizacion={actualizacion} ahora={ahora} />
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

function Titulo({
  actualizacion,
  ahora,
}: {
  actualizacion: string | null;
  ahora: Date;
}) {
  return (
    <div className="ph">
      <h1 className="t-page">Compras abiertas para tu negocio</h1>
      <p className="t-sm mut">
        Solo concursos donde todavía puedes ofertar.{" "}
        {textoActualizado(actualizacion, ahora)}
      </p>
    </div>
  );
}

/**
 * Qué vende y dónde entrega: GET a /oportunidades, sin JS. Mantiene `excluir`
 * y la pestaña (salvo Guardadas, que no filtra). El primer departamento va en
 * la lista; los demás de la búsqueda, como casillas marcadas que se pueden
 * desmarcar.
 */
function FormBusqueda({
  busqueda,
  opciones,
  id,
  alertas,
}: {
  busqueda: BusquedaBandeja;
  opciones: OpcionesDeFiltro;
  id: string;
  alertas: boolean;
}) {
  return (
    <form
      className="bsq"
      action="/oportunidades"
      method="get"
      role="search"
      aria-label="Buscar compras abiertas"
    >
      <div className="bsq-c">
        <label className="fl" htmlFor={`${id}-q`}>
          ¿Qué vendes?
        </label>
        <input
          className="in"
          id={`${id}-q`}
          name="q"
          type="search"
          maxLength={200}
          autoComplete="off"
          defaultValue={busqueda.q ?? ""}
          aria-describedby={`${id}-q-h`}
        />
        <p className="hint" id={`${id}-q-h`}>
          Por ejemplo: escritorios, sillas
        </p>
      </div>
      <div className="bsq-c">
        <label className="fl" htmlFor={`${id}-d`}>
          ¿Dónde entregas?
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
      {busqueda.departamentos.length > 1 && (
        <fieldset className="bsq-c tambien">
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
      <FiltrosRubroUnidad
        id={id}
        rubros={opciones.rubros}
        elegidos={busqueda.rubros}
        unidades={opciones.unidades}
      />
      {busqueda.excluir !== null && (
        <input type="hidden" name="excluir" value={busqueda.excluir} />
      )}
      {busqueda.vista !== "guardadas" && (
        <input type="hidden" name="vista" value={busqueda.vista} />
      )}
      <button className="btn btn-pri" type="submit">
        Buscar
      </button>
      {/* GET a la alerta con lo que está escrito, haya buscado o no. */}
      {alertas && (
        <button
          className="lnk"
          type="submit"
          formAction="/oportunidades/alerta"
        >
          Crear alerta con esta búsqueda
        </button>
      )}
    </form>
  );
}

/** «Tus alertas» y lo que se está viendo. */
function Buscando({
  busqueda,
  pagina,
  opciones,
  alerta,
  alertas,
  zona,
}: {
  alertas: boolean;
  busqueda: BusquedaBandeja;
  pagina: PaginaAbiertas;
  opciones: OpcionesDeFiltro;
  alerta?: AlertaDeBandeja;
  zona: string;
}) {
  return (
    <aside className="side" aria-labelledby="titulo-busqueda">
      {alertas && (
        <TusAlertas
          actual={alerta && { ver: alerta.ver, nombre: alerta.nombre, zona }}
        />
      )}
      <h2 className="t-sec" id="titulo-busqueda">
        {alerta ? "Esta alerta" : "Tu búsqueda"}
      </h2>
      <div className="al">
        <div className="al-b">
          <span className="al-n">{busqueda.q ?? "Cualquier producto"}</span>
          <span className="al-z">{zona}</span>
          {busqueda.excluir !== null && (
            <span className="al-z">Sin: {busqueda.excluir}</span>
          )}
          {busqueda.rubros.length > 0 && (
            <span className="al-z">Rubro: {LISTA.format(busqueda.rubros)}</span>
          )}
          {opciones.unidades.length > 0 && (
            <span className="al-z">
              Unidad: {LISTA.format(opciones.unidades.map((u) => u.nombre))}
            </span>
          )}
          <span className="al-c num">
            {pagina.nuevas === 0
              ? "Ninguna nueva"
              : pagina.nuevas === 1
                ? "1 nueva"
                : `${numero(pagina.nuevas)} nuevas`}
          </span>
        </div>
      </div>
      {busqueda.rubros.length > 0 && (
        <p className="t-sm mut3">
          Rubro aproximado, deducido de los productos; no es la categoría
          oficial.
        </p>
      )}
      {alerta ? (
        alerta.activa ? (
          <p className="t-sm mut">
            Te avisamos por correo. {PROMESAS[alerta.frecuencia]}
          </p>
        ) : (
          <SinConfirmar ver={alerta.ver} />
        )
      ) : (
        <details className="cambiar">
          <summary className="lnk">Cambiar</summary>
          <FormBusqueda
            busqueda={busqueda}
            opciones={opciones}
            alertas={alertas}
            id="cambiar"
          />
        </details>
      )}
    </aside>
  );
}

function Sirve({ alerta, nog }: { alerta: AlertaDeBandeja; nog: string }) {
  const actual = alerta.respuestas[nog];
  return (
    <form action={responder} className="sirve">
      <input type="hidden" name="alerta" value={alerta.ver} />
      <input type="hidden" name="nog" value={nog} />
      <span className="t-sm" id={`sirve-${nog}`}>
        ¿Te sirve?
      </span>
      {(["si", "no"] as const).map((valor) => (
        <button
          key={valor}
          type="submit"
          name="respuesta"
          value={valor}
          className="btn btn-sec"
          aria-pressed={actual === valor}
          aria-describedby={`sirve-${nog}`}
        >
          {valor === "si" ? "Sí" : "No"}
        </button>
      ))}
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
        <p className="strong">Todavía no guardas compras.</p>
        <p className="t-sm mut">
          Usa «Guardar» en una compra para tenerla a mano aquí.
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
            ? "No hay compras abiertas con esta búsqueda."
            : "No hay compras abiertas en los datos cargados."}
        </p>
      </div>
    );
  }
  const de = busqueda.q === null ? "" : ` de ${busqueda.q}`;
  return (
    <div className="empty">
      <p className="strong">
        No hubo compras nuevas{de} desde ayer a las 7:00&nbsp;a.&nbsp;m.{" "}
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
            Ver todas las abiertas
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
