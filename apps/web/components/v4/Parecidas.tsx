import {
  MINIMO_PARA_MEDIANA,
  type PocasOfertas,
} from "@radar-guatecompras/core/estimacion";
import {
  formatoCantidad,
  formatoMontoRedondeado,
} from "@radar-guatecompras/core/formato";
import type {
  Cifra as CifraParecidas,
  ResumenParecidas,
} from "@radar-guatecompras/core/oportunidades";
import {
  aNombre,
  aProveedorNombre,
  aTitulo,
} from "@radar-guatecompras/core/titulo";
import Link from "next/link";
import { GraficaPlot } from "./GraficaPlot";
import { Pendiente } from "./Pendiente";
import { TablaDesplazable } from "./TablaDesplazable";
import { fechaCorta } from "@/lib/fechas";
import {
  altoBarras,
  altoPuntos,
  corteExtremos,
  diasTexto,
  dominioPuntos,
  LIMITE,
  medidasPuntos,
  RECIENTES,
  type Spec,
} from "@/lib/graficas";

const LISTA = new Intl.ListFormat("es", { type: "conjunction" });

const quetzales = (valor: string) =>
  formatoMontoRedondeado(valor) ?? "monto no publicado";
const entero = (valor: number) => Math.round(valor).toLocaleString("en-US");

/** «en los últimos 5 meses», según los meses cargados. */
export function enPeriodo(meses: number): string {
  return meses === 0
    ? "en los datos cargados"
    : meses === 1
      ? "en el último mes"
      : `en los últimos ${meses} meses`;
}

/** Cuántas parecidas van en la tabla del detalle (la lista trae hasta 10). */
const EN_TABLA = 5;

/** Por qué la comparación es por unidad y rubro. */
const porQueRespaldo = (variosProductos: boolean) =>
  variosProductos
    ? "Este concurso pide varios productos, por eso no se compara por descripción."
    : "No hay suficientes compras adjudicadas con la misma descripción para comparar.";

/** «120 (Dispositivo prellenado - 3 Mililitro(ml))», como se publica. */
function cantidadDe(
  cantidad: string | null | undefined,
  medida: string | null | undefined,
): string {
  const texto = formatoCantidad(cantidad ?? null);
  return medida ? `${texto} (${medida})` : texto;
}

/**
 * «Qué esperar, según N compras…» (Detalle62.dc.html), con la base en el
 * título: la misma descripción en todo el país o, si no hay suficientes, esta
 * unidad y el mismo rubro. El aviso en una línea de texto, las tres reglas (monto, ofertas y días hasta adjudicar)
 * y las más recientes. Con menos de 5 compras con el dato, cada cifra va en
 * palabras con los valores observados.
 */
