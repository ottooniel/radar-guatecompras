import {
  estimarPlazo,
  textoParecidas,
  textoPlazo,
} from "@radar-guatecompras/core/estimacion";
import { formatoEntero } from "@radar-guatecompras/core/formato";
import type { CompraAbierta } from "@radar-guatecompras/core/oportunidades";
import {
  aDepartamento,
  aTitulo,
  conDepartamento,
} from "@radar-guatecompras/core/titulo";
import Link from "next/link";
import type { ReactNode } from "react";
import { textoPublicada } from "@/lib/fechas";
import { Guardar } from "./Guardar";
import { Pendiente } from "./Pendiente";

/** Una compra de la bandeja (O1). `w-only` y `n-only`: ancha y celular. */
export function FilaCompra({
  compra,
  meses,
  ahora,
  volver = "",
  pie,
}: {
  compra: CompraAbierta;
  meses: number;
  ahora: Date;
  /** Búsqueda de la bandeja, para que el detalle vuelva a ella. */
  volver?: string;
  /** Bajo la compra: «¿Te sirve?» en la bandeja de una alerta. */
  pie?: ReactNode;
}) {
  const titulo = aTitulo(compra.titulo) || "Título no publicado";
  const modalidad = modalidadSinArticulo(compra.modalidad);
  const productos =
    compra.productos === 0
      ? "Productos no publicados"
      : compra.productos === 1
        ? "1 producto"
        : `${formatoEntero(compra.productos)} productos`;
  // Espacios duros como en el diseño: el separador no queda al inicio de línea.
  const meta = (texto: string) =>
    [texto, productos, `NOG\u00a0${compra.nog}`].join("\u00a0· ");
  // El detalle consulta si el NOG existe antes del esqueleto: sin esto, en
  // arranque en frío el clic no mostraba nada.
  const zona = `compra-${compra.nog}`;
  return (
    <li className="it" id={zona}>
      <div className="it-main">
        <div className="it-top">
          <p className="it-when num">
            {compra.nueva && <span className="new">Nueva · </span>}
            {textoPublicada(compra.fechaPublicacion, ahora)}
          </p>
          <Guardar nog={compra.nog} titulo={titulo} />
        </div>
        <h3 className="t-row it-t">
          <Link
            href={`/oportunidades/${compra.nog}${volver === "" ? "" : `?${volver}`}`}
            prefetch={false}
          >
            {titulo}
            <Pendiente zona={zona} />
          </Link>
        </h3>
        <p className="it-q">{quien(compra)}</p>
        <p className="it-meta num">
          <span className="w-only">{meta(modalidad)}</span>
          <span className="n-only">
            {meta(modalidad.replace(/ con oferta electrónica$/i, ""))}
          </span>
        </p>
        {compra.coincide.length > 0 && (
          <p className="it-match">
            Coincide con <b>{compra.coincide.join(", ")}</b>
          </p>
        )}
        {pie}
      </div>
      <Datos compra={compra} meses={meses} />
    </li>
  );
}

/**
 * v4.2: varias compras casi iguales (misma unidad, mismo día, mismo título
 * salvo el número) en una fila; «Ver las N» muestra solo esas.
 */
export function FilaGrupo({
  compra,
  ahora,
  href,
}: {
  compra: CompraAbierta;
  ahora: Date;
  href: string;
}) {
  const n = formatoEntero(compra.casiIguales);
  const titulo = aTitulo(compra.titulo) || "Título no publicado";
  // «Publicada hoy, 8:12 a. m.» → «publicadas hoy»: la hora es de una sola.
  const cuando = textoPublicada(compra.fechaPublicacion, ahora)
    .replace(/,.*$/u, "")
    .replace(/^Publicada/u, "publicadas");
  return (
    <li className="grp" id={`compra-${compra.nog}`}>
      <div className="grp-h">
        <span className="grp-n num" aria-hidden="true">
          {/* La fila muestra una; la insignia cuenta las demás. */}+
          {formatoEntero(compra.casiIguales - 1)}
        </span>
        <div>
          <h3 className="t-row strong">
            {n} compras casi iguales · {quien(compra)}
          </h3>
          <p className="t-sm mut">
            {titulo}, {cuando}. Mismo título salvo el número.
          </p>
        </div>
      </div>
      <Link className="btn btn-sec" href={href} prefetch={false}>
        Ver las {n}
      </Link>
    </li>
  );
}

export function Datos({
  compra,
  meses,
}: {
  compra: Pick<CompraAbierta, "plazo" | "parecidas">;
  meses: number;
}) {
  const estimacion = estimarPlazo(compra.plazo);
  const plazo = textoPlazo(estimacion);
  const parecidas = textoParecidas(compra.parecidas, { meses });
  const parecidasCorto = textoParecidas(compra.parecidas, {
    meses,
    corto: true,
  });
  return (
    <dl className="it-facts">
      <div>
        <dt>Plazo habitual</dt>
        <dd>
          {estimacion.tipo === "sin_datos" ? (
            <span className="mut3">{plazo.valor}</span>
          ) : (
            plazo.valor
          )}
          <span className="sub">{plazo.detalle}</span>
        </dd>
      </div>
      <div>
        <dt>
          <span className="w-only">Compras parecidas aquí</span>
          <span className="n-only">Parecidas aquí</span>
        </dt>
        <dd>
          <span className="w-only">{parecidas.valor}</span>
          <span className="n-only">{parecidasCorto.valor}</span>
          <span className="sub">{parecidas.detalle}</span>
        </dd>
      </div>
    </dl>
  );
}

/** «Compra directa con oferta electrónica», sin el artículo de la ley. */
export function modalidadSinArticulo(modalidad: string | null): string {
  return (
    aTitulo(modalidad?.replace(/\s*\(.*$/su, "")) || "Modalidad no publicada"
  );
}

export function quien(
  compra: Pick<CompraAbierta, "entidad" | "unidad" | "departamento">,
): string {
  const partes = [aTitulo(compra.entidad), aTitulo(compra.unidad)].filter(
    (parte, i, todas) => parte !== "" && todas.indexOf(parte) === i,
  );
  const texto = partes.join(" · ");
  const departamento = aDepartamento(compra.departamento);
  if (departamento === "No publicado") {
    partes.push("Departamento no publicado");
  } else if (conDepartamento(texto, departamento) !== texto) {
    partes.push(departamento);
  }
  return partes.join(" · ");
}
