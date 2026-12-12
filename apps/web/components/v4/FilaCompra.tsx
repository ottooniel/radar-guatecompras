import {
  estimarPlazo,
  textoParecidas,
  textoPlazo,
} from "@radar-guatecompras/core/estimacion";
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
        : `${compra.productos} productos`;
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

export function Datos({
  compra,
  meses,
}: {
  compra: Pick<CompraAbierta, "plazo" | "parecidas">;
  meses: number;
}) {
  const estimacion = estimarPlazo(compra.plazo);
  const plazo = textoPlazo(estimacion);
  const plazoCorto = textoPlazo(estimacion, { corto: true });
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
          <span className="sub w-only">{plazo.detalle}</span>
          <span className="sub n-only">{plazoCorto.detalle}</span>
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