export function Parecidas({
  parecidas,
  meses,
  analisis,
  producto,
  variosProductos = false,
  pocasOfertas = null,
}: {
  parecidas: ResumenParecidas | null;
  meses: number;
  /**
   * Enlace a Análisis: busca el producto o, en el respaldo, la unidad y el
   * rubro. `null` sin con qué comparar.
   */
  analisis: string | null;
  /** El producto de esta compra, para ver su cantidad junto a las demás. */
  producto?: { cantidad: string | null; unidad: string | null };
  /** El concurso pide más de uno: no se buscó por descripción. */
  variosProductos?: boolean;
  /** `null` si no llega a los umbrales: no se dice nada. */
  pocasOfertas?: PocasOfertas | null;
}) {
  const periodo = enPeriodo(meses);
  if (parecidas === null || parecidas.n === 0) {
    return (
      <section className="esp" aria-labelledby="h-esp">
        <h2 id="h-esp">Qué esperar</h2>
        <p className="aviso">
          {parecidas === null
            ? "Sin compras para comparar: el concurso no publica su unidad o su rubro."
            : `${porQueRespaldo(variosProductos)} Ninguna compra de esta unidad y del mismo rubro adjudicada ${periodo}.`}
        </p>
        <AvisoPocasOfertas conteo={pocasOfertas} />
        {analisis !== null && (
          <p>
            <Link className="hit" href={analisis} prefetch={false}>
              Ver las compras de esta unidad en Análisis
              <Pendiente />
            </Link>
          </p>
        )}
      </section>
    );
  }
  const { n } = parecidas;
  const porProducto = parecidas.base === "producto";
  const compras = n === 1 ? "1 compra" : `${entero(n)} compras`;
  const lista = parecidas.lista.slice(0, EN_TABLA);
  return (
    <>
      <section className="esp" aria-labelledby="h-esp">
        <h2 id="h-esp">
          Qué esperar, según{" "}
          {porProducto
            ? `${compras} con esta misma descripción en todo el país`
            : `${compras} de esta unidad y del mismo rubro`}
        </h2>
        <p className="aviso">
          {porProducto
            ? `Compras de un solo producto y de la misma modalidad, adjudicadas ${periodo}. La dosis, el modelo o el tamaño pueden ser otros: revisa el título de cada una.`
            : `${porQueRespaldo(variosProductos)} Compras de esta unidad y del mismo rubro, adjudicadas ${periodo}.`}{" "}
          Describen lo que pasó, no califican a nadie. Adjudicado no es pagado.
        </p>
        {porProducto && (
          <p className="aviso">
            Son montos totales de cada compra, no precios por unidad. Cambian
            con la cantidad.
            {producto !== undefined && (
              <>
                {" "}
                <span className="strong">
                  Esta compra: {cantidadDe(producto.cantidad, producto.unidad)}.
                </span>
              </>
            )}
          </p>
        )}
        <Trio parecidas={parecidas} pocasOfertas={pocasOfertas} />
      </section>
      <section className="par" aria-labelledby="h-par">
        <h2 id="h-par">
          {lista.length === 1
            ? "La más reciente"
            : `Las ${lista.length} más recientes`}
        </h2>
        <Tabla lista={lista} porProducto={porProducto} />
        {analisis !== null && (
          <p>
            <Link className="hit" href={analisis} prefetch={false}>
              {porProducto
                ? "Buscar este producto en Análisis"
                : n > lista.length
                  ? `Ver las ${entero(n)} en Análisis`
                  : "Ver en Análisis"}
              <Pendiente />
            </Link>
          </p>
        )}
      </section>
    </>
  );
}

/** Un conteo de lo que pasó, sin decir por qué: Radar no lee las bases. */
function AvisoPocasOfertas({ conteo }: { conteo: PocasOfertas | null }) {
  return conteo === null ? null : (
    <div className="pocas">
      <p>
        En {entero(conteo.conUnaONinguna)} de {entero(conteo.terminadas)}{" "}
        compras terminadas con esta misma descripción, adjudicadas o no, hubo
        una oferta o ninguna.
      </p>
      <p className="t-sm mut">
        Radar no sabe la causa. Lee las bases antes de decidir.
      </p>
    </div>
  );
}

/** Mediana con un decimal solo si lo tiene: «29.5», «1». */
function redondo(valor: number): string {
  return Number.isInteger(valor)
    ? entero(valor)
    : (Math.round(valor * 10) / 10).toLocaleString("en-US");
}

function aNumeros(cifra: CifraParecidas<string>): CifraParecidas<number> {
  const n = (v: string | null) => (v === null ? null : Number(v));
  return {
    ...cifra,
    mediana: n(cifra.mediana),
    p25: n(cifra.p25),
    p75: n(cifra.p75),
    minimo: n(cifra.minimo),
    maximo: n(cifra.maximo),
    observados: cifra.observados.map(Number),
  };
}

/** Lo que pinta el servidor de una cifra con gráfica. */
interface ConGrafica {
  spec: Spec;
  alto: number;
  lectura: string;
  descripcion: string;
}

interface Medida {
  etiqueta: string;
  cifra: CifraParecidas<number>;
  /** El valor con su unidad: «1 oferta», «Q72,000», «Mismo día». */
  valor: (v: number) => string;
  /** Un número suelto: «6», «Q94,500». */
  numero: (v: number) => string;
  /** «ofertas», «días»; sin unidad (montos), el número ya la trae. */
  unidad?: string;
  /** De las parecidas más recientes (hasta 150); null sin el dato. */
  valores: (number | null)[];
  /** Todas las parecidas, con o sin el dato. */
  total: number;
}

/**
 * Las tres cifras (monto, ofertas y días) y una sola leyenda para todas. Con
 * 5 o más compras con el dato, la gráfica de Plot; con menos, en palabras.
 */
