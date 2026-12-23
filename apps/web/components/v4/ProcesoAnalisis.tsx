import type { GrupoCercano } from "@radar-guatecompras/core/compras-cercanas";
import type { CierreOfertas } from "@radar-guatecompras/core/consultas";
import {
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
  aNombre,
  aProveedorNombre,
  aTitulo,
  modalidadSinArticulo,
} from "@radar-guatecompras/core/titulo";
import Link from "next/link";
import type { CSSProperties } from "react";
import { Pendiente } from "./Pendiente";
import { fechaHoraCorta } from "@/lib/fechas";
import { CopiarNog } from "./CopiarNog";
import { quien } from "@/lib/compras";
import { Icono } from "./iconos";
import {
  AVISO_CERCANAS,
  textoFechasGrupo,
  textoMontoTipico,
} from "./textos-cercanas";

/** v4.2: 0 días es «mismo día». */
const dias = (n: number) =>
  n === 0 ? "mismo día" : n === 1 ? "1 día" : `${n} días`;
const redondo = (monto: string) => formatoMontoRedondeado(monto) ?? monto;
const exacto = (monto: string) => formatoMonto(monto) ?? monto;

/** «el último mes cargado», «los últimos 5 meses cargados». */
function periodo(meses: number): string {
  return meses <= 1
    ? "el último mes cargado"
    : `los últimos ${meses} meses cargados`;
}

