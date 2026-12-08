import type { CierreOfertas } from "@radar-guatecompras/core/consultas";
import { estimarPlazo, textoPlazo } from "@radar-guatecompras/core/estimacion";
import {
  formatoCantidad,
  urlGuatecompras,
} from "@radar-guatecompras/core/formato";
import { DIAS_PUBLICACION_ABIERTA } from "@radar-guatecompras/core/modalidades";
import type { DetalleOportunidad } from "@radar-guatecompras/core/oportunidades";
import { aDepartamento, aTitulo } from "@radar-guatecompras/core/titulo";
import Link from "next/link";
import { fechaHoraCorta } from "@/lib/fechas";
import { CopiarNog } from "./CopiarNog";
import { modalidadSinArticulo, quien } from "./FilaCompra";
import { Guardar } from "./Guardar";
import { Icono } from "./iconos";
import { Parecidas } from "./Parecidas";

/**
 * Detalle de una compra (O2-Detalle.dc.html). `only-l` y `only-s`: desde
 * 1000 px y antes. «Por qué te llegó» y «¿Te sirve este aviso?» llegan con las
 * alertas guardadas (prompts 7 y 8), en el aside antes de «Quién compra».
 */
export function Detalle({
  detalle,
  volver,
  urlPagina,
}: {
  detalle: DetalleOportunidad;
  volver: { href: string; texto: string };
  /** URL absoluta de esta página, para compartir. */
  urlPagina: string;
}) {
  const { ficha, abierta } = detalle;
  const { comprador } = ficha;
  const titulo = aTitulo(ficha.titulo) || "Título no publicado";
  const numero: "NOG" | "NPG" = ficha.tipoNumero === "NPG" ? "NPG" : "NOG";
  // ponytail: no hay forma conocida de enlazar un NPG en Guatecompras; si
  // aparece, va en urlGuatecompras.
  const ofertar = numero === "NOG" ? urlGuatecompras(ficha.nog) : null;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(
    `${abierta ? "Compra abierta" : "Compra"} en Guatecompras, ${numero} ${ficha.nog}: ${titulo}. ${urlPagina}`,
  )}`;
  const unidad = aTitulo(comprador.unidadNombre);
  return (
    <>
      <Link className="back" href={volver.href}>
        <Icono nombre="back" />
        {volver.texto}
      </Link>

      <div className="hd">
        <div className="hd-st">
          <span className={abierta ? "st st-open" : "st"}>
            {abierta ? "Vigente, puedes ofertar" : textoEstado(ficha.estado)}
          </span>
          <span className="t-sm mut">
            {modalidadSinArticulo(ficha.modalidad)}
          </span>
        </div>
        {detalle.vigenteVieja && (
          <p className="t-sm strong">
            Publicada hace más de {DIAS_PUBLICACION_ABIERTA} días: confirma en
            Guatecompras si todavía recibe ofertas.
          </p>
        )}
        <h1 className="t-page">{titulo}</h1>
        <p className="mut">
          {quien({
            entidad: comprador.nombre,
            unidad: comprador.unidadNombre,
            departamento: comprador.departamento,
          })}{" "}
          ·{" "}
          <span className="num">
            {numero}&nbsp;{ficha.nog}
          </span>
        </p>
        <div className="hd-acts">
          {abierta && ofertar !== null && (
            <a
              className="btn btn-pri only-l"
              href={ofertar}
              target="_blank"
              rel="noopener"
            >
              Ofertar en Guatecompras
              <Icono nombre="external" />
            </a>
          )}
          <Guardar nog={ficha.nog} titulo={titulo} clase="btn btn-sec" />
          <CopiarNog nog={ficha.nog} tipo={numero} />
          <a
            className="btn btn-gh only-l"
            href={whatsapp}
            target="_blank"
            rel="noopener"
          >
            <Icono nombre="chat" />
            Compartir por WhatsApp
          </a>
        </div>
      </div>

      <dl className="facts">
        <div>
          <dt>Publicada</dt>
          <dd>
            {ficha.fechaPublicacion === null
              ? "Fecha no publicada"
              : fechaHoraCorta(ficha.fechaPublicacion)}
          </dd>
        </div>
        <div>
          <dt>Cierre de ofertas</dt>
          <dd>
            <Cierre cierre={ficha.cierre} href={ofertar} />
          </dd>
        </div>
        <div>
          <dt>Plazo habitual de esta unidad</dt>
          <dd>
            <Plazo detalle={detalle} />
          </dd>
        </div>
        <div>
          <dt>Productos</dt>
          <dd>
            {ficha.items.length === 0 ? (
              "No publicados"
            ) : (
              <>
                {ficha.items.length}
                <span className="sub">Detalle abajo.</span>
              </>
            )}
          </dd>
        </div>
      </dl>

      <div className="grid">
        <div className="sec-col">
          <section className="sec" aria-labelledby="h-que">
            <h2 className="t-sec" id="h-que">
              Qué se compra
            </h2>
            {ficha.items.length === 0 ? (
              <p className="mut">
                La entidad no publicó los productos en los datos abiertos.
              </p>
            ) : (
              <table className="tbl prod">
                <caption className="sr">Productos de esta compra</caption>
                <thead>
                  <tr>
                    <th scope="col">Producto</th>
                    <th scope="col" className="r">
                      Cantidad
                    </th>
                    <th scope="col">Unidad</th>
                  </tr>
                </thead>
                <tbody>
                  {ficha.items.map((item, i) => (
                    <tr key={item.id ?? i}>
                      <td>
                        {aTitulo(item.descripcion) ||
                          "Descripción no publicada"}
                      </td>
                      <td className="num">{formatoCantidad(item.cantidad)}</td>
                      <td>{item.unidad ?? "No publicada"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="note">
              Las especificaciones completas y las bases están en los documentos
              del proceso en Guatecompras.
            </p>
          </section>

          <Parecidas
            parecidas={detalle.parecidas}
            meses={detalle.meses}
            analisis={
              detalle.parecidas === null ||
              comprador.unidadGcuc === null ||
              ficha.categoriaAprox === null
                ? null
                : {
                    href: `/analisis?${new URLSearchParams({
                      unidad: comprador.unidadGcuc,
                      rubro: ficha.categoriaAprox,
                    }).toString()}`,
                    texto: `Ver todas las compras de ${ficha.categoriaAprox.toLocaleLowerCase("es")} de ${unidad || "esta unidad"} en Análisis`,
                  }
            }
          />
        </div>

        <aside className="aside" aria-label="Contexto de la compra">
          <section className="sec" aria-labelledby="h-quien">
            <h2 className="t-sec" id="h-quien">
              Quién compra
            </h2>
            <dl className="kv">
              <dt>Entidad</dt>
              <dd>{aTitulo(comprador.nombre) || "No publicada"}</dd>
              <dt>Unidad</dt>
              <dd>{unidad || "No publicada"}</dd>
              <dt>Departamento</dt>
              <dd>{aDepartamento(comprador.departamento)}</dd>
              <dt>{numero}</dt>
              <dd>{ficha.nog}</dd>
            </dl>
            <p className="t-sm mut3">
              Datos publicados por la entidad. Radar no muestra nombres de
              funcionarios.
            </p>
          </section>
        </aside>
      </div>

      <div className="bar only-s">
        {abierta && ofertar !== null && (
          <a
            className="btn btn-pri"
            href={ofertar}
            target="_blank"
            rel="noopener"
          >
            Ofertar en Guatecompras
            <span className="sr"> (abre Guatecompras)</span>
          </a>
        )}
        {/* Bajo 400 px solo queda el ícono: «Ofertar» no se corta. */}
        <a
          className="btn btn-sec bar-wa"
          href={whatsapp}
          target="_blank"
          rel="noopener"
          aria-label="Compartir por WhatsApp"
        >
          <Icono nombre="chat" />
          <span className="bar-wa-tx">WhatsApp</span>
        </a>
      </div>
    </>
  );
}

/** Estados del OCDS de Guatecompras que ya no reciben ofertas, en femenino. */
const CERRADAS: Record<string, string> = {
  Adjudicado: "Adjudicada",
  "No adjudicado": "No adjudicada",
  Desierto: "Desierta",
  Prescindido: "Prescindida",
  Evaluación: "En evaluación",
  Cancelado: "Cancelada",
  Finalizado: "Finalizada",
};

/**
 * «Adjudicada · ya no recibe ofertas». «Vigente» sin más: si es vieja, el
 * aviso de abajo pide confirmarlo en Guatecompras.
 */
function textoEstado(estado: string | null): string {
  if (estado === null) {
    return "Estado no publicado";
  }
  if (estado === "Vigente") {
    return estado;
  }
  // Un estado nuevo también va en femenino: «Suspendido» → «Suspendida».
  const texto =
    CERRADAS[estado] ?? estado.replace(/^(\p{L}+[ai]d)o(?!\p{L})/u, "$1a");
  return `${texto} · ya no recibe ofertas`;
}

function Cierre({
  cierre,
  href,
}: {
  cierre: CierreOfertas;
  href: string | null;
}) {
  switch (cierre.tipo) {
    case "vigente":
      return (
        <>
          {href === null ? (
            "Consúltalo en Guatecompras"
          ) : (
            <a className="hit" href={href} target="_blank" rel="noopener">
              Consúltalo en Guatecompras
            </a>
          )}
          <span className="sub">
            Los datos abiertos no lo traen mientras está vigente.
          </span>
        </>
      );
    case "deducido":
      return fechaHoraCorta(cierre.fecha);
    case "no_aplica":
      return "Esta modalidad no tiene plazo de ofertas";
    case "sin_dato":
      return "No se pudo deducir de los datos abiertos";
    default: {
      const agotado: never = cierre;
      throw new Error(`Cierre no contemplado: ${String(agotado)}`);
    }
  }
}

function Plazo({ detalle }: { detalle: DetalleOportunidad }) {
  const estimacion = estimarPlazo(detalle.plazo);
  const { valor, detalle: sub } = textoPlazo(estimacion);
  const texto =
    estimacion.tipo === "mediana"
      ? `${reparto(detalle.plazo, estimacion)}. Estimado con ${estimacion.n} ${anteriores(detalle.ficha.modalidad)}.`
      : estimacion.tipo === "insuficiente"
        ? `${sub.charAt(0).toLocaleUpperCase("es")}${sub.slice(1)}.`
        : "Esta unidad no tiene compras anteriores de esta modalidad en los datos cargados.";
  return (
    <>
      {estimacion.tipo === "sin_datos" ? (
        <span className="mut3">{valor}</span>
      ) : (
        valor
      )}
      <span className="sub">{texto}</span>
    </>
  );
}

/** Sin «entre 4 y 4»: «Todas en 4 días» o «La mitad, en 4 días». */
function reparto(
  plazo: DetalleOportunidad["plazo"],
  estimacion: { desde: number; hasta: number },
): string {
  const dias = (n: number) => (n === 1 ? "1 día" : `${n} días`);
  if (plazo !== null && plazo.minimo === plazo.maximo) {
    return `Todas en ${dias(plazo.minimo)}`;
  }
  return estimacion.desde === estimacion.hasta
    ? `La mitad, en ${dias(estimacion.desde)}`
    : `La mitad, entre ${estimacion.desde} y ${estimacion.hasta}`;
}

/** «compras directas anteriores», «cotizaciones anteriores»… */
function anteriores(modalidad: string | null): string {
  const nombre = (modalidad ?? "").toLocaleLowerCase("es");
  if (nombre.startsWith("compra directa")) return "compras directas anteriores";
  if (nombre.startsWith("cotización")) return "cotizaciones anteriores";
  if (nombre.includes("licitación")) return "licitaciones anteriores";
  if (nombre.includes("subasta")) return "subastas anteriores";
  return "compras anteriores de esta modalidad";
}