function Trio({
  parecidas,
  pocasOfertas,
}: {
  parecidas: ResumenParecidas;
  pocasOfertas: PocasOfertas | null;
}) {
  const total = parecidas.n;
  const monto: Medida = {
    etiqueta: "Monto adjudicado",
    cifra: aNumeros(parecidas.montos),
    valor: (v) => quetzales(String(v)),
    numero: (v) => quetzales(String(v)),
    valores: parecidas.valores.monto,
    total,
  };
  const ofertas: Medida = {
    etiqueta: "Ofertas que suelen llegar",
    cifra: parecidas.ofertas,
    valor: (v) => (redondo(v) === "1" ? "1 oferta" : `${redondo(v)} ofertas`),
    numero: entero,
    unidad: "ofertas",
    valores: parecidas.valores.ofertas,
    total,
  };
  const dias: Medida = {
    etiqueta: "Días hasta adjudicar, después del cierre",
    cifra: parecidas.diasEvaluacion,
    valor: diasTexto,
    numero: entero,
    unidad: "días",
    valores: parecidas.valores.dias,
    total,
  };
  const graficaMonto = puntos(monto, "monto");
  const graficaDias = puntos(dias, "dias");
  const conLimite =
    graficaMonto?.spec.tipo === "puntos" &&
    graficaMonto.spec.dominio.limite !== null;
  const formas = [graficaMonto, graficaDias].flatMap((g) =>
    g?.spec.tipo === "puntos" ? [g.spec.histograma] : [],
  );
  return (
    <>
      {(graficaMonto !== null || graficaDias !== null) && (
        <ul className="ley" aria-label="Cómo leer las gráficas">
          {formas.includes(false) && (
            <>
              <li>
                <i className="k-rec" aria-hidden="true" />
                Las {RECIENTES} más recientes
              </li>
              <li>
                <i className="k-pt" aria-hidden="true" />
                Las demás
              </li>
            </>
          )}
          {formas.includes(true) && (
            <li>
              <i className="k-col" aria-hidden="true" />
              Columna: compras en ese tramo
            </li>
          )}
          <li>
            <i className="k-bd" aria-hidden="true" />
            La mitad de las compras
          </li>
          <li>
            <i className="k-md" aria-hidden="true" />
            Mediana
          </li>
          {conLimite && (
            <li>
              <i className="k-lim" aria-hidden="true" />
              Límite de compra directa, {quetzales(String(LIMITE))}
            </li>
          )}
        </ul>
      )}
      <div className="trio">
        <Cifra medida={monto} grafica={graficaMonto} />
        <div>
          <Cifra
            medida={ofertas}
            grafica={barras(ofertas, parecidas.conteoOfertas)}
          />
          <AvisoPocasOfertas conteo={pocasOfertas} />
        </div>
        <Cifra medida={dias} grafica={graficaDias} />
      </div>
    </>
  );
}

function mitadDe(cifra: CifraParecidas<number>) {
  return cifra.n >= MINIMO_PARA_MEDIANA &&
    cifra.mediana !== null &&
    cifra.p25 !== null &&
    cifra.p75 !== null
    ? { mediana: cifra.mediana, p25: cifra.p25, p75: cifra.p75 }
    : null;
}

/** «La mitad: Q72,000 a Q86,843», «Todas: 1 oferta». */
function textoMitad(medida: Medida): string {
  const { cifra, numero, valor, unidad } = medida;
  const con = (v: number) =>
    unidad === undefined ? numero(v) : `${numero(v)} ${unidad}`;
  if (
    cifra.minimo !== null &&
    cifra.maximo !== null &&
    numero(cifra.minimo) === numero(cifra.maximo)
  ) {
    return `Todas: ${valor(cifra.minimo)}`;
  }
  const p25 = cifra.p25 ?? 0;
  const p75 = cifra.p75 ?? 0;
  if (numero(p25) === numero(p75)) {
    return `La mitad: ${valor(p25)}`;
  }
  const desde = unidad === "días" && p25 === 0 ? "del mismo día" : numero(p25);
  return `La mitad: ${desde} a ${con(p75)}`;
}

/** «de Q19,250 a Q89,957», «del mismo día a 40 días». */
function textoExtremos(medida: Medida): string {
  const { cifra, valor } = medida;
  const minimo = valor(cifra.minimo ?? 0);
  const desde = minimo === "Mismo día" ? "del mismo día" : `de ${minimo}`;
  return `${desde} a ${valor(cifra.maximo ?? 0)}`;
}

