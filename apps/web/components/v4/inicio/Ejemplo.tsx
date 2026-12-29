import Link from "next/link";
import { textoCierre } from "@radar-guatecompras/core/cierre";
import { MINIMO_PARA_MEDIANA } from "@radar-guatecompras/core/estimacion";
import {
  formatoMontoRedondeado,
  urlGuatecompras,
} from "@radar-guatecompras/core/formato";
import type {
  Cifra,
  ResumenParecidas,
} from "@radar-guatecompras/core/oportunidades";
import { aTitulo } from "@radar-guatecompras/core/titulo";
import { modalidadDe, quienEnDos } from "@/lib/compras";
import { fechaCorta } from "@/lib/fechas";
import { diasTexto, LIMITE, RECIENTES } from "@/lib/graficas";
import type { CifrasDelDia } from "@/lib/inicio";
import {
  barras,
  enPeriodo,
  entero,
  puntos,
  quetzales,
  type ConGrafica,
  type Medida,
} from "@/lib/parecidas";
import { GraficaPlot } from "../GraficaPlot";
import { claveMedida } from "../Parecidas";
import { PestanasPanel } from "../PestanasPanel";

/** Lugar de una tarjeta mientras llegan las cifras del día. */
export function Espera({ clase }: { clase: string }) {
  return <div className={`in-espera ${clase}`} aria-hidden="true" />;
}

/** «21 compras de esta unidad y del mismo rubro», como en el detalle. */
export function textoBase({ base, n }: ResumenParecidas): string {
  const compras = `${entero(n)} compras`;
  return base === "producto"
    ? `${compras} con esta misma descripción en todo el país`
    : `${compras} de esta unidad y del mismo rubro`;
}

/** Como en el detalle, sin contar las que no publican su unidad. */
const variasMedidas = ({ medidas }: ResumenParecidas) =>
  new Set(medidas.map(({ medida }) => claveMedida(medida)).filter(Boolean))
    .size > 1;

const numeros = (cifra: Cifra<string>): Cifra<number> => {
  const n = (v: string | null) => (v === null ? null : Number(v));
  return {
    n: cifra.n,
    mediana: n(cifra.mediana),
    p25: n(cifra.p25),
    p75: n(cifra.p75),
    minimo: n(cifra.minimo),
    maximo: n(cifra.maximo),
    observados: cifra.observados.map(Number),
  };
};

/** Las tres medidas del ejemplo, con las palabras del detalle. */
export function medidasDe(parecidas: ResumenParecidas): {
  monto: Medida;
  dias: Medida;
  ofertas: Medida;
} {
  const total = parecidas.n;
  const enQuetzales = (v: number) => quetzales(String(v));
  return {
    monto: {
      etiqueta: "Monto adjudicado",
      cifra: numeros(parecidas.montos),
      valor: enQuetzales,
      numero: enQuetzales,
      valores: parecidas.valores.monto,
      total,
    },
    dias: {
      etiqueta: "Días hasta adjudicar, después del cierre",
      cifra: parecidas.diasEvaluacion,
      valor: diasTexto,
      numero: entero,
      unidad: "días",
      valores: parecidas.valores.dias,
      total,
    },
    ofertas: {
      etiqueta: "Ofertas que suelen llegar",
      cifra: parecidas.ofertas,
      valor: textoOfertas,
      numero: entero,
      unidad: "ofertas",
      valores: parecidas.valores.ofertas,
      total,
    },
  };
}

/** «1 oferta», «2.5 ofertas». */
export function textoOfertas(valor: number): string {
  const v = (Math.round(valor * 10) / 10).toLocaleString("en-US");
  return v === "1" ? "1 oferta" : `${v} ofertas`;
}