/** Ficha de proceso en Análisis (A2-Proceso-v42.dc.html). */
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
      <Link className="back" href={volver}>
        <Icono nombre="back" />
        Volver al análisis
      </Link>

      <div className="hd">
        <div className="meta">
          <span className={ficha.estado === "Adjudicado" ? "st st-adj" : "st"}>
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
            {numeroDe(ficha.tipoNumero)}&nbsp;{ficha.nog}
          </b>
        </p>
        <div className="acts">
          {/* No hay forma conocida de enlazar un NPG en Guatecompras. */}
          {numeroDe(ficha.tipoNumero) === "NOG" && (
            <a
              className="btn btn-pri"
              href={urlGuatecompras(ficha.nog)}
              target="_blank"
              rel="noopener"
            >
              Ver ficha en Guatecompras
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
          <CopiarNog nog={ficha.nog} tipo={numeroDe(ficha.tipoNumero)} />
        </div>
      </div>

      <section aria-label="Indicadores del proceso">
        <div className="kpis">
          <div className="kpi">
            <span className="t-lbl">Días en evaluación</span>
            {ficha.diasEvaluacion === null ? (
              <span className="sin">
                {sinEvaluacion(
                  ficha.cierre,
                  adjudicado,
                  ficha.cierrePublicado,
                  ahora,
                )}
              </span>
            ) : (
              <span className="t-fig c-dias">
                {ficha.diasEvaluacion === 0
                  ? "Mismo día"
                  : ficha.diasEvaluacion}
              </span>
            )}
            <span className="t-sm mut">
              {comparar(parecidos?.medianaDiasEvaluacion)}
            </span>
          </div>
          <div className="kpi">
            <span className="t-lbl">Ofertas recibidas</span>
            {ficha.nOfertas === null || ficha.nOfertas === 0 ? (
              <span className="sin">No publicadas</span>
            ) : (
              <span className="t-fig c-ofertas">{ficha.nOfertas}</span>
            )}
            <span className="t-sm mut">
              {comparar(parecidos?.medianaOfertas)}
            </span>
          </div>
          <div className="kpi">
            <span className="t-lbl">Rango de ofertas</span>
            <Rango ofertas={enGtq} />
          </div>
          <div className="kpi">
            <span className="t-lbl">Monto adjudicado</span>
            {proceso.montoAdjudicadoGtq === null ? (
              <span className="sin">
                {adjudicado ? "Monto no publicado" : "Sin adjudicación"}
              </span>
            ) : (
              <>
                <span className="t-fig m-monto">
                  {redondo(proceso.montoAdjudicadoGtq)}
                </span>
                <span className="t-sm mut">
                  Publicado en Guatecompras; no confirma pago.
                </span>
              </>
            )}
            {adjudicado && (
              <span className="t-sm mut">
                {lotes
                  ? `Este proceso tiene ${new Set(proceso.adjudicaciones.map((a, i) => a.id ?? i)).size} adjudicaciones; la posición por precio no aplica.`
                  : ganadora?.posicion != null
                    ? `${ganadora.posicion}.ª de ${enGtq.length} ${enGtq.length === 1 ? "oferta" : "ofertas"} por precio`
                    : adjudicadaEnOtraMoneda(ofertas)
                      ? "La adjudicada está en otra moneda, fuera del rango en quetzales."
                      : "El adjudicatario no aparece entre las ofertas publicadas."}
              </span>
            )}
          </div>
        </div>
        <p className="cmp">
          {parecidos === null
            ? "Sin procesos parecidos: este no trae entidad, modalidad o rubro."
            : `Comparado con ${parecidos.n === 1 ? "1 proceso" : `${formatoEntero(parecidos.n)} procesos`} de ${aTitulo(parecidos.grupo.entidad) || "la misma entidad"}, ${modalidadSinArticulo(parecidos.grupo.modalidad).toLocaleLowerCase("es")}, rubro «${parecidos.grupo.rubro}», adjudicados en ${periodo(proceso.meses)}.`}{" "}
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

        <aside className="aside" aria-label="Contexto del proceso">
          <section className="sec" aria-labelledby="h-q">
            <h2 className="t-sec" id="h-q">
              Quién compra
            </h2>
            <dl className="kv">
              <dt>Entidad</dt>
              <dd>{aTitulo(comprador.nombre) || "No publicada"}</dd>
              <dt>Unidad</dt>
              <dd>{aNombre(comprador.unidadNombre) || "No publicada"}</dd>
              {/* El OCDS publica solo el código UNSPSC, sin nombre oficial: no
                  se traduce a mano (CLAUDE.md). */}
              <dt>Producto</dt>
              <dd>
                {ficha.items[0]?.unspsc
                  ? `UNSPSC ${ficha.items[0].unspsc}`
                  : "No publicado"}
              </dd>
            </dl>
          </section>
          {proceso.codigoIgss !== null && mismoProducto !== null && (
            <section className="sec" aria-labelledby="h-mp">
              <h2 className="t-sec" id="h-mp">
                Mismo producto en otras unidades
              </h2>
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
                            <span className="t-sm mut num nog">
                              NOG&nbsp;{m.nog}
                            </span>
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
    <section className="sec cc" aria-labelledby="h-cc">
      <h2 className="t-sec" id="h-cc">
        Compras cercanas
      </h2>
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
        <h3 className="t-sm strong">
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
        <span className="m-monto num">{exacto(grupo.sumaGtq)}</span>.{" "}
        {tipico.charAt(0).toLocaleUpperCase("es") + tipico.slice(1)}.
      </p>
      <ul className="cc-l">
        {otras.map((c) => (
          <li key={c.nog}>
            <Link
              className="hit num"
              href={`/analisis/proceso/${c.nog}`}
              prefetch={false}
            >
              {numeroDe(c.tipoNumero)}&nbsp;{c.nog}
              <Pendiente />
            </Link>
            <span className="num">{exacto(c.montoGtq)}</span>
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
    return <span className="sin">Sin ofertas en quetzales</span>;
  }
  if (ofertas.length === 1) {
    return (
      <>
        <span className="t-fig rng">{redondo(primera)}</span>
        <span className="t-sm mut">una sola oferta en quetzales</span>
      </>
    );
  }
  if (redondo(primera) === redondo(ultima)) {
    return (
      <>
        <span className="t-fig rng">{redondo(primera)}</span>
        <span className="t-sm mut">
          todas por {redondo(primera)} ({ofertas.length} ofertas en quetzales)
        </span>
      </>
    );
  }
  return (
    <>
      <span className="t-fig rng">
        {redondo(primera)} a {redondo(ultima)}
      </span>
      <span className="t-sm mut">de la más baja a la más alta</span>
    </>
  );
}

function comparar(mediana: number | null | undefined): string {
  return mediana === null || mediana === undefined
    ? "Sin datos suficientes"
    : `Mediana de procesos parecidos: ${Math.round(mediana)}`;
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

export function LineaDeTiempo({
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
  const tramos = [
    diasAbierta === null
      ? null
      : { clase: "a", texto: "Abierta a ofertas", n: diasAbierta },
    diasEvaluacion === null
      ? null
      : {
          clase: "b",
          texto: "En evaluación hasta adjudicar",
          n: diasEvaluacion,
        },
  ].filter((t) => t !== null);
  const adjudicado = proceso.adjudicaciones.length > 0;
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
                {t.texto}: <b>{dias(t.n)}</b>
              </span>
            ))}
          </p>
        </>
      )}
      <ol className="ev">
        <li>
          {ficha.fechaPublicacion === null ? (
            <span className="sf">Fecha no publicada</span>
          ) : (
            <time dateTime={ficha.fechaPublicacion}>
              {fechaHoraCorta(ficha.fechaPublicacion)}
            </time>
          )}
          <p>
            <b>Publicación.</b>
            {cierre.tipo === "no_aplica"
              ? ""
              : yaCerro(cierrePublicado, ahora)
                ? " Vigente en los datos cargados."
                : " Vigente, recibe ofertas."}
          </p>
        </li>
        <li>
          {fechaCierre !== null ? (
            <time dateTime={fechaCierre}>{fechaHoraCorta(fechaCierre)}</time>
          ) : (
            <span className="sf">Sin fecha</span>
          )}
          <p>
            <b>Cierre de ofertas.</b>{" "}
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
          <li className="acta">
            <span className="sf">En Guatecompras</span>
            <p>
              <b>Acta.</b> El acta y sus fechas están en Guatecompras; los datos
              abiertos no las traen.
            </p>
          </li>
        )}
        {adjudicado && (
          <li>
            {ficha.fechaAdjudicacion === null ? (
              <span className="sf">Fecha no publicada</span>
            ) : (
              <time dateTime={ficha.fechaAdjudicacion}>
                {fechaHoraCorta(ficha.fechaAdjudicacion)}
              </time>
            )}
            <p>
              <b>Adjudicación.</b>{" "}
              {proveedores === 1
                ? "Un proveedor"
                : `${proveedores} proveedores`}
              {proceso.montoAdjudicadoGtq === null
                ? ", monto no publicado."
                : `, ${redondo(proceso.montoAdjudicadoGtq)}.`}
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