const minuscula = (texto: string) =>
  texto.charAt(0).toLocaleLowerCase("es") + texto.slice(1);

/** Monto y días: un punto por compra, la banda de la mitad y la mediana. */
function puntos(medida: Medida, formato: "monto" | "dias"): ConGrafica | null {
  const mitad = mitadDe(medida.cifra);
  if (mitad === null) {
    return null;
  }
  // Los extremos (más allá del corte) no se dibujan: la lectura los cuenta.
  const crudo = corteExtremos(mitad, formato === "dias" ? 10 : 0);
  const corte = formato === "dias" ? Math.ceil(crudo) : Math.round(crudo);
  const conDato = medida.valores.filter((v): v is number => v !== null);
  const valores = conDato.filter((v) => v <= corte);
  const fuera = conDato.length - valores.length;
  const recientes = medida.valores
    .slice(0, RECIENTES)
    .filter((v) => v !== null && v <= corte).length;
  const limite = formato === "monto" ? LIMITE : null;
  const dominio = dominioPuntos(
    [...valores, mitad.p25, mitad.p75, mitad.mediana],
    limite,
  );
  const { radio, alto, histograma } = medidasPuntos(valores, dominio);
  const { cifra, valor, etiqueta } = medida;
  const q = quetzales(String(LIMITE));
  const textoLimite =
    limite === null
      ? ""
      : dominio.limite !== null
        ? ` Punteada: límite de compra directa, ${q}.`
        : limite > dominio.desde && limite < dominio.hasta
          ? ` El límite de compra directa (${q}) queda pegado al inicio de la escala: no se dibuja.`
          : ` El límite de compra directa (${q}) queda fuera de la escala: no se dibuja.`;
  const comprasFuera = `${fuera === 1 ? "1 compra" : `${entero(fuera)} compras`} de más de ${valor(corte)}`;
  const textoFuera = fuera === 0 ? "" : ` Fuera de la escala: ${comprasFuera}.`;
  // valores trae hasta 150 de las más recientes; se cuentan las que tienen
  // el dato, contra todas las que lo tienen (cifra.n).
  const tope =
    conDato.length < cifra.n
      ? ` ${histograma ? "Columnas" : "Puntos"}: las ${entero(conDato.length)} más recientes de ${entero(cifra.n)}. La mediana y la mitad usan todas.`
      : "";
  const mitadTexto = textoMitad(medida);
  const extremos = textoExtremos(medida);
  return {
    spec: {
      tipo: "puntos",
      formato,
      valores,
      recientes,
      dominio,
      mitad,
      radio,
      histograma,
    },
    alto: altoPuntos(alto, dominio),
    lectura: `${mitadTexto}.${mitadTexto.startsWith("Todas") ? "" : ` Todas, ${extremos}.`}${textoFuera}${textoLimite}${tope}`,
    descripcion: `${etiqueta}, ${entero(cifra.n)} compras: mediana ${valor(mitad.mediana)}; ${minuscula(mitadTexto)}${mitadTexto.startsWith("Todas") ? "" : `; todas ${extremos}`}${dominio.limite === null ? "" : `; la línea punteada es el límite de compra directa, ${q}`}${fuera === 0 ? "" : `; fuera de la escala: ${comprasFuera}`}.`,
  };
}

/** Ofertas: una barra por número de ofertas, sobre todas las parecidas. */
function barras(
  medida: Medida,
  conteo: ResumenParecidas["conteoOfertas"],
): ConGrafica | null {
  const mitad = mitadDe(medida.cifra);
  if (mitad === null || conteo.length === 0) {
    return null;
  }
  const total = conteo.reduce((suma, f) => suma + f.compras, 0);
  const comun = conteo.reduce((a, b) => (b.compras > a.compras ? b : a));
  const oferta = (k: number) => (k === 1 ? "1 oferta" : `${entero(k)} ofertas`);
  const compras = (k: number) =>
    k === 1 ? "1 compra" : `${entero(k)} compras`;
  return {
    spec: { tipo: "barras", conteo },
    alto: altoBarras(conteo.length),
    lectura:
      conteo.length === 1
        ? `Todas: ${oferta(comun.ofertas)} (${entero(total)} de ${entero(total)}).`
        : `Lo más común: ${oferta(comun.ofertas)}, en ${entero(comun.compras)} de ${entero(total)}. ${textoMitad(medida)}.`,
    descripcion: `${medida.etiqueta}, ${compras(total)}: mediana ${medida.valor(mitad.mediana)}; ${LISTA.format(conteo.map((f) => `${compras(f.compras)} con ${oferta(f.ofertas)}`))}.`,
  };
}