/** La tarjeta del hero. Sin ejemplo no aparece. */
export async function TarjetaEjemplo({
  cifras,
  ahora,
}: {
  cifras: Promise<CifrasDelDia | null>;
  ahora: Date;
}) {
  const ejemplo = (await cifras)?.ejemplo ?? null;
  if (ejemplo === null) {
    return null;
  }
  const { compra, parecidas, meses } = ejemplo;
  const { arriba, abajo } = quienEnDos(compra);
  const { monto, dias } = medidasDe(parecidas);
  return (
    <article
      className="tarjeta in-ej"
      aria-label="Ejemplo real: un concurso abierto en Radar"
    >
      <div className="in-ej-c">
        <div className="in-ej-e">
          <span className="st etiqueta-estado st-open">
            Abierto, recibe ofertas
          </span>
          <span>{textoCierre(compra.cierrePublicado, ahora)}</span>
          <span className="in-mod">{modalidadDe(compra)}</span>
        </div>
        <h2>{aTitulo(compra.titulo) || "Título no publicado"}</h2>
        <p className="t-sm mut">
          {[arriba, abajo].filter(Boolean).join(" · ")} ·{" "}
          <span className="num">NOG&nbsp;{compra.nog}</span>
        </p>
        <div className="in-pan seg">
          <PestanasPanel
            nombre="Qué se adjudicó en compras parecidas"
            aspecto="segmentado"
            paneles={[
              {
                id: "monto",
                rotulo: "Monto",
                contenido: (
                  <CifraEjemplo
                    medida={monto}
                    grafica={puntos(monto, "monto")}
                  />
                ),
              },
              {
                id: "dias",
                rotulo: "Días hasta adjudicar",
                contenido: (
                  <CifraEjemplo medida={dias} grafica={puntos(dias, "dias")} />
                ),
              },
            ]}
          />
        </div>
      </div>
      <div className="in-ej-p">
        <p className="t-sm mut">
          Según {textoBase(parecidas)}, adjudicadas {enPeriodo(meses)}.
          {parecidas.base === "producto" &&
            " Son montos totales de cada compra, no precios por unidad."}
          {variasMedidas(parecidas) &&
            " No todas usan la misma unidad de medida."}
        </p>
        <Link className="in-lnk" href={`/oportunidades/${compra.nog}`}>
          Ver el concurso
        </Link>
      </div>
    </article>
  );
}

function CifraEjemplo({
  medida,
  grafica,
}: {
  medida: Medida;
  grafica: ConGrafica | null;
}) {
  const { cifra } = medida;
  if (grafica === null || cifra.mediana === null) {
    return <SinCifra />;
  }
  return (
    <figure className="cifra">
      <p className="t-sm mut">Mediana de {entero(cifra.n)} compras parecidas</p>
      <p className="val num">{medida.valor(cifra.mediana)}</p>
      <figcaption className="lee">{grafica.lectura}</figcaption>
      <GraficaPlot
        spec={grafica.spec}
        etiqueta={grafica.descripcion}
        alto={grafica.alto}
      />
      <Leyenda spec={grafica.spec} />
    </figure>
  );
}

function SinCifra() {
  return (
    <p className="falta">
      <b>Sin datos suficientes</b>
      Menos de 5 de las compras parecidas publican este dato.
    </p>
  );
}

/** La misma del detalle: las 5 más recientes van rellenas. */
function Leyenda({ spec }: { spec: ConGrafica["spec"] }) {
  if (spec.tipo !== "puntos") {
    return null;
  }
  const claves: [string, string][] = [
    ...(spec.histograma
      ? [["k-col", "Columna: compras en ese tramo"] as [string, string]]
      : ([
          ["k-rec", `Las ${RECIENTES} más recientes`],
          ["k-pt", "Las demás"],
        ] as [string, string][])),
    ["k-bd", "La mitad de las compras"],
    ["k-md", "Mediana"],
    ...(spec.dominio.limite === null
      ? []
      : ([
          ["k-lim", `Límite de compra directa, ${quetzales(String(LIMITE))}`],
        ] as [string, string][])),
  ];
  return (
    <ul className="ley" aria-label="Cómo leer la gráfica">
      {claves.map(([clase, texto]) => (
        <li key={clase}>
          <i className={clase} aria-hidden="true" />
          {texto}
        </li>
      ))}
    </ul>
  );
}

