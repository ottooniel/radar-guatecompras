import { redondo, textoDias, textoRango } from "@/lib/compras";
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
  UMBRAL_MIN_GTQ,
} from "@radar-guatecompras/core/formato";
import {
  aNombre,
  aProveedorNombre,
  aTitulo,
  modalidadSinArticulo,
  unidadYEntidad,
} from "@radar-guatecompras/core/titulo";
import Link from "next/link";
import type { ReactNode } from "react";
import { textoVisible, usaCualquiera } from "@/lib/consulta-or";
import { fechaCorta } from "@/lib/fechas";
import { paginasDe, tamanosDe, type TamanoUi } from "@/lib/pagina-ui";
import {
  Acciones,
  AgregarFiltro,
  AvisoPestana,
  EnlaceAResultados,
  EnlaceCsv,
  Histograma,
  Pregunta,
  PestanasAnalisis,
  SeccionCalc,
} from "./ExplorarCliente";
import { Icono } from "./iconos";
import { IrAlAncla } from "./IrAlAncla";
import { Paginacion } from "./Paginacion";
import { PasarFoco, Pendiente } from "./Pendiente";
import { TablaDesplazable } from "./TablaDesplazable";
import { TooltipTitulo } from "./TooltipTitulo";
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
      /** Compras de todos los grupos: las filas del CSV sin el tope. */
      compras: number;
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
const contar = (n: number, uno: string, varios: string, cero = "ningún") =>
  n === 0 ? `${cero} ${uno}` : `${numero(n)} ${n === 1 ? uno : varios}`;
/** Columna de las compras cerca del límite: «Entre Q85,000 y Q90,000». */
const ENTRE = `Entre Q${UMBRAL_MIN_GTQ.toLocaleString("en-US")} y Q${LIMITE.toLocaleString("en-US")}`;
const SIN_CERCANAS = `Con estos filtros no hay compras cercanas que sumen más de Q${LIMITE.toLocaleString("en-US")}.`;

/** Unidad y, debajo, la entidad si el nombre no la repite. */
function UnidadYEntidad({
  unidad,
  entidad,
  falta,
  href,
}: {
  unidad: string | null;
  entidad: string | null;
  /** Lo que se dice si la unidad no se publicó. */
  falta: string;
  /** Enlace de la unidad. */
  href?: string;
}) {
  const { arriba, abajo } =
    aNombre(unidad) === ""
      ? { arriba: falta, abajo: aNombre(entidad) || null }
      : unidadYEntidad(unidad, entidad);
  return (
    <>
      {href === undefined ? (
        <span className="u1">{arriba}</span>
      ) : (
        <Link href={href}>
          {arriba}
          <PasarFoco a="mas-filtro" />
        </Link>
      )}
      {abajo !== null && <span className="t-sm mut ent">{abajo}</span>}
    </>
  );
}

const quetzales = (n: number) => redondo(String(Math.round(n)));
const SIN = "Sin datos suficientes";

/**
 * Filtros del CSV y de su conteo: el rango de días, como en la tabla, solo
 * cuenta en Procesos.
 */
export function filtrosDelCsv(filtros: FiltrosAnalisis): FiltrosAnalisis {
  return filtros.pestana === "procesos" ? filtros : { ...filtros, dias: null };
}

/**
 * Notas del menú Descargar CSV: el tope si `total` (procesos con estos
 * filtros, también sin cierre deducido) pasa de MAX_FILAS_CSV, cuántos no
 * entran en las cifras de la página (`conDias`), el tamaño aproximado y qué son
 * las 2 líneas de arriba.
 */
