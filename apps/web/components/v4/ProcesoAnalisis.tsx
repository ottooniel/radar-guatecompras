import type { GrupoCercano } from "@radar-guatecompras/core/compras-cercanas";
import type { CierreOfertas } from "@radar-guatecompras/core/consultas";
import {
  formatoCantidad,
  formatoEntero,
  formatoMonto,
  formatoMontoRedondeado,
  urlGuatecompras,
} from "@radar-guatecompras/core/formato";
import { esCompraAbierta, yaCerro } from "@radar-guatecompras/core/modalidades";
import type {
  OfertaProceso,
  ProcesoAnalisis as Proceso,
} from "@radar-guatecompras/core/proceso-analisis";
import {
  aDepartamento,
  aNombre,
  aProveedorNombre,
  aTitulo,
  modalidadSinArticulo,
} from "@radar-guatecompras/core/titulo";
import Link from "next/link";
import { Fragment, type CSSProperties } from "react";
import { Migas } from "./Migas";
import { Pendiente } from "./Pendiente";
import { fechaCorta, fechaHoraCorta } from "@/lib/fechas";
import { CopiarNog } from "./CopiarNog";
import { quien } from "@/lib/compras";
import { Icono } from "./iconos";
import {
  AVISO_CERCANAS,
  diaCorto,
  textoFechasGrupo,
  textoMontoTipico,
} from "./textos-cercanas";

/** v4.2: 0 días es «mismo día». */
const dias = (n: number) =>
  n === 0 ? "mismo día" : n === 1 ? "1 día" : `${n} días`;
const redondo = (monto: string) => formatoMontoRedondeado(monto) ?? monto;
const exacto = (monto: string) => formatoMonto(monto) ?? monto;

/** En medio de una frase, sin bajar siglas: «procedimientos … LCE». */
const enMedio = (texto: string) =>
  texto.charAt(0).toLocaleLowerCase("es") + texto.slice(1);

/** «el último mes cargado», «los últimos 5 meses cargados». */
function periodo(meses: number): string {
  return meses <= 1
    ? "el último mes cargado"
    : `los últimos ${meses} meses cargados`;
}

