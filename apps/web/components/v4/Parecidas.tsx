import { MINIMO_PARA_MEDIANA } from "@radar-guatecompras/core/estimacion";
import { formatoMontoRedondeado } from "@radar-guatecompras/core/formato";
import type {
  Cifra,
  ResumenParecidas,
} from "@radar-guatecompras/core/oportunidades";
import { aProveedor, aTitulo } from "@radar-guatecompras/core/titulo";
import Link from "next/link";
import { Pendiente } from "./Pendiente";
import { fechaCorta } from "@/lib/fechas";

const LISTA = new Intl.ListFormat("es", { type: "conjunction" });

const quetzales = (valor: string) =>
  formatoMontoRedondeado(valor) ?? "monto no publicado";
const entero = (valor: number) => Math.round(valor).toLocaleString("en-US");
const dias = (valor: number) => {
  const n = Math.round(valor);
  return n === 1 ? "1 día" : `${entero(n)} días`;
};

/** «en los últimos 5 meses», según los meses cargados. */
export function enPeriodo(meses: number): string {
  return meses === 0
    ? "en los datos cargados"
    : meses === 1
      ? "en el último mes"
      : `en los últimos ${meses} meses`;
}

/**
 * «Para decidir si ofertas» (O2-Detalle): resumen de las compras parecidas
 * con la regla única de estimaciones y la tabla. En celular no se repiten los
 * valores: van el rango y la tabla; la lista de observados (`.obs`) solo en
 * anchos mayores.
 */
export function Parecidas({
  parecidas,
  meses,
  analisis,
}: {
  parecidas: ResumenParecidas | null;
  meses: number;
  /** Enlace a Análisis con la unidad y el rubro; `null` sin con qué comparar. */
  analisis: { href: string; texto: string } | null;
}) {
  return (
    <section className="sec" aria-labelledby="h-dec">
      <h2 className="t-sec" id="h-dec">
        Para decidir si ofertas
      </h2>
      <p className="t-sm mut">{introduccion(parecidas, meses)}</p>
      {parecidas !== null && parecidas.n > 0 && (
        <>
          <div className="figs">
            <Figura
              etiqueta="Montos adjudicados"
              clase="m-monto"
              cifra={parecidas.montos}
              formato={quetzales}
              unidad={quetzales}
              por={(v) => `por ${quetzales(v)}`}
            />
            <Figura
              etiqueta="Ofertas recibidas"
              clase="c-ofertas"
              cifra={parecidas.ofertas}
              formato={entero}
              unidad={entero}
              por={(v) =>
                Math.round(v) === 1
                  ? "con 1 oferta"
                  : `con ${entero(v)} ofertas`
              }
            />
            <Figura
              etiqueta="Días en evaluación"
              clase="c-dias"
              cifra={parecidas.diasEvaluacion}
              formato={entero}
              unidad={dias}
              por={(v) => `en ${dias(v)}`}
              cola=", del cierre a la adjudicación"
            />
          </div>
          <Tabla parecidas={parecidas} />
        </>
      )}
      {analisis !== null && (
        <p>
          <Link className="hit" href={analisis.href} prefetch={false}>
            {analisis.texto}
            <Pendiente />
          </Link>
        </p>
      )}
      {parecidas !== null && (
        <p className="note">
          Parecidas: compras de la misma unidad y el mismo rubro, ya
          adjudicadas. El rubro lo deducimos de los códigos de los productos: no
          es la categoría oficial.
        </p>
      )}
    </section>
  );
}

function introduccion(
  parecidas: ResumenParecidas | null,
  meses: number,
): string {
  if (parecidas === null) {
    return "Sin datos suficientes: la compra no publica su unidad o su rubro, así que no hay con qué compararla.";
  }
  // v4.2: texto corto. Con menos de 5 se sigue diciendo que no alcanza para
  // una mediana: las cifras de abajo son lo observado, no una estimación.
  const periodo = enPeriodo(meses);
  const { n } = parecidas;
  if (n === 0) {
    return `Ninguna compra parecida de esta unidad adjudicada ${periodo}.`;
  }
  const insuficiente = `Sin datos suficientes para una mediana: abajo, ${n === 1 ? "el valor observado" : "los valores observados"}.`;
  if (n === 1) {
    return `1 compra parecida de esta unidad, adjudicada ${periodo}. ${insuficiente}`;
  }
  const base = `${entero(n)} compras parecidas de esta unidad, adjudicadas ${periodo}.`;
  if (n < MINIMO_PARA_MEDIANA) {
    return `${base} ${insuficiente}`;
  }
  return parecidas.lista.length < n
    ? `${base} Abajo, las ${parecidas.lista.length} más recientes.`
    : base;
}

