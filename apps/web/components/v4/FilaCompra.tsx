import { textoCierre } from "@radar-guatecompras/core/cierre";
import {
  MINIMO_PARA_MEDIANA,
  type Parecidas,
} from "@radar-guatecompras/core/estimacion";
import {
  formatoEntero,
  formatoMontoRedondeado,
} from "@radar-guatecompras/core/formato";
import { modalidadCorta } from "@radar-guatecompras/core/modalidades";
import type { CompraAbierta } from "@radar-guatecompras/core/oportunidades";
import {
  aDepartamento,
  aNombre,
  aTitulo,
  conDepartamento,
  modalidadSinArticulo,
} from "@radar-guatecompras/core/titulo";
import Link from "next/link";
import type { ReactNode } from "react";
import { textoPublicada } from "@/lib/fechas";
import {
  altoRegla,
  dominioRegla,
  LIMITE,
  mitadDe,
  topeTexto,
  type Dominio,
} from "@/lib/graficas";
import { GraficaPlot } from "./GraficaPlot";
import { Guardar } from "./Guardar";
import { enPeriodo } from "./Parecidas";
import { Pendiente } from "./Pendiente";

/**
 * Un concurso de la bandeja (Bandeja62.dc.html). Solo lo que distingue una
 * fila de otra: título, unidad y entidad, modalidad, cierre, NOG, fecha y monto
 * típico. La explicación del monto va una vez, al final de la lista.
 */
export function FilaCompra({
  compra,
  meses,
  ahora,
  volver = "",
  pie,
  escala,
}: {
  compra: CompraAbierta;
  meses: number;
  ahora: Date;
  /** Escala común de los montos de la página; sin ella, la propia. */
  escala?: Dominio;
  /** Búsqueda de la bandeja, para que el detalle vuelva a ella. */
  volver?: string;
  /** Bajo la compra: «¿Te sirve?» en la bandeja de una alerta. */
  pie?: ReactNode;
}) {
  const titulo = aTitulo(compra.titulo) || "Título no publicado";
  // El detalle consulta si el NOG existe antes del esqueleto: sin esto, en
  // arranque en frío el clic no mostraba nada.
  const zona = `compra-${compra.nog}`;
  const { arriba, abajo } = quienEnDos(compra);
  return (
    <li className="it" id={zona}>
      <div className="it-main">
        <h3 className="it-t">
          <Link
            href={`/oportunidades/${compra.nog}${volver === "" ? "" : `?${volver}`}`}
            prefetch={false}
          >
            {titulo}
            <Pendiente zona={zona} />
          </Link>
        </h3>
        <p className="it-q">
          {arriba}
          {abajo !== null && (
            <>
              <br />
              <span className="mut">{abajo}</span>
            </>
          )}
        </p>
        <p className="it-meta">
          <span>{modalidadDe(compra)}</span>
          <span className="strong">
            {textoCierre(compra.cierrePublicado, ahora)}
          </span>
          <span>
            NOG <span className="num">{compra.nog}</span>
          </span>
          <span>
            {compra.nueva ? "Nuevo, " : ""}
            {publicado(compra.fechaPublicacion, ahora, compra.nueva)}
          </span>
          {compra.pocasOfertas !== null && (
            <span>Suele recibir pocas ofertas</span>
          )}
        </p>
        {pie}
      </div>
      <div className="it-dat">
        <MontoTipico
          parecidas={compra.parecidas}
          meses={meses}
          escala={escala}
        />
      </div>
      <div className="it-sv">
        <Guardar
          nog={compra.nog}
          titulo={titulo}
          clase="btn btn-gh btn-ic"
          soloIcono
        />
      </div>
    </li>
  );
}

/** El nombre corto, el mismo del filtro de la bandeja. */
export function modalidadDe(compra: Pick<CompraAbierta, "modalidad">): string {
  return (
    modalidadCorta(compra.modalidad) ?? modalidadSinArticulo(compra.modalidad)
  );
}

/** «Publicado el 27 nov», «publicado hoy, 8:12 a. m.» tras «Nuevo, ». */
function publicado(
  iso: string | null,
  ahora: Date,
  minuscula: boolean,
): string {
  const texto = textoPublicada(iso, ahora).replace(/^Publicada/u, "Publicado");
  return minuscula
    ? texto.charAt(0).toLocaleLowerCase("es") + texto.slice(1)
    : texto;
}

/**
 * Monto típico de las compras parecidas en la fila: con 5 o más, la regla
 * chica de Plot (banda de la mitad, mediana y límite, sin puntos); con menos,
 * en palabras. La bandeja pasa la escala común de la página; sin ella (Inicio
 * o una fila que no cabe) la fila usa la suya.
 */
