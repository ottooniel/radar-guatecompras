import {
  ACLARACION_PAGO,
  ACLARACION_PDF,
  BYTES_POR_PROCESO_CSV,
  CLAVES_FILTRO,
  consultaAnalisis,
  MAX_FILAS_CSV,
  MAX_PAGINA,
  tramoDe,
  valorFiltro,
  type Agrupados,
  type CifraAnalisis,
  type ClaveFiltro,
  type FiltrosAnalisis,
  type OpcionesAnalisis,
  type ProcesoFila,
  type ResumenAnalisis,
  type Tramo,
} from "@radar-guatecompras/core/analisis";
import {
  avisoTopeCercanas,
  LIMITE_COMPRA_DIRECTA_GTQ as LIMITE,
  MINIMO_COMPRA_GTQ as MINIMO,
  type GrupoCercano,
} from "@radar-guatecompras/core/compras-cercanas";
import {
  formatoEntero,
  formatoMonto,
  formatoMontoRedondeado,
  UMBRAL_MIN_GTQ,
} from "@radar-guatecompras/core/formato";
import {
  aNombre,
  aProveedorNombre,
  aTitulo,
  modalidadSinArticulo,
} from "@radar-guatecompras/core/titulo";
import Link from "next/link";
import type { ReactNode } from "react";
import { textoVisible, usaCualquiera } from "@/lib/consulta-or";
import { fechaCorta } from "@/lib/fechas";
import { paginasDe, tamanosDe, type TamanoUi } from "@/lib/pagina-ui";
import {
  Acciones,
  AgregarFiltro,
  EnlaceCsv,
  Histograma,
  Pregunta,
  PestanasAnalisis,
} from "./ExplorarCliente";
import { Icono } from "./iconos";
import { Paginacion } from "./Paginacion";
import { Pendiente } from "./Pendiente";
import { TablaDesplazable } from "./TablaDesplazable";
import {
  AVISO_CERCANAS,
  diaCorto,
  mesCorto,
  textoCerca,
  textoFechasGrupo,
  textoMontoTipico,
} from "./textos-cercanas";

/**
 * Ejemplo del Inicio y de /analisis vacío (v4.2). El fixture no trae guantes;
 * en producción da 269 procesos adjudicados (verificado el 12 dic 2026).
 */
export const EJEMPLO_BUSQUEDA = "guantes de látex";

export type TablaAnalisis =
  | { tipo: "procesos"; total: number; filas: ProcesoFila[]; limite: number }
  | { tipo: "grupos"; agrupados: Agrupados; limite: number }
  | {
      tipo: "cercanas";
      total: number;
      grupos: GrupoCercano[];
      limite: number;
    };

/** Ayuda cuando la búsqueda de varias palabras da 0 (page.tsx la calcula). */
export interface AyudaSinResultados {
  /** Hasta 2 palabras que dan procesos solas, la de más primero. */
  palabras: string[];
  /** Entidad nombrada en la búsqueda: `texto` es su sigla o su nombre. */
  entidad: { valor: string; texto: string } | null;
}

const numero = (n: number) => n.toLocaleString("en-US");
/** Columna de las compras cerca del límite: «Entre Q85,000 y Q90,000». */
const ENTRE = `Entre Q${UMBRAL_MIN_GTQ.toLocaleString("en-US")} y Q${LIMITE.toLocaleString("en-US")}`;

/**
 * La entidad bajo la unidad, salvo que la unidad ya la diga: todas las
 * palabras del nombre de la entidad antes de «,» o « -» («MUNICIPALIDAD DE
 * SIPACAPA, SAN MARCOS») están en la unidad («MUNICIPALIDAD DE SIPACAPA»).
 */
function EntidadDe({
  unidad,
  entidad,
}: {
  unidad: string | null;
  entidad: string | null;
}) {
  const palabras = (v: string) =>
    v
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLocaleLowerCase("es")
      .split(/[^\p{L}\p{N}]+/u)
      .filter((p) => p.length > 2);
  const nombre = aTitulo(entidad);
  const enUnidad = new Set(palabras(unidad ?? ""));
  const principal = palabras((entidad ?? "").split(/,| -/u)[0] ?? "");
  if (nombre === "" || principal.every((p) => enUnidad.has(p))) {
    return null;
  }
  return <span className="t-sm mut ent">{nombre}</span>;
}

const redondo = (monto: string) => formatoMontoRedondeado(monto) ?? monto;
const quetzales = (n: number) => redondo(String(Math.round(n)));
const SIN = "Sin datos suficientes";

/**
 * Notas del menú Descargar CSV: el tope si `total` (procesos con estos
 * filtros, también sin cierre deducido) pasa de MAX_FILAS_CSV, el tamaño
 * aproximado y qué son las 2 líneas de arriba.
 */
export function notasCsv(total: number): string[] {
  const procesos = Math.min(total, MAX_FILAS_CSV);
  const mb = (procesos * BYTES_POR_PROCESO_CSV) / 1_000_000;
  return [
    ...(total > MAX_FILAS_CSV
      ? [
          `Trae los primeros ${numero(MAX_FILAS_CSV)} procesos de ${numero(total)}. Agrega filtros para bajar el resto.`,
        ]
      : []),
    mb < 1
      ? "Pesa menos de 1 MB."
      : `Pesa unos ${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB.`,
    "Las 2 primeras filas son la fecha de corte y los filtros.",
  ];
}