/**
 * Una de las tres cifras. Con 5 o más: mediana y «la mitad, entre X y Y».
 * Con menos: el rango observado y, en anchos mayores, cada valor.
 */
function Figura<T extends string | number>({
  etiqueta,
  clase,
  cifra,
  formato,
  unidad,
  por,
  cola = "",
}: {
  etiqueta: string;
  clase: string;
  cifra: Cifra<T>;
  /** Valor suelto: «3», «Q5,900». */
  formato: (valor: T) => string;
  /** Valor con su unidad: «41 días». */
  unidad: (valor: T) => string;
  /** Tras «todas» o «la mitad,»: «por Q5,900», «en 4 días», «con 1 oferta». */
  por: (valor: T) => string;
  cola?: string;
}) {
  let valor: string;
  let detalle: string | null = null;
  let observados: string | null = null;
  if (cifra.n === 0) {
    valor = "No publicado";
  } else if (cifra.n >= MINIMO_PARA_MEDIANA && cifra.mediana !== null) {
    valor = unidad(cifra.mediana);
    const desde = formato(cifra.p25 ?? cifra.mediana);
    const hasta = formato(cifra.p75 ?? cifra.mediana);
    // Sin «entre X y X»: si todas valen lo mismo se dice; si solo la mitad
    // central, también, sin afirmar que son todas.
    const reparto =
      cifra.minimo !== null &&
      cifra.maximo !== null &&
      formato(cifra.minimo) === formato(cifra.maximo)
        ? `todas ${por(cifra.minimo)}`
        : desde === hasta
          ? `la mitad, ${por(cifra.p25 ?? cifra.mediana)}`
          : `la mitad, entre ${desde} y ${hasta}`;
    detalle = `mediana · ${reparto} · ${entero(cifra.n)} compras`;
  } else {
    const menor = cifra.observados[0];
    const mayor = cifra.observados.at(-1);
    valor =
      menor === undefined || mayor === undefined
        ? "No publicado"
        : formato(menor) === formato(mayor)
          ? unidad(menor)
          : `${formato(menor)} a ${unidad(mayor)}`;
    if (cifra.observados.length > 1) {
      observados = `${LISTA.format(cifra.observados.map(formato))}${cola}`;
    }
  }
  return (
    <div>
      <span className="t-lbl">{etiqueta}</span>
      <span className={cifra.n === 0 ? "strong" : `t-fig ${clase}`}>
        {valor}
      </span>
      {detalle !== null && <span className="t-sm mut num">{detalle}</span>}
      {observados !== null && (
        <span className="t-sm mut num obs">{observados}</span>
      )}
    </div>
  );
}

function Tabla({ parecidas }: { parecidas: ResumenParecidas }) {
  return (
    <table className="tbl rec">
      <caption className="sr">Compras parecidas adjudicadas</caption>
      <thead>
        <tr>
          <th scope="col">Adjudicada</th>
          <th scope="col">Qué se compró</th>
          <th scope="col">Proveedor</th>
          <th scope="col" className="r w2">
            Días en evaluación
          </th>
          <th scope="col" className="r">
            Ofertas
          </th>
          <th scope="col" className="r">
            Monto
          </th>
        </tr>
      </thead>
      <tbody>
        {parecidas.lista.map((compra) => (
          <tr key={compra.nog}>
            <td className="d" data-l="Adjudicada">
              {compra.adjudicada === null
                ? "Sin fecha"
                : fechaCorta(compra.adjudicada)}
            </td>
            <td className="what">
              {aTitulo(compra.titulo) || "Título no publicado"}
            </td>
            <td className="p" data-l="Proveedor">
              {compra.proveedores.length === 0
                ? "No publicado"
                : compra.proveedores
                    .map((nombre) => aProveedor(nombre) || nombre)
                    .join(" · ")}
            </td>
            <td className="r e num" data-l="Días en evaluación">
              {compra.diasEvaluacion === null
                ? "No publicado"
                : entero(compra.diasEvaluacion)}
            </td>
            <td className="r o num" data-l="Ofertas">
              {compra.ofertas === null ? "Sin dato" : entero(compra.ofertas)}
            </td>
            <td className="r m num" data-l="Monto">
              {formatoMontoRedondeado(compra.montoGtq)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
