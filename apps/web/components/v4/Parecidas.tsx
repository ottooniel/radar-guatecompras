import { MINIMO_PARA_MEDIANA } from "@radar-guatecompras/core/estimacion";
import { formatoMontoRedondeado } from "@radar-guatecompras/core/formato";
import type {
  Cifra as CifraParecidas,
  ResumenParecidas,
} from "@radar-guatecompras/core/oportunidades";
import { aProveedorNombre, aTitulo } from "@radar-guatecompras/core/titulo";
import Link from "next/link";
import { Pendiente } from "./Pendiente";
import { escalaRegla, LIMITE_COMPRA_DIRECTA, Regla } from "./Regla";
import { TablaDesplazable } from "./TablaDesplazable";
import { fechaCorta } from "@/lib/fechas";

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

/**
 * «Qué esperar, según N compras parecidas» (Detalle62.dc.html): el aviso en
 * una línea de texto, las tres reglas (monto, ofertas y días hasta adjudicar)
 * y las más recientes. Con menos de 5 compras con el dato, cada cifra va en
 * palabras con los valores observados.
 */
export function Parecidas({
  parecidas,
  meses,
  analisis,
}: {
  parecidas: ResumenParecidas | null;
  meses: number;
  /** Enlace a Análisis con la unidad y el rubro; `null` sin con qué comparar. */
  analisis: string | null;
}) {
  const periodo = enPeriodo(meses);
  if (parecidas === null || parecidas.n === 0) {
    return (
      <section className="esp" aria-labelledby="h-esp">
        <h2 id="h-esp">Qué esperar</h2>
        <p className="aviso">
          {parecidas === null
            ? "Sin compras para comparar: el concurso no publica su unidad o su rubro."
            : `Ninguna compra de esta unidad y del mismo rubro adjudicada ${periodo}.`}
        </p>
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
  const lista = parecidas.lista.slice(0, EN_TABLA);
  return (
    <>
      <section className="esp" aria-labelledby="h-esp">
        <h2 id="h-esp">
          Qué esperar, según{" "}
          {n === 1 ? "1 compra parecida" : `${entero(n)} compras parecidas`}
        </h2>
        <p className="aviso">
          Compras de esta unidad y del mismo rubro, adjudicadas {periodo}.
          Describen lo que pasó, no califican a nadie. Adjudicado no es pagado.
        </p>
        <div className="trio">
          <Cifra
            etiqueta="Monto adjudicado"
            cifra={aNumeros(parecidas.montos)}
            valor={(v) => quetzales(String(v))}
            escala={(v) => quetzales(String(v))}
            limite={LIMITE_COMPRA_DIRECTA}
          />
          <Cifra
            etiqueta="Ofertas que suelen llegar"
            cifra={parecidas.ofertas}
            valor={(v) =>
              redondo(v) === "1" ? "1 oferta" : `${redondo(v)} ofertas`
            }
            escala={(v) => entero(v)}
            unidad="ofertas"
          />
          <Cifra
            etiqueta="Días hasta adjudicar, después del cierre"
            cifra={parecidas.diasEvaluacion}
            valor={(v) => (redondo(v) === "1" ? "1 día" : `${redondo(v)} días`)}
            escala={(v) => entero(v)}
            unidad="días"
          />
        </div>
      </section>
      <section className="par" aria-labelledby="h-par">
        <h2 id="h-par">
          {lista.length === 1
            ? "La más reciente"
            : `Las ${lista.length} más recientes`}
        </h2>
        <Tabla lista={lista} />
        {analisis !== null && (
          <p>
            <Link className="hit" href={analisis} prefetch={false}>
              {n > lista.length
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

/**
 * Una de las tres cifras: con 5 o más compras con el dato, la regla; con
 * menos, «Pocas compras con este dato» y lo observado.
 */
function Cifra({
  etiqueta,
  cifra,
  valor,
  escala,
  limite = null,
  unidad,
}: {
  etiqueta: string;
  cifra: CifraParecidas<number>;
  /** La mediana con su unidad: «1 oferta», «Q72,000». */
  valor: (v: number) => string;
  /** Un número suelto: «6», «Q94,500». */
  escala: (v: number) => string;
  limite?: number | null;
  /** «ofertas», «días»; sin unidad (montos), el valor ya la trae. */
  unidad?: string;
}) {
  const con = (v: number) =>
    unidad === undefined ? escala(v) : `${escala(v)} ${unidad}`;
  if (
    cifra.n >= MINIMO_PARA_MEDIANA &&
    cifra.mediana !== null &&
    cifra.p25 !== null &&
    cifra.p75 !== null
  ) {
    const datos = {
      mediana: cifra.mediana,
      p25: cifra.p25,
      p75: cifra.p75,
      maximo: cifra.maximo,
    };
    const conLimite = escalaRegla(datos, limite).limite !== null;
    const desde = escala(cifra.p25);
    const hasta = escala(cifra.p75);
    const mitad =
      cifra.minimo !== null &&
      cifra.maximo !== null &&
      escala(cifra.minimo) === escala(cifra.maximo)
        ? `Todas: ${valor(cifra.minimo)}`
        : desde === hasta
          ? `La mitad: ${valor(cifra.p25)}`
          : `La mitad: ${desde} a ${con(cifra.p75)}`;
    const punteada =
      limite !== null && conLimite
        ? ` Punteada: límite de compra directa, ${escala(limite)}.`
        : "";
    return (
      <Regla
        etiqueta={etiqueta}
        valor={valor(cifra.mediana)}
        datos={datos}
        limite={limite}
        formato={escala}
        lectura={`${mitad}.${punteada}`}
        descripcion={`${etiqueta}: mediana ${valor(cifra.mediana)}; la mitad entre ${con(cifra.p25)} y ${con(cifra.p75)}${punteada === "" ? "" : `; la línea punteada es el límite de compra directa, ${escala(limite ?? 0)}`}; ${entero(cifra.n)} compras.`}
      />
    );
  }
  return (
    <div className="regla">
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
              : `${entero(cifra.n)} compras con el dato: ${LISTA.format(cifra.observados.map(escala))}${unidad === undefined ? "" : ` ${unidad}`}.`}
          </>
        )}
      </p>
    </div>
  );
}

function Tabla({ lista }: { lista: ResumenParecidas["lista"] }) {
  return (
    <TablaDesplazable etiqueta="Compras parecidas adjudicadas">
      <table className="tbl rec6">
        <caption className="sr">Compras parecidas adjudicadas</caption>
        <thead>
          <tr>
            <th scope="col">Qué se compró</th>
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
                <span className="xs mut num">
                  NOG {compra.nog},{" "}
                  {compra.adjudicada === null
                    ? "sin fecha de adjudicación"
                    : `adjudicada el ${fechaCorta(compra.adjudicada)}`}
                </span>
              </td>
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