/** «jul a nov 2026», «desde jul 2026», «hasta nov 2026». */
export function textoPeriodo(
  desde: string | null,
  hasta: string | null,
): string {
  if (desde !== null && hasta !== null) {
    if (desde === hasta) {
      return mesCorto(desde);
    }
    return desde.slice(0, 4) === hasta.slice(0, 4)
      ? `${mesCorto(desde).slice(0, 3)} a ${mesCorto(hasta)}`
      : `${mesCorto(desde)} a ${mesCorto(hasta)}`;
  }
  return desde !== null
    ? `desde ${mesCorto(desde)}`
    : `hasta ${mesCorto(hasta ?? "")}`;
}

/** «8 a 14», «64 o más». */
export function textoTramo(tramo: Tramo): string {
  return tramo.hasta === null
    ? `${tramo.desde} o más`
    : `${tramo.desde} a ${tramo.hasta}`;
}

export interface FichaFiltro {
  /** Parámetros que quita su ×. */
  claves: ClaveFiltro[];
  k: string;
  v: string;
}

/** Título de «Guardar búsqueda»: sin el operador OR. */
export function tituloDeBusqueda(
  filtros: FiltrosAnalisis,
  fichas: { k: string; v: string }[],
): string {
  if (filtros.q !== null) {
    return usaCualquiera(filtros.q)
      ? `${textoVisible(filtros.q)} (cualquiera)`
      : filtros.q;
  }
  return fichas.length === 0
    ? "Todos los procesos adjudicados"
    : fichas.map((f) => `${f.k}: ${f.v}`).join(" · ");
}

/** Fichas de «Así lo entendimos», con nombres en vez de claves. */
export function fichasDe(
  filtros: FiltrosAnalisis,
  opciones: OpcionesAnalisis,
): FichaFiltro[] {
  const nombre = (lista: { valor: string; nombre: string }[], valor: string) =>
    lista.find((o) => o.valor === valor)?.nombre;
  const fichas: FichaFiltro[] = [];
  const poner = (clave: ClaveFiltro, k: string, v: (x: string) => string) => {
    const valor = valorFiltro(filtros, clave);
    if (valor !== null) {
      fichas.push({ claves: [clave], k, v: v(valor) });
    }
  };
  poner("q", "Palabras", (x) =>
    usaCualquiera(x) ? `${textoVisible(x)} (cualquiera)` : `«${x}»`,
  );
  poner(
    "entidad",
    "Entidad",
    (x) => aTitulo(nombre(opciones.entidades, x)) || `NIT ${x}`,
  );
  poner(
    "unidad",
    "Unidad",
    (x) => aNombre(nombre(opciones.unidades, x)) || `GCUC ${x}`,
  );
  poner("modalidad", "Modalidad", (x) => modalidadSinArticulo(x));
  poner("rubro", "Rubro", (x) => x);
  poner("departamento", "Departamento", (x) => aTitulo(x));
  poner(
    "proveedor",
    "Proveedor",
    (x) => aProveedorNombre(nombre(opciones.proveedores, x)) || x,
  );
  poner("codigo_igss", "Producto", (x) => `código IGSS ${x}`);
  if (filtros.desde !== null || filtros.hasta !== null) {
    fichas.push({
      claves: ["desde", "hasta"],
      k: "Periodo",
      v: textoPeriodo(filtros.desde, filtros.hasta),
    });
  }
  return fichas;
}

/** Meses cargados dentro del periodo filtrado. */
function mesesEn(filtros: FiltrosAnalisis, meses: string[]): number {
  return meses.filter(
    (m) =>
      (filtros.desde === null || m >= filtros.desde) &&
      (filtros.hasta === null || m <= filtros.hasta),
  ).length;
}

function enMeses(n: number): string {
  return n === 1 ? "en 1 mes" : `en ${n} meses`;
}