/** Ficha de proceso en Análisis (docs/rediseno-v7, #proceso-32016263). */
export function ProcesoAnalisis({
  proceso,
  volver,
  ahora,
  cercanas = [],
}: {
  proceso: Proceso;
  volver: string;
  /**
   * Sus grupos de compras cercanas, uno por proveedor (gruposParaFicha: el de
   * mismo día si lo hay).
   */
  cercanas?: GrupoCercano[];
  /** Para «Ver como oportunidad»: la misma regla de la bandeja. */
  ahora: Date;
}) {
  const { ficha, ofertas, parecidos, lotes, mismoProducto } = proceso;
  const abierta = esCompraAbierta(ficha, ahora);
  const masProductos =
    mismoProducto === null
      ? 0
      : mismoProducto.total - mismoProducto.lista.length;
  const { comprador } = ficha;
  const numero = numeroDe(ficha.tipoNumero);
  const departamento = aDepartamento(comprador.departamento);
  const producto = ficha.items[0];
  const titulo = aTitulo(ficha.titulo) || "Título no publicado";
  const adjudicado = proceso.adjudicaciones.length > 0;
  const enGtq = ofertas.filter(
    (o): o is OfertaProceso & { montoGtq: string } => o.montoGtq !== null,
  );
  const ganadora = lotes
    ? undefined
    : enGtq.find((o) => o.resultado === "Adjudicada");
  const proveedores = new Set(
    proceso.adjudicaciones.map((a, i) => a.proveedorId ?? i),
  ).size;
  return (
    <div className="proc">
      <div className="ruta">
        <Migas vista="proceso" actual={`${numero} ${ficha.nog}`} />
        {/* Sin filtros, «Análisis» de la ruta ya es el regreso. */}
        {volver !== "/analisis" && (
          <Link className="back" href={volver}>
            <Icono nombre="back" />
            Volver a tu búsqueda
          </Link>
        )}
      </div>

      <div className="hd">
        <div className="meta">
          <span
            className={`st etiqueta-estado${abierta ? " st-open" : ficha.estado === "Adjudicado" ? " st-adj" : ""}`}
          >
            {ficha.estado ?? "Estado no publicado"}
          </span>
          <span>{modalidadSinArticulo(ficha.modalidad)}</span>
          {proceso.solicitud !== null && (
            <span>
              {proceso.solicitud.palabra} {proceso.solicitud.numero}
            </span>
          )}
          {proceso.codigoIgss !== null && (
            <span>Código IGSS {proceso.codigoIgss}</span>
          )}
        </div>
        <h1 className="t-page">{titulo}</h1>
        <p className="who mut">
          {quien({
            entidad: comprador.nombre,
            unidad: comprador.unidadNombre,
            departamento: comprador.departamento,
          })}{" "}
          ·{" "}
          <b className="num">
            {numero}&nbsp;{ficha.nog}
          </b>
        </p>
        <div className="acts">
          {/* No hay forma conocida de enlazar un NPG en Guatecompras. */}
          {numero === "NOG" && (
            <a
              className="btn btn-pri"
              href={urlGuatecompras(ficha.nog)}
              target="_blank"
              rel="noopener"
            >
              Ver en Guatecompras
              <Icono nombre="external" />
            </a>
          )}
          <a
            className="btn btn-sec"
            href={`https://ocds.guatecompras.gt/record/${encodeURIComponent(ficha.ocid)}`}
            target="_blank"
            rel="noopener"
          >
            Ver en OCDS
            <Icono nombre="external" />
          </a>
          {abierta && (
            <Link
              className="btn btn-sec"
              href={`/oportunidades/${ficha.nog}`}
              prefetch={false}
            >
              Ver como oportunidad
              <Pendiente />
            </Link>
          )}
          <CopiarNog nog={ficha.nog} tipo={numero} />
        </div>
      </div>

      <section aria-label="Indicadores del proceso">
        <dl className="kpis">
          <div className="kpi">
            <dt>Días en evaluación</dt>
            {ficha.diasEvaluacion === null ? (
              <dd className="sin">
                {sinEvaluacion(
                  ficha.cierre,
                  adjudicado,
                  ficha.cierrePublicado,
                  ahora,
                )}
              </dd>
            ) : (
              <Cifra
                partes={[
                  ficha.diasEvaluacion === 0
                    ? "Mismo día"
                    : formatoEntero(ficha.diasEvaluacion),
                ]}
              />
            )}
            <dd className="nota">
              {comparar(parecidos?.medianaDiasEvaluacion, (n) =>
                n === 0 ? "mismo día" : formatoEntero(n),
              )}
            </dd>
          </div>
          <div className="kpi">
            <dt>Ofertas recibidas</dt>
            {ficha.nOfertas === null || ficha.nOfertas === 0 ? (
              <dd className="sin">No publicadas</dd>
            ) : (
              <Cifra partes={[formatoEntero(ficha.nOfertas)]} />
            )}
            <dd className="nota">
              {comparar(parecidos?.medianaOfertas, formatoEntero)}
            </dd>
          </div>
          <div className="kpi">
            <dt>Rango de ofertas</dt>
            <Rango ofertas={enGtq} />
          </div>
          <div className="kpi">
            <dt>Monto adjudicado</dt>
            {proceso.montoAdjudicadoGtq === null ? (
              <dd className="sin">
                {adjudicado ? "Monto no publicado" : "Sin adjudicación"}
              </dd>
            ) : (
              <Cifra partes={[redondo(proceso.montoAdjudicadoGtq)]} />
            )}
            {adjudicado && (
              <dd className="nota">
                {lotes
                  ? `Este proceso tiene ${new Set(proceso.adjudicaciones.map((a, i) => a.id ?? i)).size} adjudicaciones; la posición por precio no aplica.`
                  : ganadora?.posicion != null
                    ? `${ganadora.posicion}.ª de ${enGtq.length} ${enGtq.length === 1 ? "oferta" : "ofertas"} por precio.`
                    : adjudicadaEnOtraMoneda(ofertas)
                      ? "La adjudicada está en otra moneda, fuera del rango en quetzales."
                      : "El adjudicatario no aparece entre las ofertas publicadas."}
                {proceso.montoAdjudicadoGtq !== null &&
                  " Publicado en Guatecompras; no confirma pago."}
              </dd>
            )}
          </div>
        </dl>
        <p className="cmp">
          {parecidos === null
            ? "Sin procesos parecidos: este no trae entidad, modalidad o rubro."
            : `${
                parecidos.n === 0
                  ? "Sin otros procesos"
                  : `Comparado con ${parecidos.n === 1 ? "1 proceso" : `${formatoEntero(parecidos.n)} procesos`}`
              } de ${aNombre(parecidos.grupo.entidad) || "la misma entidad"}, ${enMedio(modalidadSinArticulo(parecidos.grupo.modalidad))}, rubro «${parecidos.grupo.rubro}», ${parecidos.n === 1 ? "adjudicado" : "adjudicados"} en ${periodo(proceso.meses)}.`}{" "}
          <Link className="hit" href="/analisis#calc" prefetch={false}>
            Cómo se calcula
            <Pendiente />
          </Link>
        </p>
      </section>

      {cercanas.length > 0 && (
        <ComprasCercanas grupos={cercanas} nog={ficha.nog} />
      )}

      <div className="grid">
        <div className="col">
          <LineaDeTiempo
            proceso={proceso}
            proveedores={proveedores}
            ahora={ahora}
          />

          <section className="sec" aria-labelledby="h-of">
            <h2 className="t-sec" id="h-of">
              Ofertas
            </h2>
            {ofertas.length === 0 ? (
              <p className="mut">
                Guatecompras no publicó ofertas para este proceso.
              </p>
            ) : (
              <>
                {enGtq.length > 0 && (
                  <Puntos
                    ofertas={enGtq}
                    ganadora={ganadora}
                    resumen={resumenOfertas(enGtq, ganadora, proceso)}
                  />
                )}
                <table className="tbl bids">
                  <caption className="sr">Ofertas de este proceso</caption>
                  <thead>
                    <tr>
                      <th scope="col">Por precio</th>
                      <th scope="col">Oferente</th>
                      <th scope="col" className="r">
                        Monto ofertado
                      </th>
                      <th scope="col">Resultado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ofertas.map((o, i) => (
                      <tr
                        key={i}
                        className={
                          o.resultado === "Adjudicada" ? "w" : undefined
                        }
                      >
                        <td>
                          {o.posicion !== null
                            ? `${o.posicion}.ª`
                            : o.moneda !== "GTQ"
                              ? "Otra moneda"
                              : "Sin monto"}
                        </td>
                        <td>
                          {o.oferentes.length === 0
                            ? "Oferente no publicado"
                            : o.oferentes
                                .map((x) => aProveedorNombre(x) || x)
                                .join(" y ")}
                        </td>
                        <td className="num">
                          {o.montoGtq !== null
                            ? redondo(o.montoGtq)
                            : o.moneda !== "GTQ"
                              ? `En ${o.moneda}: monto en Guatecompras`
                              : "Monto no publicado"}
                        </td>
                        <td
                          className={
                            o.resultado === "Adjudicada" ? undefined : "mut"
                          }
                        >
                          {o.resultado === "Adjudicada" ? (
                            <span className="st st-adj">Adjudicada</span>
                          ) : (
                            o.resultado
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="note mut">
                  Una oferta más baja puede quedar fuera por requisitos. El
                  criterio está en el acta de Guatecompras.
                </p>
              </>
            )}
          </section>
        </div>

        <aside className="aside" aria-labelledby="h-ctx">
          <h2 id="h-ctx">Contexto del proceso</h2>
          <section aria-labelledby="h-q">
            <h3 id="h-q">Quién compra</h3>
            <dl className="ctx">
              <div>
                <dt>Entidad</dt>
                <dd>{aNombre(comprador.nombre) || "No publicada"}</dd>
              </div>
              <div>
                <dt>Unidad</dt>
                <dd>
                  {aNombre(comprador.unidadNombre) || "No publicada"}
                  <small>
                    {departamento === "No publicado"
                      ? "Departamento no publicado"
                      : departamento}
                  </small>
                </dd>
              </div>
              {/* El OCDS publica solo el código UNSPSC, sin nombre oficial: no
                  se traduce a mano (CLAUDE.md). El nombre es la descripción
                  que publicó la entidad. */}
              <div>
                <dt>{ficha.items.length > 1 ? "Productos" : "Producto"}</dt>
                <dd>
                  {producto === undefined
                    ? "No publicado"
                    : aTitulo(producto.descripcion) ||
                      "Descripción no publicada"}
                  {producto !== undefined && (
                    <small>
                      {producto.unspsc
                        ? `UNSPSC ${producto.unspsc}`
                        : "Código UNSPSC no publicado"}
                      {producto.cantidad !== null &&
                        ` · Cantidad: ${formatoCantidad(producto.cantidad)}${producto.unidad === null ? "" : ` (${producto.unidad})`}`}
                    </small>
                  )}
                  {ficha.items.length > 1 && (
                    <small>
                      y {formatoEntero(ficha.items.length - 1)} más en
                      Guatecompras
                    </small>
                  )}
                </dd>
              </div>
              {ficha.categoriaAprox !== null && (
                <div>
                  <dt>Rubro aproximado</dt>
                  <dd>
                    {ficha.categoriaAprox}
                    <small>
                      Deducido de los códigos UNSPSC; no es la categoría
                      oficial.
                    </small>
                  </dd>
                </div>
              )}
            </dl>
          </section>
          {proceso.codigoIgss !== null && mismoProducto !== null && (
            <section aria-labelledby="h-mp">
              <h3 id="h-mp">Mismo producto en otras unidades</h3>
              {mismoProducto.total === 0 ? (
                <p className="t-sm mut">
                  Ninguna otra unidad tiene un proceso con el código IGSS{" "}
                  {proceso.codigoIgss} adjudicado en {periodo(proceso.meses)}.
                </p>
              ) : (
                <>
                  <p className="t-sm mut">
                    Código IGSS {proceso.codigoIgss}, adjudicado en{" "}
                    {periodo(proceso.meses)}.
                  </p>
                  <table className="tbl mini">
                    <caption className="sr">
                      Mismo producto en otras unidades
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Unidad</th>
                        <th scope="col">Ofertas</th>
                        <th scope="col">Adjudicado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {mismoProducto.lista.map((m) => (
                        <tr key={m.nog}>
                          <td>
                            <Link
                              href={`/analisis/proceso/${m.nog}`}
                              prefetch={false}
                            >
                              {aNombre(m.unidad) || `NOG ${m.nog}`}
                              <Pendiente />
                            </Link>
                            <small className="num">NOG&nbsp;{m.nog}</small>
                          </td>
                          <td className="num">
                            {m.ofertas ?? "No publicadas"}
                          </td>
                          <td className="num">{exacto(m.montoGtq)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="t-sm mut">
                    Las cantidades pueden variar entre unidades.
                  </p>
                </>
              )}
              <p>
                {masProductos > 0 && (
                  <span className="mut">y {masProductos} más · </span>
                )}
                <Link
                  className="hit"
                  href={`/analisis?codigo_igss=${proceso.codigoIgss}`}
                >
                  Analizar el código {proceso.codigoIgss}
                </Link>
              </p>
            </section>
          )}
        </aside>
      </div>

      <p className="endnote">
        Los indicadores describen datos publicados y no son una acusación. Radar
        no muestra nombres de funcionarios.
      </p>
    </div>
  );
}

/** Las otras compras de su grupo de compras cercanas que se listan. */
const OTRAS_CERCANAS = 10;

function ComprasCercanas({
  grupos,
  nog,
}: {
  grupos: GrupoCercano[];
  nog: string;
}) {
  return (
    <section className="cc" aria-labelledby="h-cc">
      <h2 id="h-cc">Compras cercanas</h2>
      <p className="note mut">{AVISO_CERCANAS}</p>
      {grupos.map((g) => (
        <GrupoDeFicha
          key={`${g.ventana}-${g.id}`}
          grupo={g}
          nog={nog}
          conProveedor={grupos.length > 1}
        />
      ))}
    </section>
  );
}

function GrupoDeFicha({
  grupo,
  nog,
  conProveedor,
}: {
  grupo: GrupoCercano;
  nog: string;
  /** Con dos proveedores en el NOG, cada grupo lleva el suyo. */
  conProveedor: boolean;
}) {
  const otras = grupo.compras
    .filter((c) => c.nog !== nog)
    .slice(0, OTRAS_CERCANAS);
  const mas = grupo.n - 1 - otras.length;
  const fechas = textoFechasGrupo(grupo).replace(/^[\d,]+ compras /, "");
  const tipico = textoMontoTipico(grupo);
  const explorar = new URLSearchParams({
    unidad: grupo.unidad.gcuc,
    proveedor: grupo.proveedor.id,
    desde: grupo.desde.slice(0, 7),
    hasta: grupo.hasta.slice(0, 7),
    pestana: "cercanas",
    ...(grupo.ventana === 0 ? {} : { ventana: String(grupo.ventana) }),
  });
  return (
    <div className="cc-g">
      {conProveedor && (
        <h3>
          {aProveedorNombre(grupo.proveedor.nombre) || "Nombre no publicado"}{" "}
          (NIT {grupo.proveedor.nit})
        </h3>
      )}
      <p>
        Este proceso es una de {grupo.n} compras directas
        {grupo.codigoIgss === null
          ? " sin código de producto"
          : " del mismo producto"}
        , de esta unidad al mismo proveedor, {fechas}, que suman{" "}
        <b className="num">{exacto(grupo.sumaGtq)}</b>.{" "}
        {tipico.charAt(0).toLocaleUpperCase("es") + tipico.slice(1)}.
      </p>
      <ul className="cc-l">
        {otras.map((c) => (
          <li key={c.nog}>
            <span>
              <Link
                className="hit num"
                href={`/analisis/proceso/${c.nog}`}
                prefetch={false}
              >
                {numeroDe(c.tipoNumero)}&nbsp;{c.nog}
                <Pendiente />
              </Link>
              <span className="fecha"> · {diaCorto(c.fecha)}</span>
            </span>
            <b className="num">{exacto(c.montoGtq)}</b>
          </li>
        ))}
      </ul>
      {mas > 0 && <p className="t-sm mut">y {mas} más</p>}
      <p>
        <Link className="lnk" href={`/analisis?${explorar.toString()}`}>
          Ver el grupo en Explorar
        </Link>
      </p>
    </div>
  );
}

/** «NOG» o «NPG», según el número del proceso. */
function numeroDe(tipo: string | null): "NOG" | "NPG" {
  return tipo === "NPG" ? "NPG" : "NOG";
}

function adjudicadaEnOtraMoneda(ofertas: OfertaProceso[]): boolean {
  return ofertas.some(
    (o) =>
      o.resultado === "Adjudicada" && o.montoGtq === null && o.moneda !== "GTQ",
  );
}

/**
 * Rango de ofertas en quetzales. «Una sola» se decide por cuántas ofertas hay
 * en quetzales, no porque la mínima y la máxima coincidan.
 */
function Rango({
  ofertas,
}: {
  ofertas: (OfertaProceso & { montoGtq: string })[];
}) {
  const primera = ofertas[0]?.montoGtq;
  const ultima = ofertas.at(-1)?.montoGtq;
  if (primera === undefined || ultima === undefined) {
    return <dd className="sin">Sin ofertas en quetzales</dd>;
  }
  const [min, max] = [redondo(primera), redondo(ultima)];
  if (min === max) {
    return (
      <>
        <Cifra partes={[min]} />
        <dd className="nota">
          {ofertas.length === 1
            ? "Una sola oferta en quetzales"
            : `Todas por ${min} (${ofertas.length} ofertas en quetzales)`}
        </dd>
      </>
    );
  }
  return (
    <>
      <Cifra partes={[`${min} a`, max]} />
      <dd className="nota">De la más baja a la más alta</dd>
    </>
  );
}

/**
 * Cifra que nunca sale de su columna: `--n` son sus caracteres y el CSS baja
 * la letra hasta que quepa en una línea. En el mínimo, el salto solo puede ir
 * entre las partes (los dos montos del rango), nunca dentro de un monto.
 */
function Cifra({ partes }: { partes: string[] }) {
  return (
    <dd
      className="t-fig"
      style={{ "--n": partes.join(" ").length } as CSSProperties}
    >
      {partes.map((parte, i) => (
        <Fragment key={i}>
          {i > 0 && " "}
          <span className="junto">{parte}</span>
        </Fragment>
      ))}
    </dd>
  );
}

function comparar(
  mediana: number | null | undefined,
  texto: (n: number) => string,
): string {
  return mediana === null || mediana === undefined
    ? "Sin datos suficientes para comparar"
    : `Mediana de procesos parecidos: ${texto(Math.round(mediana))}`;
}

function sinEvaluacion(
  cierre: CierreOfertas,
  adjudicado: boolean,
  cierrePublicado: string | null,
  ahora: Date,
): string {
  switch (cierre.tipo) {
    case "vigente":
      return yaCerro(cierrePublicado, ahora)
        ? "Sin adjudicación en los datos cargados"
        : "Sigue vigente";
    case "no_aplica":
      return "Esta modalidad no tiene plazo de ofertas";
    case "sin_dato":
      return "No se pudo deducir el cierre";
    case "deducido":
      return adjudicado ? "No se pudo calcular" : "Sin adjudicación";
    default: {
      const agotado: never = cierre;
      throw new Error(`Cierre no contemplado: ${String(agotado)}`);
    }
  }
}

/** «21 al 23 sep», «23 sep al 5 oct», con año solo si cambia. */
function rangoDias(desde: string | null, hasta: string | null): string | null {
  if (desde === null || hasta === null) {
    return null;
  }
  const [d1, m1, a1] = fechaCorta(desde).split(" ");
  const [d2, m2, a2] = fechaCorta(hasta).split(" ");
  if (a1 !== a2) {
    return `${d1} ${m1} ${a1} al ${d2} ${m2} ${a2}`;
  }
  if (m1 !== m2) {
    return `${d1} ${m1} al ${d2} ${m2}`;
  }
  return d1 === d2 ? `${d1} ${m1}` : `${d1} al ${d2} ${m2}`;
}

function LineaDeTiempo({
  proceso,
  proveedores,
  ahora,
}: {
  proceso: Proceso;
  proveedores: number;
  ahora: Date;
}) {
  const { ficha } = proceso;
  const { cierre, cierrePublicado, diasAbierta, diasEvaluacion } = ficha;
  const fechaCierre =
    cierre.tipo === "deducido" ? cierre.fecha : cierrePublicado;
  const cierreDeducido = cierre.tipo === "deducido" ? cierre.fecha : null;
  const adjudicado = proceso.adjudicaciones.length > 0;
  const tramos = [
    diasAbierta === null
      ? null
      : {
          clase: "abierta",
          texto: "Abierta a ofertas",
          n: diasAbierta,
          fechas: rangoDias(ficha.fechaPublicacion, cierreDeducido),
        },
    diasEvaluacion === null
      ? null
      : {
          clase: "evalua",
          // Los prescindidos y no adjudicados también traen estos días.
          texto: adjudicado ? "En evaluación hasta adjudicar" : "En evaluación",
          n: diasEvaluacion,
          fechas: rangoDias(cierreDeducido, ficha.fechaAdjudicacion),
        },
  ].filter((t) => t !== null);
  const cerro = cierre.tipo === "deducido" || yaCerro(cierrePublicado, ahora);
  return (
    <section className="sec" aria-labelledby="h-tl">
      <h2 className="t-sec" id="h-tl">
        Línea de tiempo
      </h2>
      {tramos.length > 0 && (
        <>
          <div
            className="tl"
            role="img"
            aria-label={tramos
              .map((t) => `${t.texto}: ${dias(t.n)}`)
              .join(", ")}
          >
            {tramos.map((t) => (
              <i
                key={t.clase}
                className={t.clase}
                style={{ flex: Math.max(t.n, 0.5) }}
              />
            ))}
          </div>
          <p className="tl-k">
            {tramos.map((t) => (
              <span key={t.clase} className={t.clase}>
                <b>
                  {t.texto}: {dias(t.n)}
                </b>
                {t.fechas !== null && ` · ${t.fechas}`}
              </span>
            ))}
          </p>
        </>
      )}
      <ol className="ev">
        <li className="hecho">
          {ficha.fechaPublicacion === null ? (
            <span className="cuando">Fecha no publicada</span>
          ) : (
            <time className="cuando" dateTime={ficha.fechaPublicacion}>
              {fechaHoraCorta(ficha.fechaPublicacion)}
            </time>
          )}
          <h3>Publicación</h3>
          <p>
            {cierre.tipo !== "vigente"
              ? "Se publicó en Guatecompras."
              : yaCerro(cierrePublicado, ahora)
                ? "Vigente en los datos cargados."
                : "Vigente, recibe ofertas."}
          </p>
        </li>
        <li className={cerro ? "hecho" : undefined}>
          {fechaCierre !== null ? (
            <time className="cuando" dateTime={fechaCierre}>
              {fechaHoraCorta(fechaCierre)}
            </time>
          ) : (
            <span className="cuando">Sin fecha</span>
          )}
          <h3>Cierre de ofertas</h3>
          <p>
            {cierre.tipo === "deducido"
              ? "Pasa a evaluación de forma automática. Fecha tomada del cambio de estado."
              : cierre.tipo === "vigente"
                ? cierrePublicado === null
                  ? "Consúltala en Guatecompras: los datos abiertos no la traen para este concurso."
                  : "Fecha publicada en los datos abiertos. Puede cambiar: confírmala en Guatecompras."
                : cierre.tipo === "no_aplica"
                  ? "Esta modalidad no tiene plazo de ofertas."
                  : "No se pudo deducir de los datos abiertos."}
          </p>
        </li>
        {cierre.tipo !== "vigente" && (
          <li>
            <span className="cuando">Sin fecha en los datos abiertos</span>
            <h3>Acta</h3>
            <p>El acta y sus fechas están en Guatecompras.</p>
          </li>
        )}
        {adjudicado && (
          <li className="fin">
            {ficha.fechaAdjudicacion === null ? (
              <span className="cuando">Fecha no publicada</span>
            ) : (
              <time className="cuando" dateTime={ficha.fechaAdjudicacion}>
                {fechaHoraCorta(ficha.fechaAdjudicacion)}
              </time>
            )}
            <h3>Adjudicación</h3>
            <p>
              A{" "}
              {proveedores === 1
                ? aProveedorNombre(proceso.adjudicaciones[0]?.proveedor) ||
                  "un proveedor sin nombre publicado"
                : `${proveedores} proveedores`}
              {proceso.montoAdjudicadoGtq === null
                ? ", monto no publicado."
                : `, por ${redondo(proceso.montoAdjudicadoGtq)}.`}
            </p>
          </li>
        )}
      </ol>
    </section>
  );
}

/** «Q85,000» con dos cifras: tope de la escala de la gráfica. */
function tope(maximo: number): number {
  if (maximo <= 0) {
    return 1;
  }
  const paso = 10 ** Math.floor(Math.log10(maximo));
  return (Math.ceil((maximo / paso) * 2) / 2) * paso;
}

function resumenOfertas(
  enGtq: (OfertaProceso & { montoGtq: string })[],
  ganadora: OfertaProceso | undefined,
  proceso: Proceso,
): string {
  const primera = enGtq[0]?.montoGtq ?? "0";
  const ultima = enGtq.at(-1)?.montoGtq ?? "0";
  const cuantas =
    enGtq.length === 1
      ? `1 oferta en quetzales, de ${redondo(primera)}.`
      : redondo(primera) === redondo(ultima)
        ? `${enGtq.length} ofertas en quetzales, todas por ${redondo(primera)}.`
        : `${enGtq.length} ofertas en quetzales entre ${redondo(primera)} y ${redondo(ultima)}.`;
  if (proceso.lotes) {
    return `${cuantas} Este proceso tiene varias adjudicaciones; la posición por precio no aplica.`;
  }
  if (ganadora?.montoGtq != null && ganadora.posicion !== null) {
    return `${cuantas} La adjudicada, ${redondo(ganadora.montoGtq)}, es la ${ganadora.posicion}.ª por precio.`;
  }
  if (proceso.adjudicaciones.length === 0) {
    return `${cuantas} Sin adjudicación.`;
  }
  return adjudicadaEnOtraMoneda(proceso.ofertas)
    ? `${cuantas} La adjudicada está en otra moneda, fuera del rango en quetzales.`
    : `${cuantas} El adjudicatario no aparece entre estas ofertas.`;
}

/** Gráfica de puntos por monto (`.puntos`: `.strip` ya es otra cosa en v4). */
function Puntos({
  ofertas,
  ganadora,
  resumen,
}: {
  ofertas: (OfertaProceso & { montoGtq: string })[];
  ganadora: OfertaProceso | undefined;
  resumen: string;
}) {
  const escala = tope(Number(ofertas.at(-1)?.montoGtq ?? 0));
  const en = (monto: string) => (Number(monto) / escala) * 100;
  const gana = ganadora?.montoGtq == null ? null : en(ganadora.montoGtq);
  return (
    <div className="puntos" role="img" aria-label={resumen}>
      <span className="ax" />
      {gana !== null && ganadora?.montoGtq != null && (
        <>
          {/* La etiqueta no se sale por los lados; la marca sí va en el punto. */}
          <span
            className="lbl"
            style={
              {
                "--l": `${Math.min(Math.max(gana, 16), 84)}%`,
                "--x": `${gana}%`,
              } as CSSProperties
            }
          >
            Adjudicada, {redondo(ganadora.montoGtq)}
          </span>
          <span className="mk" style={{ left: `${gana}%` }} />
        </>
      )}
      {ofertas.map((o, i) => (
        <i
          key={i}
          className={o === ganadora ? "pt win" : "pt"}
          style={{ left: `${en(o.montoGtq)}%` }}
        />
      ))}
      <span className="tk" style={{ left: 0 }}>
        Q0
      </span>
      <span className="tk mid">{redondo(String(escala / 2))}</span>
      <span className="tk" style={{ right: 0 }}>
        {redondo(String(escala))}
      </span>
    </div>
  );
}