export function notasCsv(total: number, conDias = total): string[] {
  const sinDias = total - conDias;
  const procesos = Math.min(total, MAX_FILAS_CSV);
  const mb = (procesos * BYTES_POR_PROCESO_CSV) / 1_000_000;
  return [
    ...(total > MAX_FILAS_CSV
      ? [
          `Trae los primeros ${numero(MAX_FILAS_CSV)} procesos de ${numero(total)}. Agrega filtros para bajar el resto.`,
        ]
      : []),
    // Con el tope puede que no quepan (van al final): se habla del total.
    ...(sinDias > 0
      ? [
          `El total incluye ${sinDias === 1 ? "1 proceso" : `${numero(sinDias)} procesos`} sin días de evaluación, que las cifras de esta página no cuentan.`,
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

/**
 * Lo que se anuncia al cambiar de pestaña o de ventana. Sin procesos con días
 * (`conDias` 0), todas menos «Compras cercanas» son «Procesos» y cuentan `csv`.
 */
export function avisoDePestana(
  filtros: FiltrosAnalisis,
  tabla: TablaAnalisis,
  conDias: number,
  csv: number,
): { que: string; cuantos: string } {
  if (tabla.tipo === "cercanas") {
    return {
      que:
        filtros.ventana === 0
          ? "Compras cercanas"
          : "Compras cercanas, hasta 7 días entre una y otra",
      cuantos: contar(tabla.total, "grupo", "grupos"),
    };
  }
  if (conDias === 0 || tabla.tipo === "procesos") {
    const n = tabla.tipo === "procesos" && conDias > 0 ? tabla.total : csv;
    return {
      que: "Procesos",
      // Sin ninguno se dice «No encontramos procesos con estos filtros».
      cuantos:
        conDias === 0 && csv === 0 ? "" : contar(n, "proceso", "procesos"),
    };
  }
  const { uno, varios } = GRUPO[filtros.pestana as keyof typeof GRUPO];
  return {
    que: `Por ${uno}`,
    cuantos: contar(
      tabla.agrupados.total,
      uno,
      varios,
      uno === "unidad" ? "ninguna" : "ningún",
    ),
  };
}

/**
 * Lo que se anuncia al cambiar un filtro. `cuenta`: cuántos procesos quedan, o
 * grupos en «Compras cercanas»; "" si eso ya lo dice `especial`, el aviso que
 * la página muestra en vez de las cifras o, con menos de 5 procesos, sobre
 * ellas.
 */
export function avisoDeFiltros(
  filtros: FiltrosAnalisis,
  tabla: TablaAnalisis,
  { n, consultaVacia }: Pick<ResumenAnalisis, "n" | "consultaVacia">,
  csv: number,
  hayCercanas: boolean,
): { cuenta: string; especial: string } {
  if (consultaVacia) {
    return {
      cuenta: "",
      especial: `«${filtros.q}» son palabras comunes que no se pueden buscar. Escribe un producto o servicio, por ejemplo «medicamentos».`,
    };
  }
  // Con grupos, la tabla sale aunque no haya procesos con días de evaluación.
  const enGrupos = tabla.tipo === "cercanas" && (n > 0 || hayCercanas);
  const tramo = tabla.tipo === "procesos" ? tramoDe(filtros.dias) : null;
  let cuenta = "";
  if (enGrupos) {
    cuenta =
      tabla.total === 0
        ? SIN_CERCANAS
        : `Hay ${contar(tabla.total, "grupo", "grupos")} de compras cercanas.`;
  } else if (n > 0 && tabla.tipo === "procesos" && tramo !== null) {
    cuenta = `La tabla muestra solo procesos con ${textoTramo(tramo)} días: ${contar(tabla.total, "proceso", "procesos")}.`;
  } else if (n >= 5) {
    cuenta = `Hay ${numero(n)} procesos.`;
  }
  let especial = "";
  if (n > 0) {
    if (n < 5) {
      especial = `Solo hay ${contar(n, "proceso", "procesos")} con estos filtros. Mostramos cada uno; la mediana aparece desde 5.`;
    }
  } else if (csv > 0) {
    const uno = csv === 1;
    especial = `Hay ${contar(csv, "proceso adjudicado", "procesos adjudicados")} con estos filtros, sin días de evaluación. Las cifras y tablas de esta página no ${uno ? "lo" : "los"} cuentan${hayCercanas ? ", salvo «Compras cercanas», que no usa esos días" : ""}. Descarga el CSV para ${uno ? "verlo" : "verlos"}.`;
  } else if (!enGrupos) {
    especial = `No encontramos procesos con estos filtros. ${filtros.desde !== null || filtros.hasta !== null ? "Quita el periodo" : "Quita un filtro"} o usa una palabra más general.`;
  }
  return { cuenta, especial };
}

/** Explorar en Análisis (A1-Explorar.dc.html), sin el resumen de IA (V4). */
export function Explorar({
  filtros,
  opciones,
  resumen,
  histograma,
  tabla,
  cercanas,
  cercanasOtraVentana = 0,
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
  /** Los que hay con la otra ventana, si con esta no hay ninguno. */
  cercanasOtraVentana?: number;
  /** Fecha de los datos («24 de noviembre»), o null. */
  corte: string | null;
  /** Procesos que traería el CSV sin el tope (totalCsv con filtrosDelCsv). */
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
    return q === "" ? "/analisis?pestana=procesos" : `/analisis?${q}`;
  };
  const meses = mesesEn(filtros, opciones.meses);
  const primerMes = opciones.meses[0];
  // Termina en el enlace a Guatecompras.
  const fuera =
    filtros.desde !== null &&
    primerMes !== undefined &&
    filtros.desde < primerMes
      ? `Radar guarda los últimos ${contar(opciones.meses.length, "mes", "meses")}, desde ${mesCorto(primerMes)}. Para antes, descarga los archivos del OCDS de `
      : null;
  const conPeriodo = filtros.desde !== null || filtros.hasta !== null;
  const titulo = tituloDeBusqueda(filtros, fichas);
  const consultaCsv = consultaAnalisis(filtrosDelCsv(filtros), {
    pagina: null,
    pestana: null,
  });
  const acciones = (
    <section className="acts" aria-label="Acciones con estos resultados">
      {/* `key`: con otra búsqueda, el aviso de la anterior sale. */}
      <Acciones
        key={base}
        csv={`/analisis/csv${consultaCsv === "" ? "" : `?${consultaCsv}`}`}
        consulta={base}
        titulo={titulo}
        corte={corte}
        notas={notasCsv(csv, resumen.n)}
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
  );
  const enCercanas = filtros.pestana === "cercanas";
  const hayCercanas = cercanas + cercanasOtraVentana > 0;
  const { cuenta, especial } = avisoDeFiltros(
    filtros,
    tabla,
    resumen,
    csv,
    hayCercanas,
  );
  const sugerencias =
    ayuda === null || especial === ""
      ? []
      : [
          ...ayuda.palabras.map((q) => ({
            texto: `Prueba con «${q}»`,
            href: enlace({ q, pagina: null, dias: null }),
          })),
          ...(ayuda.entidad === null
            ? []
            : [
                {
                  texto: `Filtrar por entidad: ${ayuda.entidad.texto}`,
                  href: enlace({
                    q: null,
                    entidad: ayuda.entidad.valor,
                    pagina: null,
                    dias: null,
                  }),
                },
              ]),
        ];
  const sinProcesos = (
    <>
      <p className="strong">{especial}</p>
      {sugerencias.length > 0 && (
        <ul className="sug">
          {sugerencias.map((s) => (
            <li key={s.href}>
              <Link className="lnk" href={s.href}>
                {s.texto}
                <PasarFoco a="mas-filtro" />
              </Link>
            </li>
          ))}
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
            <PasarFoco a="mas-filtro" />
          </Link>
        </p>
      )}
    </>
  );

  return (
    <div className="exp">
      <AvisoPestana
        busqueda={consultaAnalisis(filtros, {
          pestana: null,
          ventana: null,
          pagina: null,
          // Sin días de evaluación, las pestañas quitan el rango.
          ...(resumen.n === 0 && { dias: null }),
        })}
        {...avisoDePestana(filtros, tabla, resumen.n, csv)}
        resultado={[
          cuenta,
          especial,
          ...sugerencias.map((s) => `${s.texto}.`),
          fuera === null ? "" : `${fuera}Guatecompras.`,
        ]
          .filter((texto) => texto !== "")
          .join(" ")}
      />
      <section className="qh" aria-label="Pregunta">
        <div className="tw">
          <h1 className="t-page">Análisis de compras públicas</h1>
        </div>
        <Pregunta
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
                <PasarFoco a="mas-filtro" />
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

      {/* Los avisos no son regiones vivas: los dice AvisoPestana. */}
      {fuera !== null && (
        <div className="aviso">
          <p>
            {fuera}
            <a href="https://ocds.guatecompras.gt/descarga-datos">
              Guatecompras
            </a>
            .
          </p>
        </div>
      )}

      {resumen.consultaVacia ? (
        <div className="aviso" id="resultados">
          <p>{especial}</p>
        </div>
      ) : resumen.n === 0 && (csv > 0 || hayCercanas) ? (
        <div className="res" id="resultados">
          {/* Los grupos no dependen de los días de evaluación. Las otras
              pestañas estarían vacías: aquí todas son «Procesos». El rango de
              días no va en los enlaces: ningún proceso los tiene. */}
          {hayCercanas && (
            <PestanasAnalisis
              pestanas={[
                {
                  id: "procesos",
                  corta: "Procesos",
                  larga: "Procesos",
                  n: csv,
                  activa: !enCercanas,
                  href: enlace({ pestana: null, pagina: null, dias: null }),
                },
                {
                  id: "cercanas",
                  corta: "Cercanas",
                  larga: "Compras cercanas",
                  n: enCercanas ? cercanas : cercanas || cercanasOtraVentana,
                  activa: enCercanas,
                  href: enlace({
                    pestana: "cercanas",
                    pagina: null,
                    dias: null,
                    ...(!enCercanas &&
                      cercanas === 0 && {
                        ventana: filtros.ventana === 0 ? "7" : null,
                      }),
                  }),
                },
              ]}
            />
          )}
          {csv > 0 ? (
            <>
              <p className="aviso strong">{especial}</p>
              {acciones}
            </>
          ) : (
            !enCercanas && <div className="aviso">{sinProcesos}</div>
          )}
          {hayCercanas && tabla.tipo === "cercanas" && (
            <div id="panel-analisis">
              <TablaCercanas
                filtros={filtros}
                tabla={tabla}
                enlace={enlace}
                por={por}
              />
            </div>
          )}
        </div>
      ) : resumen.n === 0 ? (
        <div className="aviso" id="resultados">
          {sinProcesos}
        </div>
      ) : (
        <div className="res" id="resultados">
          {acciones}

          {especial !== "" && <p className="aviso strong">{especial}</p>}

          <section className="kpis tarjeta" aria-label="Cifras principales">
            <div className="kpi">
              <span className="t-lbl">Procesos</span>
              <span className="t-fig">{numero(resumen.n)}</span>
              <span className="t-sm mut">
                adjudicados {enMeses(meses)}, con días de evaluación
              </span>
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
                  procesos={csv}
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
        <IrAlAncla id="calc" />
        <h2 className="t-sec" id="h-calc">
          Cómo se calcula
        </h2>
        <div>
          {/* v4.2: los tres primeros son los del diseño; los demás guardan lo
            que la página ya explicaba, también plegado. */}
          <SeccionCalc numero={1} titulo="Días en evaluación">
            <p>
              Van del paso a evaluación hasta la primera adjudicación. El cierre
              se toma de la versión del proceso que lo pasa a evaluación, porque
              la fecha de cierre del OCDS no es confiable.
            </p>
          </SeccionCalc>
          <SeccionCalc numero={2} titulo="Rango de ofertas">
            <p>
              Usa todas las ofertas publicadas en quetzales, también las que no
              cumplieron requisitos.
            </p>
          </SeccionCalc>
          <SeccionCalc numero={3} titulo="Datos personales">
            <p>
              Si un título trae el nombre o el número de afiliación de un
              paciente, Radar lo oculta en la página, en el CSV y en el servidor
              MCP. La regla busca lo que sigue a «paciente», «afiliado» o
              «afiliación», así que puede no detectar todos los casos.
            </p>
          </SeccionCalc>
          <SeccionCalc numero={4} titulo="Qué procesos entran">
            <p>
              Las cifras, el histograma y las tablas usan solo procesos
              adjudicados con cierre de ofertas deducido, publicados en los
              meses cargados (
              {opciones.meses.length === 1
                ? "1 mes"
                : `${opciones.meses.length} meses`}
              ). No cuentan las adjudicaciones canceladas. El monto es la suma
              adjudicada de cada NOG, en quetzales. El periodo filtra por mes de
              publicación. Lo que escribes se busca como palabras en el título y
              los productos de cada proceso.
            </p>
            <p>
              Radar usa los archivos de datos abiertos de Guatecompras, que
              traen procesos con NOG. Las compras de baja cuantía y otras
              publicaciones sin concurso (NPG) no vienen en esos archivos.
            </p>
          </SeccionCalc>
          <SeccionCalc numero={5} titulo="Medianas y rubro">
            <p>
              Damos la mediana y «la mitad, entre X y Y» (percentiles 25 y 75)
              solo con 5 procesos o más que publican el dato. El rubro se deduce
              de los códigos UNSPSC de los productos: no es la categoría
              oficial.
            </p>
          </SeccionCalc>
          <SeccionCalc numero={6} titulo="Archivos CSV">
            <p>
              Los dos CSV (una fila por proceso o una por proveedor adjudicado)
              incluyen todos los procesos adjudicados que cumplen los filtros,
              tengan o no cierre de ofertas deducido, hasta{" "}
              {numero(MAX_FILAS_CSV)} procesos por archivo. Traen la fecha de
              corte y los filtros, para que el reporte se pueda repetir.{" "}
              {ACLARACION_PAGO} {ACLARACION_PDF}
            </p>
          </SeccionCalc>
          <SeccionCalc numero={7} titulo="Compras cercanas">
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
              compras de baja cuantía no vienen en los datos abiertos. Los
              grupos se calculan en cada carga de datos. Los filtros de periodo,
              rubro, departamento y palabras eligen grupos con al menos una
              compra que los cumple. «{ENTRE}» cuenta las compras del grupo
              desde Q{UMBRAL_MIN_GTQ.toLocaleString("en-US")} y por debajo de Q
              {LIMITE.toLocaleString("en-US")}.
            </p>
          </SeccionCalc>
          <p className="t-sm mut">
            Los indicadores describen datos publicados en Guatecompras. No
            califican a ninguna entidad ni proveedor.
          </p>
        </div>
      </section>
    </div>
  );
}

/** Filtros que no se pudieron leer: el error, legible, y una salida. */
export function ExplorarInvalido({ error }: { error: string }) {
  return (
    <div className="exp">
      <section className="qh" aria-label="Pregunta">
        <h1 className="t-page">Análisis de compras públicas</h1>
        <div className="aviso" role="alert">
          <p className="strong">Ese enlace no es válido.</p>
          <p className="t-sm mut">{error}.</p>
          <p>
            <EnlaceAResultados
              className="lnk"
              href="/analisis?pestana=procesos"
            >
              Ver todos los procesos
              <PasarFoco a="mas-filtro" />
            </EnlaceAResultados>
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
  return `${url.pathname}${url.search || "?pestana=procesos"}`;
}

function PaginacionAnalisis({
  pagina,
  total,
  tamano,
  enlace,
  procesos = 0,
  compras = 0,
}: {
  /** Procesos detrás de las filas: con más del tope, el CSV no los trae todos. */
  procesos?: number;
  /** Lo mismo en «Compras cercanas»: su CSV cuenta compras. */
  compras?: number;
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
          Se muestran las primeras {formatoEntero(visibles)} filas.{" "}
          {procesos > MAX_FILAS_CSV
            ? `El CSV trae hasta ${numero(MAX_FILAS_CSV)} procesos: agrega filtros para verlos todos.`
            : compras > MAX_FILAS_CSV
              ? `El CSV trae hasta ${numero(MAX_FILAS_CSV)} compras: agrega filtros para verlas todas.`
              : "Para ver todas, descarga el CSV."}
        </p>
      )}
    </>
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

export function SeccionHistograma({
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
  // El rango solo filtra la tabla de procesos: en las demás pestañas no se
  // anuncia. La URL lo guarda para cuando se vuelve a Procesos.
  const elegido = filtros.pestana === "procesos" ? tramoDe(filtros.dias) : null;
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
          const seleccionada = tramo.clave === elegido?.clave;
          const med = conMediana(tramo);
          return {
            id: `dias-${tramo.clave}`,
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
        <p className="selrow">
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
            <PasarFoco a={`dias-${elegido.clave}`} />
          </Link>
        </p>
      )}
    </section>
  );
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
        <table className="tbl recs procs">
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
                  >
                    {aTitulo(f.titulo) || "Título no publicado"}
                    <Pendiente zona={`proceso-${f.nog}`} />
                  </Link>
                  <span className="nog num">
                    {f.tipoNumero === "NPG" ? "NPG" : "NOG"}&nbsp;{f.nog}
                  </span>
                </td>
                <td className="u">
                  <UnidadYEntidad
                    unidad={f.unidad}
                    entidad={f.entidad}
                    falta="Unidad no publicada"
                  />
                </td>
                <td className="nw" data-l="Cierre">
                  {fechaCorta(f.cierre)}
                </td>
                <td className="r num dd" data-l="Días en evaluación">
                  {textoDias(f.diasEvaluacion)}
                </td>
                <td className="r num of" data-l="Ofertas">
                  {f.ofertas ?? "No publicadas"}
                </td>
                <td className="r num rng" data-l="Rango de ofertas">
                  {textoRango(f)}
                </td>
                <td className="r num adj" data-l="Adjudicado">
                  {formatoMonto(f.montoGtq) ?? "Monto no publicado"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TablaDesplazable>
      <TooltipTitulo />
      <div className="cap">
        <span>
          Mostrando {numero(tabla.filas.length)} de {numero(tabla.total)}
          {tramo === null
            ? ", ordenados por fecha de cierre, del más reciente al más antiguo."
            : ` procesos con ${textoTramo(tramo)} días, ordenados por fecha de cierre.`}
        </span>
      </div>
      <PaginacionAnalisis
        procesos={tabla.total}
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

export function TablaGrupos({
  filtros,
  tabla,
  enlace,
  por: tamano = 10,
  procesos,
}: {
  /** Los que traería el CSV sin el tope. */
  procesos?: number;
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
                    <UnidadYEntidad
                      unidad={x.nombre}
                      entidad={x.entidad}
                      falta={`GCUC ${x.clave}`}
                      href={filtrar(x.clave)}
                    />
                  </td>
                  <td className="r num" data-l="Procesos">
                    {numero(x.n)}
                  </td>
                  <td className="r num" data-l="Días, mediana">
                    {x.dias === null ? SIN : textoDias(Math.round(x.dias))}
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
                      <PasarFoco a="mas-filtro" />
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
                    <Link href={filtrar(x.clave)}>
                      {x.clave}
                      <PasarFoco a="mas-filtro" />
                    </Link>
                  </td>
                  <td className="t">
                    {aTitulo(x.nombre) || "Título no publicado"}
                  </td>
                  <td className="r num" data-l="Procesos">
                    {numero(x.n)}
                  </td>
                  <td className="r num" data-l="Días, mediana">
                    {x.dias === null ? SIN : textoDias(Math.round(x.dias))}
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
        procesos={procesos}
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
  const csv = consultaAnalisis(filtrosDelCsv(filtros), {
    pagina: null,
    pestana: null,
  });
  const csvDe = (grupo: string | null) =>
    `/analisis/csv?${csv === "" ? "" : `${csv}&`}por=grupo${grupo === null ? "" : `&grupo=${encodeURIComponent(grupo)}`}`;
  const limite = `Q${LIMITE.toLocaleString("en-US")}`;
  const cortado = tabla.compras > MAX_FILAS_CSV;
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
        <p className="cap">{SIN_CERCANAS}</p>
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
                      <UnidadYEntidad
                        unidad={g.unidad.nombre}
                        entidad={g.entidad.nombre}
                        falta={`GCUC ${g.unidad.gcuc}`}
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
                              <span className="mut">
                                {"· "}
                                {diaCorto(c.fecha)}
                              </span>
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
              {cortado &&
                `El CSV trae las primeras ${numero(MAX_FILAS_CSV)} compras de ${numero(tabla.compras)}. Agrega filtros para bajar el resto. `}
              <EnlaceCsv href={csvDe(null)}>
                Descargar{" "}
                {cortado ? `las primeras ${numero(MAX_FILAS_CSV)}` : "todos"} en
                CSV (una fila por compra)
              </EnlaceCsv>
            </span>
          </div>
          <PaginacionAnalisis
            compras={tabla.compras}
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