/** Proveedores: las ofertas y las tres compras más recientes del ejemplo. */
export async function TarjetaOfertas({
  cifras,
}: {
  cifras: Promise<CifrasDelDia | null>;
}) {
  const ejemplo = (await cifras)?.ejemplo ?? null;
  if (ejemplo === null) {
    return null;
  }
  const { compra, parecidas } = ejemplo;
  const { ofertas, dias } = medidasDe(parecidas);
  const grafica = barras(ofertas, parecidas.conteoOfertas);
  return (
    <article className="tarjeta">
      <div className="in-cab">
        <h4>Ofertas que suelen llegar</h4>
        <p className="t-sm mut">
          {entero(parecidas.n)} compras parecidas al{" "}
          <span className="num">NOG&nbsp;{compra.nog}</span>
        </p>
      </div>
      {grafica === null ? (
        <SinCifra />
      ) : (
        <GraficaPlot
          spec={grafica.spec}
          etiqueta={grafica.descripcion}
          alto={grafica.alto}
        />
      )}
      <dl className="in-minis">
        <Mini rotulo="Ofertas, mediana" valor={mediana(ofertas)} />
        <Mini
          rotulo="Ofertas en la mitad de las compras"
          valor={mitad(ofertas)}
        />
        <Mini rotulo="Días hasta adjudicar, mediana" valor={mediana(dias)} />
      </dl>
      <h4>
        {parecidas.lista.length > 1 ? "Las más recientes" : "La más reciente"}
      </h4>
      <table className="tbl in-tabla">
        <caption className="sr">
          Compras parecidas adjudicadas más recientes
        </caption>
        <thead>
          <tr>
            <th scope="col">Qué se compró</th>
            <th scope="col" className="r">
              Ofertas
            </th>
            <th scope="col" className="r">
              Monto
            </th>
          </tr>
        </thead>
        <tbody>
          {parecidas.lista.slice(0, 3).map((fila) => (
            <tr key={fila.nog}>
              <td>
                <Link
                  className="in-tit"
                  href={`/analisis/proceso/${fila.nog}`}
                  prefetch={false}
                >
                  <span className="in-clamp">
                    {aTitulo(fila.titulo) || "Título no publicado"}
                  </span>
                </Link>
                <span className="t-sm mut num">
                  NOG&nbsp;{fila.nog}
                  {fila.adjudicada !== null &&
                    `, adjudicada el ${fechaCorta(fila.adjudicada)}`}
                </span>
              </td>
              <td className="r num" data-l="Ofertas">
                {fila.ofertas === null ? "Sin dato" : entero(fila.ofertas)}
              </td>
              <td className="r num" data-l="Monto">
                {formatoMontoRedondeado(fila.montoGtq) ?? "No publicado"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

function Mini({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div>
      <dt>{rotulo}</dt>
      <dd>{valor}</dd>
    </div>
  );
}

const SIN = "Sin datos suficientes";

function mediana({ cifra, valor }: Medida): string {
  return cifra.n < MINIMO_PARA_MEDIANA || cifra.mediana === null
    ? SIN
    : valor(cifra.mediana);
}

/** «1 a 4», «1». */
function mitad({ cifra, numero }: Medida): string {
  if (
    cifra.n < MINIMO_PARA_MEDIANA ||
    cifra.p25 === null ||
    cifra.p75 === null
  ) {
    return SIN;
  }
  const [desde, hasta] = [numero(cifra.p25), numero(cifra.p75)];
  return desde === hasta ? desde : `${desde} a ${hasta}`;
}

/**
 * Asistentes de IA: lo que contesta `ver_oportunidad` sobre el mismo ejemplo,
 * que puede no ser lo de la tarjeta (el MCP no compara por descripción).
 */
export async function Conversacion({
  cifras,
}: {
  cifras: Promise<CifrasDelDia | null>;
}) {
  const { ejemplo, parecidasMcp: parecidas } = (await cifras) ?? {};
  if (!ejemplo || !parecidas || parecidas.n < MINIMO_PARA_MEDIANA) {
    return null;
  }
  const { monto, dias } = medidasDe(parecidas);
  const { nog } = ejemplo.compra;
  return (
    <figure className="in-conv">
      <div className="banda in-codigo">
        <p>¿Qué se adjudicó en compras parecidas al NOG {nog}?</p>
        <p>ver_oportunidad(nog: &quot;{nog}&quot;)</p>
        <p>
          Según {textoBase(parecidas)}, adjudicadas {enPeriodo(ejemplo.meses)}:
        </p>
        <ul>
          <li>
            Monto adjudicado, mediana: <b>{mediana(monto)}</b>
          </li>
          {dias.cifra.n >= MINIMO_PARA_MEDIANA && (
            <li>
              Del cierre a la adjudicación, mediana: <b>{mediana(dias)}</b>. La
              mitad: {mitad(dias)} días.
            </li>
          )}
        </ul>
        <p className="in-enl">
          <Link href={`/oportunidades/${nog}`}>NOG {nog} en Radar</Link>
          <a href={urlGuatecompras(nog)} target="_blank" rel="noopener">
            Ficha en Guatecompras
            <span className="sr"> (se abre en otra pestaña)</span>
          </a>
        </p>
      </div>
      <figcaption className="t-sm mut">
        Ejemplo de respuesta con las cifras de ese concurso.
      </figcaption>
    </figure>
  );
}