export function MontoTipico({
  parecidas,
  meses,
  ejemplo = false,
  escala,
}: {
  parecidas: Parecidas | null;
  meses: number;
  /** Inicio: la regla grande, con marcas de eje y el número de compras. */
  ejemplo?: boolean;
  /** Escala común de la página (bandeja). */
  escala?: Dominio;
}) {
  if (parecidas === null) {
    return (
      <p className="falta">
        <b>Sin datos para comparar</b>
      </p>
    );
  }
  if (parecidas.n === 0) {
    return (
      <p className="falta">
        <b>Sin compras parecidas</b>
        Ninguna {enPeriodo(meses)}.
      </p>
    );
  }
  const q = (valor: string | null) =>
    formatoMontoRedondeado(valor) ?? "monto no publicado";
  const datos = mitadDe(parecidas);
  if (parecidas.n < MINIMO_PARA_MEDIANA || datos === null) {
    return (
      <p className="falta">
        <b>Pocas compras para estimar</b>
        {parecidas.n === 1
          ? `1 compra parecida, por ${q(parecidas.minimo)}.`
          : `${formatoEntero(parecidas.n)} compras parecidas, de ${q(parecidas.minimo)} a ${q(parecidas.maximo)}.`}
      </p>
    );
  }
  const porProducto = parecidas.base === "producto";
  const mitad =
    q(parecidas.p25) === q(parecidas.p75)
      ? q(parecidas.p25)
      : `${q(parecidas.p25)} a ${q(parecidas.p75)}`;
  const dominio = escala ?? dominioRegla([datos]);
  const limite = `la línea punteada es el límite de compra directa, ${q(String(LIMITE))}`;
  // Sin la escala común (y sin eje, en la bandeja), los extremos en palabras.
  const propia =
    escala === undefined && !ejemplo
      ? ` Escala propia: de Q0 a ${topeTexto(dominio.hasta)}.`
      : "";
  return (
    <div className={ejemplo ? "cifra" : "cifra chico"}>
      <div className="cab">
        <span className="et">
          {ejemplo
            ? `Monto típico, ${formatoEntero(parecidas.n)} compras ${porProducto ? "con la misma descripción" : "de la unidad y el rubro"}`
            : porProducto
              ? "Mediana · misma descripción"
              : "Mediana · unidad y rubro"}
        </span>
        <span className="val num">{q(parecidas.mediana)}</span>
      </div>
      <GraficaPlot
        spec={{
          tipo: "regla",
          dominio,
          mitad: datos,
          eje: ejemplo,
          propia: escala === undefined && !ejemplo,
        }}
        etiqueta={`Monto típico de compras ${porProducto ? "con la misma descripción" : "de la misma unidad y rubro"}: mediana ${q(parecidas.mediana)}; la mitad entre ${q(parecidas.p25)} y ${q(parecidas.p75)}${dominio.limite === null ? "" : `; ${limite}`}.`}
        alto={altoRegla(ejemplo)}
      />
      <p className="lee">
        {ejemplo
          ? `La mitad quedó ${mitad.includes(" a ") ? `entre ${mitad.replace(" a ", " y ")}` : `en ${mitad}`}.${dominio.limite === null ? "" : ` ${limite.charAt(0).toLocaleUpperCase("es")}${limite.slice(1)}.`}`
          : `La mitad de ${formatoEntero(parecidas.n)} compras: ${mitad}.${propia}`}
      </p>
    </div>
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
  const { arriba, abajo } = quienEnDos(compra);
  // «Publicado el 16 nov» → «publicados el 16 nov»: la hora es de uno solo.
  const cuando = textoPublicada(compra.fechaPublicacion, ahora)
    .replace(/,.*$/u, "")
    .replace(/^Publicada/u, "publicados");
  return (
    <li className="grp" id={`compra-${compra.nog}`}>
      <div className="grp-h">
        <span className="grp-n num" aria-hidden="true">
          {/* La fila muestra uno; la insignia cuenta los demás. */}+
          {formatoEntero(compra.casiIguales - 1)}
        </span>
        <div>
          <h3 className="t-row strong">{n} concursos casi iguales</h3>
          <p className="t-sm">
            {arriba}
            {abajo === null ? "" : `, ${abajo}`}
          </p>
          <p className="t-sm mut grp-desc">
            {titulo}, {cuando}. Mismo título salvo el número.
          </p>
          <p className="it-meta">
            <span>
              {compra.modalidadesDistintas
                ? "Varias modalidades"
                : modalidadDe(compra)}
            </span>
            <span className="strong">{cierreDeGrupo(compra, ahora)}</span>
          </p>
        </div>
      </div>
      <Link className="btn btn-sec" href={href} prefetch={false}>
        Ver los {n}
        <Pendiente zona="panel-compras" />
      </Link>
    </li>
  );
}

/** «Cierran mañana, 8:00 a. m.» o, si no es a la vez, «El primero cierra…». */
function cierreDeGrupo(compra: CompraAbierta, ahora: Date): string {
  return textoCierre(compra.cierrePublicado, ahora).replace(
    /^Cierra(?= )/u,
    compra.cierresDistintos ? "El primero cierra" : "Cierran",
  );
}

/**
 * v6.2: la unidad arriba y la entidad abajo, con el departamento si el
 * nombre no lo trae. Sin unidad (o igual a la entidad), una sola línea.
 */
export function quienEnDos(
  compra: Pick<CompraAbierta, "entidad" | "unidad" | "departamento">,
): { arriba: string; abajo: string | null } {
  const entidad = aNombre(compra.entidad);
  const unidad = aNombre(compra.unidad);
  const departamento = aDepartamento(compra.departamento);
  const conLugar = (texto: string) =>
    departamento === "No publicado"
      ? texto
      : conDepartamento(texto, departamento);
  if (unidad === "" || unidad === entidad) {
    return { arriba: conLugar(entidad || "Entidad no publicada"), abajo: null };
  }
  if (entidad === "") {
    return { arriba: unidad, abajo: conLugar("Entidad no publicada") };
  }
  // «Municipalidad de Mixco» bajo «DMP Mixco»: el lugar va una vez.
  const abajo = conLugar(entidad);
  return {
    arriba: unidad,
    abajo:
      conDepartamento(unidad, departamento) === unidad &&
      departamento !== "No publicado"
        ? entidad
        : abajo,
  };
}

export function quien(
  compra: Pick<CompraAbierta, "entidad" | "unidad" | "departamento">,
): string {
  const partes = [aNombre(compra.entidad), aNombre(compra.unidad)].filter(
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
