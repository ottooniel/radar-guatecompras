import type { ReactNode } from "react";
import { type PocasOfertas } from "@radar-guatecompras/core/estimacion";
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
import { PestanasPanel } from "./PestanasPanel";
import { Pendiente } from "./Pendiente";
import { TablaDesplazable } from "./TablaDesplazable";
import { textoDias } from "@/lib/compras";
import { fechaCorta } from "@/lib/fechas";
import { LIMITE, diasTexto, RECIENTES } from "@/lib/graficas";
import {
  LISTA,
  quetzales,
  entero,
  enPeriodo,
  puntos,
  barras,
  type ConGrafica,
  type Medida,
} from "@/lib/parecidas";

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

/** «Vial - 1 Unidad» y «Vial» son la misma medida. */
function claveMedida(medida: string | null | undefined): string {
  return (medida ?? "")
    .normalize("NFD")
    .replace(/[\p{M}\s]/gu, "")
    .toLocaleLowerCase("es")
    .replace(/-1unidad$/, "");
}

/**
 * Cuántas compras comparadas usan otra unidad de medida que el concurso, sobre
 * todas: la lista trae solo las más recientes.
 */
export function conOtraMedida(
  { base, medidas }: ResumenParecidas,
  delConcurso: string | null | undefined,
): number {
  const medida = claveMedida(delConcurso);
  return base === "producto" && medida !== ""
    ? medidas
        .filter(({ medida: otra }) => !["", medida].includes(claveMedida(otra)))
        .reduce((suma, { compras }) => suma + compras, 0)
    : 0;
}

/** « 2 de las 12 compras usan otra unidad de medida», o nada. */
export const textoOtraMedida = (otras: number, n: number): string =>
  otras === 0
    ? ""
    : ` ${entero(otras)} de las ${entero(n)} compras ${otras === 1 ? "usa" : "usan"} otra unidad de medida`;

export function Parecidas({
  parecidas,
  datos,
  plazo,
  meses,
  analisis,
  producto,
  variosProductos = false,
  pocasOfertas = null,
}: {
  datos?: ReactNode;
  plazo?: ReactNode;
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
  const paneles = (compras: ReactNode) => (
    <div className="detalle-paneles">
      <PestanasPanel
        hash
        nombre="Detalle del concurso"
        paneles={[
          { id: "compras", rotulo: "Compras parecidas", contenido: compras },
          {
            id: "ofertas",
            rotulo: "Ofertas y plazos",
            contenido: (
              <>
                {parecidas && parecidas.n > 0 ? (
                  <Ofertas parecidas={parecidas} />
                ) : (
                  <p>Sin datos suficientes para comparar ofertas.</p>
                )}
                {plazo}
              </>
            ),
          },
          { id: "datos", rotulo: "Datos del concurso", contenido: datos },
        ]}
      />
    </div>
  );
  const periodo = enPeriodo(meses);
  if (parecidas === null || parecidas.n === 0) {
    return (
      <>
        <section className="esp" aria-labelledby="h-esp">
          <h2 id="h-esp">Qué se adjudicó en compras parecidas</h2>
          <p className="aviso">
            {parecidas === null
              ? "Sin compras para comparar: el concurso no publica su unidad o su rubro."
              : `${porQueRespaldo(variosProductos)} Ninguna compra de esta unidad y del mismo rubro adjudicada ${periodo}.`}
          </p>
          <AvisoPocasOfertas conteo={pocasOfertas} />
        </section>
        {paneles(
          <>
            <p>Sin compras adjudicadas para mostrar.</p>
            {analisis !== null && (
              <p>
                <Link className="hit" href={analisis} prefetch={false}>
                  Ver las compras de esta unidad en Análisis
                  <Pendiente />
                </Link>
              </p>
            )}
          </>,
        )}
      </>
    );
  }
  const { n } = parecidas;
  const porProducto = parecidas.base === "producto";
  const otraMedida = textoOtraMedida(
    conOtraMedida(parecidas, producto?.unidad),
    n,
  );
  const compras = n === 1 ? "1 compra" : `${entero(n)} compras`;
  const lista = parecidas.lista.slice(0, EN_TABLA);
  return (
    <>
      <section className="esp" aria-labelledby="h-esp">
        <h2 id="h-esp">Qué se adjudicó en compras parecidas</h2>
        <Resumen parecidas={parecidas} />
        <AvisoPocasOfertas conteo={pocasOfertas} />
        <p className="base">
          Según{" "}
          {porProducto
            ? `${compras} con esta misma descripción en todo el país`
            : `${compras} de esta unidad y del mismo rubro`}
        </p>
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
                {otraMedida && `${otraMedida}: compara el alcance en cada una.`}
              </>
            )}
          </p>
        )}
      </section>
      {paneles(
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
        </section>,
      )}
    </>
  );
}

/** Un conteo de lo que pasó, sin decir por qué: Radar no lee las bases. */
function AvisoPocasOfertas({ conteo }: { conteo: PocasOfertas | null }) {
  return conteo === null ? null : (
    <div className="pocas">
      <strong>Suele recibir pocas ofertas</strong>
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

function Ofertas({ parecidas }: { parecidas: ResumenParecidas }) {
  const total = parecidas.n;
  const ofertas: Medida = {
    etiqueta: "Ofertas que suelen llegar",
    cifra: parecidas.ofertas,
    valor: (v) => (redondo(v) === "1" ? "1 oferta" : `${redondo(v)} ofertas`),
    numero: entero,
    unidad: "ofertas",
    valores: parecidas.valores.ofertas,
    total,
  };
  return (
    <Cifra
      medida={ofertas}
      grafica={barras(ofertas, parecidas.conteoOfertas)}
    />
  );
}
function Resumen({ parecidas }: { parecidas: ResumenParecidas }) {
  const total = parecidas.n;
  const monto: Medida = {
    etiqueta: "Monto adjudicado",
    cifra: aNumeros(parecidas.montos),
    valor: (v) => quetzales(String(v)),
    numero: (v) => quetzales(String(v)),
    valores: parecidas.valores.monto,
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
  return (
    <PestanasPanel
      nombre="Qué se adjudicó"
      aspecto="segmentado"
      paneles={[
        {
          id: "monto",
          rotulo: "Monto",
          contenido: <Cifra medida={monto} grafica={puntos(monto, "monto")} />,
        },
        {
          id: "dias",
          rotulo: "Días hasta adjudicar",
          contenido: <Cifra medida={dias} grafica={puntos(dias, "dias")} />,
        },
      ]}
    />
  );
}
function Leyenda({ spec }: { spec: ConGrafica["spec"] }) {
  if (spec.tipo !== "puntos") return null;
  return (
    <ul className="ley" aria-label="Cómo leer las gráficas">
      {!spec.histograma && (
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
      {spec.histograma && (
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
      {spec.dominio.limite !== null && (
        <li>
          <i className="k-lim" aria-hidden="true" />
          Límite de compra directa, {quetzales(String(LIMITE))}
        </li>
      )}
    </ul>
  );
}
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
          <span className="val num">{medida.valor(cifra.mediana)}</span>
          <span className="mediana">Mediana de {entero(cifra.n)} compras</span>
        </div>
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
            <b>Sin datos suficientes</b>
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
                  : textoDias(compra.diasEvaluacion)}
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