/**
 * Una de las tres cifras: con 5 o más compras con el dato, el valor, la
 * gráfica y la lectura en palabras; con menos, «Pocas compras para estimar»
 * y lo observado.
 */
function Cifra({
  medida,
  grafica,
}: {
  medida: Medida;
  grafica: ConGrafica | null;
}) {
  const { cifra, etiqueta, numero, unidad } = medida;
  if (grafica !== null && cifra.mediana !== null) {
    return (
      <figure className="cifra">
        <div className="cab">
          <span className="et">{etiqueta}</span>
          <span className="val num">{medida.valor(cifra.mediana)}</span>
        </div>
        <GraficaPlot
          spec={grafica.spec}
          etiqueta={grafica.descripcion}
          alto={grafica.alto}
        />
        <figcaption className="lee">{grafica.lectura}</figcaption>
      </figure>
    );
  }
  const con = (v: number) =>
    unidad === undefined ? numero(v) : `${numero(v)} ${unidad}`;
  return (
    <div className="cifra">
      <div className="cab">
        <span className="et">{etiqueta}</span>
      </div>
      <p className="falta">
        {cifra.n === 0 ? (
          <>
            <b>No publicado</b>
            Ninguna de las parecidas publica este dato.
          </>
        ) : (
          <>
            <b>Pocas compras para estimar</b>
            {cifra.observados.length === 1
              ? `1 compra con el dato: ${con(cifra.observados[0] ?? 0)}.`
              : `${entero(cifra.n)} compras con el dato: ${LISTA.format(cifra.observados.map(numero))}${unidad === undefined ? "" : ` ${unidad}`}.`}
          </>
        )}
      </p>
    </div>
  );
}

function Tabla({
  lista,
  porProducto,
}: {
  lista: ResumenParecidas["lista"];
  /** Son de todo el país: con la entidad y la cantidad de cada una. */
  porProducto: boolean;
}) {
  return (
    <TablaDesplazable etiqueta="Compras parecidas adjudicadas">
      <table className="tbl rec6">
        <caption className="sr">Compras parecidas adjudicadas</caption>
        <thead>
          <tr>
            <th scope="col">Qué se compró</th>
            {porProducto && <th scope="col">Cantidad</th>}
            <th scope="col">Proveedor</th>
            <th scope="col" className="r">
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
          {lista.map((compra) => (
            <tr key={compra.nog}>
              <td className="w">
                <Link
                  className="clamp"
                  href={`/analisis/proceso/${compra.nog}`}
                  prefetch={false}
                >
                  {aTitulo(compra.titulo) || "Título no publicado"}
                </Link>
                {porProducto && (
                  <span className="xs">
                    {aNombre(compra.entidad) || "Entidad no publicada"}
                  </span>
                )}
                <span className="xs mut num">
                  NOG {compra.nog},{" "}
                  {compra.adjudicada === null
                    ? "sin fecha de adjudicación"
                    : `adjudicada el ${fechaCorta(compra.adjudicada)}`}
                </span>
              </td>
              {porProducto && (
                <td className="w num" data-l="Cantidad">
                  {cantidadDe(compra.cantidad, compra.unidadMedida)}
                </td>
              )}
              <td className="w prov" data-l="Proveedor">
                {compra.proveedores.length === 0
                  ? "No publicado"
                  : LISTA.format(
                      compra.proveedores.map(
                        (nombre) => aProveedorNombre(nombre) || nombre,
                      ),
                    )}
              </td>
              <td className="r num" data-l="Días en evaluación">
                {compra.diasEvaluacion === null
                  ? "No publicado"
                  : entero(compra.diasEvaluacion)}
              </td>
              <td className="r num" data-l="Ofertas">
                {compra.ofertas === null ? "Sin dato" : entero(compra.ofertas)}
              </td>
              <td className="r num fig" data-l="Monto">
                {formatoMontoRedondeado(compra.montoGtq) ?? "No publicado"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TablaDesplazable>
  );
}
