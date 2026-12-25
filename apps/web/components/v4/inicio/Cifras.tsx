import {
  formatoEntero,
  formatoMontoRedondeado,
} from "@radar-guatecompras/core/formato";
import type { CSSProperties } from "react";
import { textoMeses } from "@/lib/fechas";
import { diasTexto, montoCorto } from "@/lib/graficas";
import type { CifrasDelDia } from "@/lib/inicio";
import { textoOfertas } from "./Ejemplo";

const SIN = "Sin datos suficientes";

/** La banda de cifras: las de /analisis sin filtros. Si fallan, no aparece. */
export async function BandaCifras({
  cifras: lectura,
  abiertas,
}: {
  cifras: Promise<CifrasDelDia | null>;
  abiertas: number;
}) {
  const cifras = await lectura;
  if (cifras === null) {
    return null;
  }
  const { resumen, histograma, meses } = cifras;
  const { dias, ofertas, monto } = resumen;
  const periodo = textoMeses(meses)?.detalle.replace("de datos, ", "");
  return (
    <section className="banda in-cifras" aria-labelledby="h-cifras">
      <h2 id="h-cifras">
        Las compras del Estado, en cifras que puedes comparar.
      </h2>
      <p className="in-baj">
        Radar carga los datos abiertos de Guatecompras cada mañana.
        {periodo !== undefined && ` Estas cifras cubren ${periodo}.`}
      </p>
      <dl className="in-stats">
        {(
          [
            [abiertas, "concursos abiertos, según los datos publicados"],
            [resumen.n, "procesos adjudicados, con días en evaluación"],
            [resumen.grupos.unidad, "unidades compradoras con adjudicaciones"],
            [
              resumen.grupos.proveedor,
              "proveedores con al menos una adjudicación",
            ],
          ] as const
        ).map(([n, texto]) => (
          <div key={texto}>
            <dt>{texto}</dt>
            <dd className="num">{formatoEntero(n)}</dd>
          </div>
        ))}
      </dl>
      <div className="in-dist">
        <div>
          <h3>Del cierre a la adjudicación</h3>
          <p className="in-baj">
            {formatoEntero(resumen.n)} procesos, por semana de espera.
            {dias.p25 !== null &&
              dias.p75 !== null &&
              ` ${textoMitad(Math.round(dias.p25), Math.round(dias.p75))}`}
          </p>
          <dl className="in-meds">
            <div>
              <dt>Días en evaluación, mediana</dt>
              <dd>
                {dias.mediana === null
                  ? SIN
                  : diasTexto(Math.round(dias.mediana))}
              </dd>
            </div>
            <div>
              <dt>Ofertas por proceso, mediana</dt>
              <dd>
                {ofertas.mediana === null
                  ? SIN
                  : textoOfertas(Math.round(ofertas.mediana))}
              </dd>
            </div>
            <div>
              <dt>Monto adjudicado, mediana</dt>
              <dd>
                {monto.mediana === null
                  ? SIN
                  : formatoMontoRedondeado(monto.mediana.toFixed(2))}
              </dd>
            </div>
          </dl>
        </div>
        <Semanas histograma={histograma} mediana={dias.mediana} />
      </div>
      <p className="in-fuente">
        <span>
          Fuente:{" "}
          <a href="https://ocds.guatecompras.gt/descarga-datos">
            datos abiertos de Guatecompras
          </a>
        </span>
        <span>
          Estándar OCDS, licencia{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/deed.es">
            CC BY 4.0
          </a>
        </span>
      </p>
    </section>
  );
}

function textoMitad(p25: number, p75: number): string {
  return p25 === p75
    ? `Por lo general, ${p25 === 1 ? "1 día" : `${p25} días`}.`
    : `La mitad se decidió entre ${p25} y ${p75} días.`;
}

function Semanas({
  histograma,
  mediana,
}: {
  histograma: CifrasDelDia["histograma"];
  mediana: number | null;
}) {
  const maximo = Math.max(1, ...histograma.map((b) => b.n));
  // La misma semana que marca Explorar: con la mediana ya redondeada.
  const redonda = mediana === null ? null : Math.round(mediana);
  const semanas = histograma.map(({ tramo: { clave, desde, hasta }, n }) => ({
    clave,
    n,
    corta: hasta === null ? `${desde}+` : `${desde}–${hasta}`,
    larga: hasta === null ? `${desde} o más` : `${desde} a ${hasta}`,
    med:
      redonda !== null &&
      redonda >= desde &&
      (hasta === null || redonda <= hasta),
  }));
  const texto = semanas
    .map(
      (s) =>
        `${s.larga}, ${formatoEntero(s.n)}${s.med ? " (incluye la mediana)" : ""}`,
    )
    .join("; ");
  return (
    <figure>
      <div
        className="in-hist"
        role="img"
        aria-label={`Procesos por días de espera: ${texto}.`}
      >
        {semanas.map((s) => (
          <div key={s.clave} className={s.med ? "med" : undefined}>
            <div>
              <b aria-hidden="true">
                {s.med && <em>mediana</em>}
                {/* En celular va el corto, como en los ejes y sin la Q. */}
                <span className="largo">{formatoEntero(s.n)}</span>
                <span className="corto">{montoCorto(s.n).slice(1)}</span>
              </b>
              {s.n > 0 && (
                <i style={{ "--v": s.n / maximo } as CSSProperties} />
              )}
            </div>
            <small>{s.corta}</small>
          </div>
        ))}
      </div>
      <figcaption>
        Días entre el cierre de ofertas y la adjudicación.
        {redonda !== null &&
          " La barra con el rótulo «mediana» es la semana que la incluye."}
      </figcaption>
    </figure>
  );
}