/** Explorar en Análisis (A1-Explorar.dc.html), sin el resumen de IA (V4). */
export function Explorar({
  filtros,
  opciones,
  resumen,
  histograma,
  tabla,
  cercanas,
  corte,
  csv,
  ayuda = null,
  por = 10,
}: {
  filtros: FiltrosAnalisis;
  opciones: OpcionesAnalisis;
  resumen: ResumenAnalisis;
  histograma: { tramo: Tramo; n: number }[];
  tabla: TablaAnalisis;
  /** Grupos de «Compras cercanas» con estos filtros: el conteo de la pestaña. */
  cercanas: number;
  /** Fecha de los datos («24 de noviembre»), o null. */
  corte: string | null;
  /** Procesos que traería el CSV sin el tope (totalCsv). */
  csv: number;
  ayuda?: AyudaSinResultados | null;
  /** Tamaño de página de la interfaz. */
  por?: number;
}) {
  const fichas = fichasDe(filtros, opciones);
  const base = consultaAnalisis(filtros, { pagina: null, dias: null });
  const enlace = (cambios: Parameters<typeof consultaAnalisis>[1]) => {
    const c = consultaAnalisis(filtros, cambios);
    const search = new URLSearchParams(c);
    if (por !== 10) {
      search.set("por", String(por));
    }
    const q = search.toString();
    return q === "" ? "/analisis" : `/analisis?${q}`;
  };
  const meses = mesesEn(filtros, opciones.meses);
  const primerMes = opciones.meses[0];
  const fuera =
    filtros.desde !== null &&
    primerMes !== undefined &&
    filtros.desde < primerMes;
  const conPeriodo = filtros.desde !== null || filtros.hasta !== null;
  const titulo = tituloDeBusqueda(filtros, fichas);
  const consultaCsv = consultaAnalisis(filtros, {
    pagina: null,
    pestana: null,
  });

  return (
    <div className="exp">
      <section className="qh" aria-label="Pregunta">
        <div className="tw">
          <h1 className="t-page">Analiza compras públicas</h1>
          <Circuito />
        </div>
        <Pregunta
          key={filtros.q ?? ""}
          q={filtros.q ?? ""}
          placeholder={`Ej.: ${EJEMPLO_BUSQUEDA}`}
          ocultos={CLAVES_FILTRO.filter((c) => c !== "q").flatMap((c) => {
            const v = valorFiltro(filtros, c);
            return v === null ? [] : [[c, v] as [string, string]];
          })}
        />
        <div className="und">
          <span className="t-lbl">Así lo entendimos:</span>
          {fichas.length === 0 && (
            <span className="t-sm mut">todos los procesos adjudicados</span>
          )}
          {fichas.map((f) => (
            <span className="flt" key={f.k}>
              <span className="k">{f.k}</span>
              {f.v}
              <Link
                href={enlace(
                  Object.fromEntries([
                    ...f.claves.map((c) => [c, null]),
                    ["pagina", null],
                  ]),
                )}
                scroll={false}
                prefetch={false}
                aria-label={`Quitar filtro ${f.k}`}
              >
                <Icono nombre="x" />
                <Pendiente zona="resultados" />
              </Link>
            </span>
          ))}
          <AgregarFiltro
            consulta={base}
            listas={{
              modalidad: opciones.modalidades.map((m) => ({
                valor: m,
                nombre: modalidadSinArticulo(m),
              })),
              rubro: opciones.rubros.map((r) => ({ valor: r, nombre: r })),
              departamento: opciones.departamentos.map((d) => ({
                valor: d,
                nombre: aTitulo(d),
              })),
              meses: opciones.meses.map((m) => ({
                valor: m,
                nombre: mesCorto(m),
              })),
            }}
          />
        </div>
      </section>

      {fuera && primerMes !== undefined && (
        <div className="aviso" role="status">
          <p>
            Radar guarda los últimos {opciones.meses.length}{" "}
            {opciones.meses.length === 1 ? "mes" : "meses"}, desde{" "}
            {mesCorto(primerMes)}. Para antes, descarga los archivos del OCDS de{" "}
            <a href="https://ocds.guatecompras.gt/descarga-datos">
              Guatecompras
            </a>
            .
          </p>
        </div>
      )}

      {resumen.consultaVacia ? (
        <div className="aviso" role="status" id="resultados">
          <p>
            «{filtros.q}» son palabras comunes que no se pueden buscar. Escribe
            un producto o servicio, por ejemplo «medicamentos».
          </p>
        </div>
      ) : resumen.n === 0 ? (
        <div className="aviso" role="status" id="resultados">
          <p className="strong">
            No encontramos procesos con estos filtros.{" "}
            {conPeriodo
              ? "Quita el periodo o usa una palabra más general."
              : "Quita un filtro o usa una palabra más general."}
          </p>
          {ayuda !== null &&
            (ayuda.palabras.length > 0 || ayuda.entidad !== null) && (
              <ul className="sug">
                {ayuda.palabras.map((p) => (
                  <li key={p}>
                    <Link
                      className="lnk"
                      href={enlace({ q: p, pagina: null, dias: null })}
                    >
                      Prueba con «{p}»
                    </Link>
                  </li>
                ))}
                {ayuda.entidad !== null && (
                  <li>
                    <Link
                      className="lnk"
                      href={enlace({
                        q: null,
                        entidad: ayuda.entidad.valor,
                        pagina: null,
                        dias: null,
                      })}
                    >
                      Filtrar por entidad: {ayuda.entidad.texto}
                    </Link>
                  </li>
                )}
              </ul>
            )}
          {conPeriodo && (
            <p>
              <Link
                className="btn btn-sec"
                href={enlace({
                  desde: null,
                  hasta: null,
                  pagina: null,
                  dias: null,
                })}
              >
                Quitar periodo
              </Link>
            </p>
          )}
        </div>
      ) : (
        <div className="res" id="resultados">
          <section className="acts" aria-label="Acciones con estos resultados">
            <Acciones
              csv={`/analisis/csv${consultaCsv === "" ? "" : `?${consultaCsv}`}`}
              consulta={base}
              titulo={titulo}
              corte={corte}
              notas={notasCsv(csv)}
              filas={csv}
            />
            {/* v4.2: el CSV ya trae la fecha de corte y los filtros. */}
            {corte !== null && (
              <p className="t-sm mut">
                Datos al {corte}
                {corte.endsWith(".") ? "" : "."}
              </p>
            )}
          </section>

          {resumen.n < 5 && (
            <p className="aviso strong" role="status">
              Solo hay {resumen.n === 1 ? "1 proceso" : `${resumen.n} procesos`}{" "}
              con estos filtros. Mostramos cada uno; la mediana aparece desde 5.
            </p>
          )}

          <section className="kpis" aria-label="Cifras principales">
            <div className="kpi">
              <span className="t-lbl">Procesos</span>
              <span className="t-fig">{numero(resumen.n)}</span>
              <span className="t-sm mut">adjudicados {enMeses(meses)}</span>
            </div>
            <Cifra
              etiqueta="Días en evaluación, mediana"
              cifra={resumen.dias}
              clase="c-dias"
              valor={(n) => String(Math.round(n))}
            />
            <Cifra
              etiqueta="Ofertas por proceso, mediana"
              cifra={resumen.ofertas}
              clase="c-ofertas"
              valor={(n) => String(Math.round(n))}
            />
            <Cifra
              etiqueta="Monto adjudicado, mediana"
              cifra={resumen.monto}
              clase="m-monto"
              valor={quetzales}
            />
          </section>

          <SeccionHistograma
            filtros={filtros}
            histograma={histograma}
            mediana={resumen.dias.mediana}
            enlace={enlace}
          />

          {/* Sin nombre: no es región; la región, si hace falta, es la tabla
              que desborda (TablaDesplazable). */}
          <section>
            <PestanasAnalisis
              pestanas={[
                ["procesos", "Procesos", "Procesos", resumen.n],
                ["unidad", "Unidad", "Por unidad", resumen.grupos.unidad],
                [
                  "proveedor",
                  "Proveedor",
                  "Por proveedor",
                  resumen.grupos.proveedor,
                ],
                [
                  "producto",
                  "Producto",
                  "Por producto (código IGSS)",
                  resumen.grupos.producto,
                ],
                ["cercanas", "Cercanas", "Compras cercanas", cercanas],
              ].map(([id, corta, larga, n]) => ({
                id: String(id),
                corta: String(corta),
                larga: String(larga),
                n: Number(n),
                activa: filtros.pestana === id,
                href: enlace({
                  pestana: id === "procesos" ? null : String(id),
                  pagina: null,
                }),
              }))}
            />
            <div id="panel-analisis">
              {tabla.tipo === "procesos" ? (
                <TablaProcesos
                  filtros={filtros}
                  tabla={tabla}
                  enlace={enlace}
                  por={por}
                />
              ) : tabla.tipo === "cercanas" ? (
                <TablaCercanas
                  filtros={filtros}
                  tabla={tabla}
                  enlace={enlace}
                  por={por}
                />
              ) : (
                <TablaGrupos
                  filtros={filtros}
                  tabla={tabla}
                  enlace={enlace}
                  por={por}
                />
              )}
            </div>
          </section>
        </div>
      )}

      <section className="calc" id="calc" aria-labelledby="h-calc">
        <h2 className="t-sec" id="h-calc">
          Cómo se calcula
        </h2>
        {/* v4.2: los tres primeros son los del diseño; los demás guardan lo
            que la página ya explicaba, también plegado. */}
        <details>
          <summary>
            Días en evaluación
            <ChevronCalc />
          </summary>
          <p>
            Van del paso a evaluación hasta la primera adjudicación. El cierre
            se toma de la versión del proceso que lo pasa a evaluación, porque
            la fecha de cierre del OCDS no es confiable.
          </p>
        </details>
        <details>
          <summary>
            Rango de ofertas
            <ChevronCalc />
          </summary>
          <p>
            Usa todas las ofertas publicadas en quetzales, también las que no
            cumplieron requisitos.
          </p>
        </details>
        <details>
          <summary>
            Datos personales
            <ChevronCalc />
          </summary>
          <p>
            Si un título trae el nombre o el número de afiliación de un
            paciente, Radar lo oculta en la página, en el CSV y en el servidor
            MCP. La regla busca lo que sigue a «paciente», «afiliado» o
            «afiliación», así que puede no detectar todos los casos.
          </p>
        </details>
        <details>
          <summary>
            Qué procesos entran
            <ChevronCalc />
          </summary>
          <p>
            Las cifras, el histograma y las tablas usan solo procesos
            adjudicados con cierre de ofertas deducido, publicados en los meses
            cargados (
            {opciones.meses.length === 1
              ? "1 mes"
              : `${opciones.meses.length} meses`}
            ). No cuentan las adjudicaciones canceladas. El monto es la suma
            adjudicada de cada NOG, en quetzales. El periodo filtra por mes de
            publicación. Lo que escribes se busca como palabras en el título y
            los productos de cada proceso.
          </p>
          <p>
            Radar usa los archivos de datos abiertos de Guatecompras, que traen
            procesos con NOG. Las compras de baja cuantía y otras publicaciones
            sin concurso (NPG) no vienen en esos archivos.
          </p>
        </details>
        <details>
          <summary>
            Medianas y rubro
            <ChevronCalc />
          </summary>
          <p>
            Damos la mediana y «la mitad, entre X y Y» (percentiles 25 y 75)
            solo con 5 procesos o más que publican el dato. El rubro se deduce
            de los códigos UNSPSC de los productos: no es la categoría oficial.
          </p>
        </details>
        <details>
          <summary>
            Archivos CSV
            <ChevronCalc />
          </summary>
          <p>
            Los dos CSV (una fila por proceso o una por proveedor adjudicado)
            incluyen todos los procesos adjudicados que cumplen los filtros,
            tengan o no cierre de ofertas deducido, hasta{" "}
            {numero(MAX_FILAS_CSV)} procesos por archivo. Traen la fecha de
            corte y los filtros, para que el reporte se pueda repetir.{" "}
            {ACLARACION_PAGO} {ACLARACION_PDF}
          </p>
        </details>
        <details>
          <summary>
            Compras cercanas
            <ChevronCalc />
          </summary>
          <p>
            «Compras cercanas» agrupa compras directas con oferta electrónica
            (artículo 43, inciso b, de la Ley de Contrataciones del Estado) de
            la misma unidad al mismo proveedor y del mismo producto cuando el
            título trae código IGSS (sin código, el grupo es solo de unidad y
            proveedor). Entran las adjudicadas desde Q
            {MINIMO.toLocaleString("en-US")} y por debajo de Q
            {LIMITE.toLocaleString("en-US")}, con el monto publicado de cada
            proveedor en su NOG (no el pagado) y su día de adjudicación. Una
            compra entra al grupo si se adjudicó el mismo día que la anterior
            (o, con «Hasta 7 días entre una y otra», a 7 días o menos); se
            muestran los grupos de 2 compras o más que juntas pasan de Q
            {LIMITE.toLocaleString("en-US")}. Solo cuenta esa modalidad, y las
            compras de baja cuantía no vienen en los datos abiertos. Los grupos
            se calculan en cada carga de datos. Los filtros de periodo, rubro,
            departamento y palabras eligen grupos con al menos una compra que
            los cumple. «{ENTRE}» cuenta las compras del grupo desde Q
            {UMBRAL_MIN_GTQ.toLocaleString("en-US")} y por debajo de Q
            {LIMITE.toLocaleString("en-US")}.
          </p>
        </details>
        <p className="t-sm mut">
          Los indicadores describen datos publicados en Guatecompras. No
          califican a ninguna entidad ni proveedor.
        </p>
      </section>
    </div>
  );
}

