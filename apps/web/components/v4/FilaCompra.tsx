import { textoCierre } from "@radar-guatecompras/core/cierre";
import {
  MINIMO_PARA_MEDIANA,
  type Parecidas,
} from "@radar-guatecompras/core/estimacion";
import {
  formatoEntero,
  formatoMontoRedondeado,
} from "@radar-guatecompras/core/formato";
import type { CompraAbierta } from "@radar-guatecompras/core/oportunidades";
import { aTitulo } from "@radar-guatecompras/core/titulo";
import { modalidadDe, quienEnDos } from "@/lib/compras";
import Link from "next/link";
import type { ReactNode } from "react";
import { textoPublicada } from "@/lib/fechas";
import {
  altoRegla,
  dominioRegla,
  LIMITE,
  mitadDe,
  type Dominio,
} from "@/lib/graficas";
import { GraficaPlot } from "./GraficaPlot";
import { Guardar } from "./Guardar";
import { enPeriodo } from "@/lib/parecidas";
import { PasarFoco, Pendiente } from "./Pendiente";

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
  enGuardados = false,
}: {
  compra: CompraAbierta;
  meses: number;
  ahora: Date;
  /** Búsqueda de la bandeja, para que el detalle vuelva a ella. */
  volver?: string;
  /** Bajo la compra: «¿Te sirve?» en la bandeja de una alerta. */
  pie?: ReactNode;
  /** En la pestaña «Guardados»: al quitarla, la fila se va. */
  enGuardados?: boolean;
}) {
  const titulo = aTitulo(compra.titulo) || "Título no publicado";
  // El detalle consulta si el NOG existe antes del esqueleto: sin esto, en
  // arranque en frío el clic no mostraba nada.
  const cierre = compra.cierrePublicado
    ? textoCierre(compra.cierrePublicado, ahora)
    : "Consúltalo en Guatecompras";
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
        {/* En celular las dos líneas se juntan: la modalidad sigue al NOG. */}
        <div className="it-pie">
          <p className="it-meta">
            <span className="nog">
              NOG <span className="num">{compra.nog}</span>
              <span className="sep"> ·</span>
            </span>{" "}
            <span className="pub">
              {compra.nueva ? "Nuevo, " : ""}
              {publicado(compra.fechaPublicacion, ahora, compra.nueva)}
            </span>
          </p>
          <p className="etiquetas">
            <span className="mod">{modalidadDe(compra)}</span>
            {compra.cierrePublicado &&
              /^Cierra (hoy|mañana),/u.test(cierre) && (
                <span className="proximo">{cierre.split(",")[0]}</span>
              )}
            {compra.pocasOfertas !== null && (
              <span>Suele recibir pocas ofertas</span>
            )}
          </p>
        </div>
        {pie}
      </div>
      <div className="it-dat">
        <span className="rotulo">Monto típico</span>
        <MontoTipico parecidas={compra.parecidas} meses={meses} />
      </div>
      <div className="cierre">
        <span className="rotulo">Cierre de ofertas</span>
        <strong>{horaUnida(cierre)}</strong>
      </div>
      <div className="it-sv">
        <Guardar
          nog={compra.nog}
          titulo={titulo}
          clase="btn btn-gh btn-ic"
          soloIcono
          enGuardados={enGuardados}
        />
      </div>
    </li>
  );
}

function horaUnida(texto: string) {
  return texto.replace(/\d{1,2}:\d{2}\s+[ap]\.\s*m\./gu, (hora) =>
    hora.replace(/\s+/gu, "\u00a0"),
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

/** Inicio conserva la gráfica grande. La bandeja expresa el rango en texto. */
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
        <b>Pocas compras</b>
        {parecidas.n === 1
          ? `1 compra parecida, por ${q(parecidas.minimo)}.`
          : `${formatoEntero(parecidas.n)} compras parecidas, de ${q(parecidas.minimo)} a ${q(parecidas.maximo)}.`}{" "}
        Misma unidad y rubro.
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
  if (!ejemplo)
    return (
      <div className="monto">
        <b>{q(parecidas.mediana)}</b>
        <p>
          La mitad de {formatoEntero(parecidas.n)} compras: {mitad}.
        </p>
        <p>Mediana · {porProducto ? "misma descripción" : "unidad y rubro"}</p>
      </div>
    );
  return (
    <div className="cifra">
      <div className="cab">
        <span className="et">
          {`Monto típico, ${formatoEntero(parecidas.n)} compras ${porProducto ? "con la misma descripción" : "de la unidad y el rubro"}`}
        </span>
        <span className="val num">{q(parecidas.mediana)}</span>
      </div>
      <GraficaPlot
        spec={{
          tipo: "regla",
          dominio,
          mitad: datos,
          eje: ejemplo,
          propia: false,
        }}
        etiqueta={`Monto típico de compras ${porProducto ? "con la misma descripción" : "de la misma unidad y rubro"}: mediana ${q(parecidas.mediana)}; la mitad entre ${q(parecidas.p25)} y ${q(parecidas.p75)}${dominio.limite === null ? "" : `; ${limite}`}.`}
        alto={altoRegla(ejemplo)}
      />
      <p className="lee">
        {`La mitad quedó ${mitad.includes(" a ") ? `entre ${mitad.replace(" a ", " y ")}` : `en ${mitad}`}.${dominio.limite === null ? "" : ` ${limite.charAt(0).toLocaleUpperCase("es")}${limite.slice(1)}.`}`}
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
            <span className="strong">
              {horaUnida(cierreDeGrupo(compra, ahora))}
            </span>
          </p>
        </div>
      </div>
      <Link className="btn btn-sec" href={href} prefetch={false}>
        Ver los {n}
        <Pendiente zona="panel-compras" />
        <PasarFoco />
      </Link>
    </li>
  );
}

/** «Cierran mañana, 8:00 a. m.» o, si no es a la vez, «El primero cierra…». */
function cierreDeGrupo(compra: CompraAbierta, ahora: Date): string {
  if (!compra.cierrePublicado) return "Consúltalo en Guatecompras";
  return textoCierre(compra.cierrePublicado, ahora).replace(
    /^Cierra(?= )/u,
    compra.cierresDistintos ? "El primero cierra" : "Cierran",
  );
}