/** Filtros que no se pudieron leer: el error, legible, y una salida. */
export function ExplorarInvalido({ error }: { error: string }) {
  return (
    <div className="exp">
      <section className="qh" aria-label="Pregunta">
        <h1 className="t-page">Analiza compras públicas</h1>
        <div className="aviso" role="alert">
          <p className="strong">Ese enlace no es válido.</p>
          <p className="t-sm mut">{error}.</p>
          <p>
            <Link className="lnk" href="/analisis">
              Ver todos los procesos
            </Link>
          </p>
        </div>
      </section>
    </div>
  );
}

function hrefConPor(href: string, n: number): string {
  const url = new URL(href, "http://radar.local");
  if (n !== 10) {
    url.searchParams.set("por", String(n));
  } else {
    url.searchParams.delete("por");
  }
  return `${url.pathname}${url.search}`;
}

function PaginacionAnalisis({
  pagina,
  total,
  tamano,
  enlace,
}: {
  pagina: number;
  total: number;
  tamano: number;
  enlace: (c: Parameters<typeof consultaAnalisis>[1]) => string;
}) {
  // La API pagina solo hasta MAX_PAGINA: más allá, el CSV.
  const paginas = Math.min(paginasDe(total, tamano), MAX_PAGINA);
  const visibles = Math.min(total, paginas * tamano);
  return (
    <>
      <Paginacion
        pagina={pagina}
        total={visibles}
        tamano={tamano}
        zona="resultados"
        anterior={
          pagina > 1
            ? enlace({ pagina: pagina - 1 === 1 ? null : String(pagina - 1) })
            : null
        }
        siguiente={
          pagina < paginas ? enlace({ pagina: String(pagina + 1) }) : null
        }
        tamanos={tamanosDe((n: TamanoUi) =>
          hrefConPor(enlace({ pagina: null }), n),
        )}
      />
      {visibles < total && (
        <p className="t-sm mut">
          Se muestran las primeras {formatoEntero(visibles)} filas. Para ver
          todas, descarga el CSV.
        </p>
      )}
    </>
  );
}

function ChevronCalc() {
  return (
    <svg className="i calc-chev" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

function Circuito() {
  return (
    <svg
      className="circ"
      viewBox="0 0 520 84"
      aria-hidden="true"
      fill="none"
      stroke="var(--line)"
      strokeWidth="1.5"
    >
      <path d="M0 64h150l24-24h120l20-20h206" />
      <path d="M170 84l30-30h130l18 18h172" />
      <path d="M300 0v14l16 16h110l22-22h72" />
      <circle cx="150" cy="64" r="3" fill="var(--line)" />
      <circle cx="294" cy="40" r="3" fill="var(--line)" />
      <circle cx="348" cy="72" r="3" fill="var(--line)" />
      <circle cx="426" cy="30" r="3" fill="var(--line)" />
    </svg>
  );
}

function Cifra({
  etiqueta,
  cifra,
  clase,
  valor,
}: {
  etiqueta: string;
  cifra: CifraAnalisis;
  clase: string;
  valor: (n: number) => string;
}) {
  let principal: ReactNode;
  let detalle: string;
  if (cifra.mediana !== null && cifra.p25 !== null && cifra.p75 !== null) {
    principal = (
      <span className={`t-fig ${clase}`}>{valor(cifra.mediana)}</span>
    );
    detalle = `la mitad, entre ${valor(cifra.p25)} y ${valor(cifra.p75)}`;
  } else {
    principal = (
      <span className="sin">Sin datos suficientes para una mediana</span>
    );
    detalle =
      cifra.minimo === null || cifra.maximo === null
        ? "ningún proceso publica el dato"
        : cifra.minimo === cifra.maximo
          ? `${valor(cifra.minimo)} en ${cifra.n === 1 ? "1 proceso" : `${cifra.n} procesos`}`
          : `de ${valor(cifra.minimo)} a ${valor(cifra.maximo)} en ${cifra.n} procesos`;
  }
  return (
    <div className="kpi">
      <span className="t-lbl">{etiqueta}</span>
      {principal}
      <span className="t-sm mut">{detalle}</span>
    </div>
  );
}

function SeccionHistograma({
  filtros,
  histograma,
  mediana,
  enlace,
}: {
  filtros: FiltrosAnalisis;
  histograma: { tramo: Tramo; n: number }[];
  mediana: number | null;
  enlace: (c: Parameters<typeof consultaAnalisis>[1]) => string;
}) {
  const maximo = Math.max(1, ...histograma.map((b) => b.n));
  const redonda = mediana === null ? null : Math.round(mediana);
  const conMediana = (t: Tramo) =>
    redonda !== null &&
    redonda >= t.desde &&
    (t.hasta === null || redonda <= t.hasta);
  const elegido = tramoDe(filtros.dias);
  return (
    <section className="sh" aria-labelledby="h-hist">
      <div className="sh-r">
        <h2 className="t-sec" id="h-hist">
          Días en evaluación
        </h2>
        <p className="t-sm mut">
          Del cierre de ofertas a la adjudicación, por semana de espera. Toca
          una barra para filtrar la tabla.
        </p>
      </div>
      <Histograma
        barras={histograma.map(({ tramo, n }) => {
          const seleccionada = tramo.clave === filtros.dias;
          const med = conMediana(tramo);
          return {
            href: enlace({
              dias: seleccionada ? null : tramo.clave,
              pestana: null,
              pagina: null,
            }),
            seleccionada,
            mediana: med,
            etiqueta:
              tramo.hasta === null
                ? `${tramo.desde} o más`
                : `${tramo.desde}–${tramo.hasta}`,
            n,
            v: n / maximo,
          };
        })}
      />
      {elegido !== null && (
        <p className="selrow" role="status">
          <span>
            La tabla muestra solo procesos con{" "}
            <b className="strong">{textoTramo(elegido)} días</b>.
          </span>
          <Link
            className="lnk"
            href={enlace({ dias: null, pagina: null })}
            scroll={false}
            prefetch={false}
          >
            Quitar este filtro
            <Pendiente zona="resultados" />
          </Link>
        </p>
      )}
    </section>
  );
}

/** «Q2,940 a Q12,600», «Una oferta», «todas por Q10,000». */
export function textoRango(fila: ProcesoFila): string {
  const { ofertaMinGtq: min, ofertaMaxGtq: max, ofertasGtq } = fila;
  if (min === null || max === null || ofertasGtq === 0) {
    return "Sin ofertas en quetzales";
  }
  if (ofertasGtq === 1) {
    // v4.2: el monto de esa única oferta ya está en «Adjudicado» o en la ficha.
    return "Una oferta";
  }
  if (redondo(min) === redondo(max)) {
    return `todas por ${redondo(min)}`;
  }
  return `${redondo(min)} a ${redondo(max)}`;
}

export function TablaProcesos({
  filtros,
  tabla,
  enlace,
  por = 10,
}: {
  filtros: FiltrosAnalisis;
  tabla: Extract<TablaAnalisis, { tipo: "procesos" }>;
  enlace: (c: Parameters<typeof consultaAnalisis>[1]) => string;
  por?: number;
}) {
  const volver = consultaAnalisis(filtros);
  const tramo = tramoDe(filtros.dias);
  return (
    <>
      <TablaDesplazable etiqueta="Procesos">
        <table className="tbl recs">
          <caption className="sr">Procesos</caption>
          <thead>
            <tr>
              <th scope="col">Qué se compró</th>
              <th scope="col">Unidad</th>
              <th scope="col">Cierre</th>
              <th scope="col" className="r">
                Días en evaluación
              </th>
              <th scope="col" className="r">
                Ofertas
              </th>
              <th scope="col" className="r">
                Rango de ofertas
              </th>
              <th scope="col" className="r">
                Adjudicado
              </th>
            </tr>
          </thead>
          <tbody>
            {tabla.filas.map((f) => (
              <tr key={f.nog} id={`proceso-${f.nog}`}>
                {/* v4.2: el título enlaza y el NOG va debajo. El nombre del
                    enlace lleva el número para quien lo busca por NOG. */}
                <td className="t">
                  <Link
                    className="pn"
                    href={`/analisis/proceso/${f.nog}${volver === "" ? "" : `?${volver}`}`}
                    prefetch={false}
                    aria-label={`${aTitulo(f.titulo) || "Título no publicado"}, ${f.tipoNumero === "NPG" ? "NPG" : "NOG"} ${f.nog}`}
                    // Se corta a 2 líneas: con el puntero se lee entero; en
                    // la ficha, siempre.
                    title={aTitulo(f.titulo) || undefined}
                  >
                    {aTitulo(f.titulo) || "Título no publicado"}
                    <Pendiente zona={`proceso-${f.nog}`} />
                  </Link>
                  <span className="nog num">
                    {f.tipoNumero === "NPG" ? "NPG" : "NOG"}&nbsp;{f.nog}
                  </span>
                </td>
                <td className="u" data-l="Unidad">
                  <span className="u1">
                    {aNombre(f.unidad) || "No publicada"}
                  </span>
                  <EntidadDe unidad={f.unidad} entidad={f.entidad} />
                </td>
                <td className="nw" data-l="Cierre">
                  {fechaCorta(f.cierre)}
                </td>
                <td className="r num dd" data-l="Días en evaluación">
                  {f.diasEvaluacion}
                </td>
                <td className="r num" data-l="Ofertas">
                  {f.ofertas ?? "No publicadas"}
                </td>
                <td className="r num" data-l="Rango de ofertas">
                  {textoRango(f)}
                </td>
                <td className="r num" data-l="Adjudicado">
                  {formatoMonto(f.montoGtq) ?? "Monto no publicado"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TablaDesplazable>
      <div className="cap">
        <span>
          Mostrando {numero(tabla.filas.length)} de {numero(tabla.total)}
          {tramo === null
            ? ", ordenados por fecha de cierre, del más reciente al más antiguo."
            : ` procesos con ${textoTramo(tramo)} días, ordenados por fecha de cierre.`}
        </span>
      </div>
      <PaginacionAnalisis
        pagina={filtros.pagina}
        total={tabla.total}
        tamano={por}
        enlace={enlace}
      />
    </>
  );
}

const GRUPO = {
  unidad: {
    clave: "unidad",
    uno: "unidad",
    varios: "unidades",
    orden: "ordenadas por número de procesos",
    sin: "sin unidad publicada",
  },
  proveedor: {
    clave: "proveedor",
    uno: "proveedor",
    varios: "proveedores",
    orden: "ordenados por procesos adjudicados",
    sin: "sin proveedor publicado",
  },
  producto: {
    clave: "codigo_igss",
    uno: "producto",
    varios: "productos",
    orden:
      "ordenados por número de procesos. La mediana aparece desde 5 procesos",
    sin: "sin código IGSS en el título",
  },
} as const;

function TablaGrupos({
  filtros,
  tabla,
  enlace,
  por: tamano = 10,
}: {
  filtros: FiltrosAnalisis;
  tabla: Extract<TablaAnalisis, { tipo: "grupos" }>;
  enlace: (c: Parameters<typeof consultaAnalisis>[1]) => string;
  por?: number;
}) {
  const por = filtros.pestana as keyof typeof GRUPO;
  const g = GRUPO[por];
  const { agrupados } = tabla;
  const filtrar = (clave: string) =>
    enlace({
      [g.clave]: clave,
      pestana: null,
      pagina: null,
      dias: null,
    } as Parameters<typeof consultaAnalisis>[1]);
  const dato = (n: number | null) => (n === null ? SIN : String(Math.round(n)));
  if (agrupados.total === 0) {
    return (
      <p className="cap">
        Ningún proceso de estos filtros tiene{" "}
        {g.uno === "producto" ? "código IGSS" : g.uno} publicado.
      </p>
    );
  }
  return (
    <>
      <TablaDesplazable etiqueta={`Procesos por ${g.uno}`}>
        <table className="tbl recs">
          <caption className="sr">{`Procesos por ${g.uno}`}</caption>
          <thead>
            {por === "unidad" ? (
              <tr>
                <th scope="col">Unidad</th>
                <th scope="col" className="r">
                  Procesos
                </th>
                <th scope="col" className="r">
                  Días en evaluación, mediana
                </th>
                <th scope="col" className="r">
                  Ofertas, mediana
                </th>
                <th scope="col" className="r">
                  Monto adjudicado, mediana
                </th>
              </tr>
            ) : por === "proveedor" ? (
              <tr>
                <th scope="col">Proveedor</th>
                <th scope="col" className="r">
                  Procesos adjudicados
                </th>
                <th scope="col" className="r">
                  Ofertas presentadas
                </th>
                <th scope="col" className="r">
                  Monto adjudicado, total
                </th>
              </tr>
            ) : (
              <tr>
                <th scope="col">Código IGSS</th>
                <th scope="col">Producto</th>
                <th scope="col" className="r">
                  Procesos
                </th>
                <th scope="col" className="r">
                  Días en evaluación, mediana
                </th>
                <th scope="col" className="r">
                  Ofertas, mediana
                </th>
              </tr>
            )}
          </thead>
          <tbody>
            {agrupados.grupos.map((x) =>
              por === "unidad" ? (
                <tr key={x.clave}>
                  <td className="t">
                    <Link href={filtrar(x.clave)}>
                      {aNombre(x.nombre) || `GCUC ${x.clave}`}
                    </Link>
                  </td>
                  <td className="r num" data-l="Procesos">
                    {numero(x.n)}
                  </td>
                  <td className="r num" data-l="Días, mediana">
                    {dato(x.dias)}
                  </td>
                  <td className="r num" data-l="Ofertas, mediana">
                    {dato(x.ofertas)}
                  </td>
                  <td className="r num" data-l="Monto, mediana">
                    {x.monto === null ? SIN : redondo(x.monto)}
                  </td>
                </tr>
              ) : por === "proveedor" ? (
                <tr key={x.clave}>
                  <td className="t">
                    <Link href={filtrar(x.clave)}>
                      {aProveedorNombre(x.nombre) || x.clave}
                    </Link>
                  </td>
                  <td className="r num" data-l="Adjudicados">
                    {numero(x.n)}
                  </td>
                  <td className="r num" data-l="Ofertas presentadas">
                    {x.ofertasPresentadas === null || x.ofertasPresentadas === 0
                      ? "No publicadas"
                      : numero(x.ofertasPresentadas)}
                  </td>
                  <td className="r num" data-l="Monto adjudicado">
                    {formatoMonto(x.monto) ?? "Monto no publicado"}
                  </td>
                </tr>
              ) : (
                <tr key={x.clave}>
                  <td>
                    <Link href={filtrar(x.clave)}>{x.clave}</Link>
                  </td>
                  <td className="t">
                    {aTitulo(x.nombre) || "Título no publicado"}
                  </td>
                  <td className="r num" data-l="Procesos">
                    {numero(x.n)}
                  </td>
                  <td className="r num" data-l="Días, mediana">
                    {dato(x.dias)}
                  </td>
                  <td className="r num" data-l="Ofertas, mediana">
                    {dato(x.ofertas)}
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </TablaDesplazable>
      <div className="cap">
        <span>
          Mostrando {numero(agrupados.grupos.length)} de{" "}
          {numero(agrupados.total)} {agrupados.total === 1 ? g.uno : g.varios},{" "}
          {g.orden}.
          {agrupados.sinGrupo > 0 &&
            ` ${agrupados.sinGrupo === 1 ? "1 proceso" : `${numero(agrupados.sinGrupo)} procesos`} ${g.sin}.`}
          {por === "producto" &&
            " El nombre es el título de su proceso más reciente."}
        </span>
      </div>
      <PaginacionAnalisis
        pagina={filtros.pagina}
        total={agrupados.total}
        tamano={tamano}
        enlace={enlace}
      />
    </>
  );
}

export function TablaCercanas({
  filtros,
  tabla,
  enlace,
  por = 10,
}: {
  filtros: FiltrosAnalisis;
  tabla: Extract<TablaAnalisis, { tipo: "cercanas" }>;
  enlace: (c: Parameters<typeof consultaAnalisis>[1]) => string;
  por?: number;
}) {
  const volver = consultaAnalisis(filtros);
  const csv = consultaAnalisis(filtros, { pagina: null, pestana: null });
  const csvDe = (grupo: string | null) =>
    `/analisis/csv?${csv === "" ? "" : `${csv}&`}por=grupo${grupo === null ? "" : `&grupo=${encodeURIComponent(grupo)}`}`;
  const limite = `Q${LIMITE.toLocaleString("en-US")}`;
  return (
    <div className="cc">
      <p className="t-sm">
        Compras directas de la misma unidad al mismo proveedor, cada una por
        debajo de {limite}, que juntas pasan de {limite} en pocos días. Si el
        título trae código IGSS, son del mismo producto; si no, el grupo es solo
        de unidad y proveedor («Sin código de producto»).
      </p>
      <p className="note">{AVISO_CERCANAS}</p>
      <div
        className="vent"
        role="group"
        aria-label="Días entre una compra y otra"
      >
        {(
          [
            [0, "Mismo día"],
            [7, "Hasta 7 días entre una y otra"],
          ] as const
        ).map(([v, texto]) => (
          <Link
            key={v}
            className="btn btn-sec"
            href={enlace({ ventana: v === 0 ? null : "7", pagina: null })}
            scroll={false}
            prefetch={false}
            aria-current={filtros.ventana === v ? "true" : undefined}
          >
            {texto}
            <Pendiente zona="resultados" />
          </Link>
        ))}
      </div>
      {tabla.total === 0 ? (
        <p className="cap">
          Con estos filtros no hay compras cercanas que sumen más de {limite}.
        </p>
      ) : (
        <>
          <TablaDesplazable etiqueta="Compras cercanas">
            <table className="tbl recs">
              <caption className="sr">Compras cercanas</caption>
              <thead>
                <tr>
                  <th scope="col">Unidad</th>
                  <th scope="col">Proveedor</th>
                  <th scope="col">Producto</th>
                  <th scope="col">Compras</th>
                  <th scope="col">Monto de cada compra</th>
                  <th scope="col">{ENTRE}</th>
                  <th scope="col" className="r">
                    Suma
                  </th>
                </tr>
              </thead>
              {tabla.grupos.map((g) => (
                <tbody key={g.id}>
                  <tr>
                    <td className="t">
                      {aNombre(g.unidad.nombre) || `GCUC ${g.unidad.gcuc}`}
                      <EntidadDe
                        unidad={g.unidad.nombre}
                        entidad={g.entidad.nombre}
                      />
                    </td>
                    <td data-l="Proveedor">
                      {aProveedorNombre(g.proveedor.nombre) ||
                        "Nombre no publicado"}
                      <span className="t-sm mut cc-e">
                        NIT {g.proveedor.nit}
                      </span>
                    </td>
                    <td data-l="Producto">
                      {g.codigoIgss === null
                        ? "Sin código de producto"
                        : `Código IGSS ${g.codigoIgss}`}
                    </td>
                    <td data-l="Compras">{textoFechasGrupo(g)}</td>
                    <td className="num" data-l="Monto de cada compra">
                      {textoMontoTipico(g)}
                    </td>
                    <td className="num" data-l={ENTRE}>
                      {textoCerca(g)}
                    </td>
                    <td className="r num" data-l="Suma">
                      <span className="m-monto">
                        {formatoMonto(g.sumaGtq) ?? g.sumaGtq}
                      </span>
                    </td>
                  </tr>
                  <tr className="cc-n">
                    <td colSpan={7}>
                      <details>
                        <summary className="lnk">
                          {g.n > g.compras.length
                            ? `Ver los primeros ${g.compras.length} NOG`
                            : `Ver los ${g.compras.length} NOG`}
                        </summary>
                        <ul>
                          {g.compras.map((c) => (
                            <li key={c.nog} id={`cc-${g.id}-${c.nog}`}>
                              <Link
                                className="hit num"
                                href={`/analisis/proceso/${c.nog}${volver === "" ? "" : `?${volver}`}`}
                                prefetch={false}
                              >
                                {c.tipoNumero === "NPG" ? "NPG" : "NOG"} {c.nog}
                                <Pendiente zona={`cc-${g.id}-${c.nog}`} />
                              </Link>
                              <span className="num">
                                {formatoMonto(c.montoGtq) ?? c.montoGtq}
                              </span>
                              <span className="mut">{diaCorto(c.fecha)}</span>
                              <span className="cc-t">
                                {aTitulo(c.titulo) || "Título no publicado"}
                              </span>
                            </li>
                          ))}
                        </ul>
                        <EnlaceCsv href={csvDe(g.id)}>
                          Ver {g.n === 1 ? "el" : `los ${numero(g.n)}`} en CSV
                        </EnlaceCsv>
                      </details>
                    </td>
                  </tr>
                </tbody>
              ))}
            </table>
          </TablaDesplazable>
          <div className="cap">
            <span>
              {avisoTopeCercanas(tabla.total, tabla.grupos.length) ?? (
                <>
                  Mostrando {numero(tabla.grupos.length)} de{" "}
                  {numero(tabla.total)} {tabla.total === 1 ? "grupo" : "grupos"}
                  , ordenados por suma, de mayor a menor.
                </>
              )}{" "}
              <EnlaceCsv href={csvDe(null)}>
                Descargar todos en CSV (una fila por compra)
              </EnlaceCsv>
            </span>
          </div>
          <PaginacionAnalisis
            pagina={filtros.pagina}
            total={tabla.total}
            tamano={por}
            enlace={enlace}
          />
        </>
      )}
    </div>
  );
}
