import {
  AVISO_PRESENTACION,
  avisaPresentacion,
  textoCierre,
} from "@radar-guatecompras/core/cierre";
import type { Ficha } from "@radar-guatecompras/core/consultas";
import { DATO_PERSONAL_OCULTO } from "@radar-guatecompras/core/datos-personales";
import { estimarPlazo, textoPlazo } from "@radar-guatecompras/core/estimacion";
import {
  formatoCantidad,
  formatoEntero,
  urlGuatecompras,
} from "@radar-guatecompras/core/formato";
import { DEPARTAMENTOS, MUNICIPIOS } from "@radar-guatecompras/core/lugares";
import {
  DIAS_PUBLICACION_ABIERTA,
  MODALIDADES,
  MODALIDADES_CHICAS,
  modalidadCorta,
} from "@radar-guatecompras/core/modalidades";
import type { DetalleOportunidad } from "@radar-guatecompras/core/oportunidades";
import {
  aDepartamento,
  aNombre,
  aTitulo,
} from "@radar-guatecompras/core/titulo";
import Link from "next/link";
import { fechaHoraCorta } from "@/lib/fechas";
import { CopiarNog } from "./CopiarNog";
import { quienEnDos } from "@/lib/compras";
import { Guardar } from "./Guardar";
import { Icono } from "./iconos";
import { Parecidas } from "./Parecidas";
import { TituloColapsable } from "./TituloColapsable";

import { Migas } from "./Migas";
export function Detalle({
  detalle,
  volver,
  urlPagina,
  ahora,
  actualizacion,
  alertas = false,
}: {
  detalle: DetalleOportunidad;
  ahora: Date;
  /** Última carga correcta; `null` si no se sabe. */
  actualizacion: string | null;
  volver: { href: string; texto: string };
  /** URL absoluta de esta página, para compartir. */
  urlPagina: string;
  /** Alertas encendidas: ofrece recibir concursos como este. */
  alertas?: boolean;
}) {
  const { ficha, abierta, cerrada } = detalle;
  const cierre = textoCierre(ficha.cierrePublicado, ahora);
  const { comprador } = ficha;
  const titulo = aTitulo(ficha.titulo) || "Título no publicado";
  const numero: "NOG" | "NPG" = ficha.tipoNumero === "NPG" ? "NPG" : "NOG";
  // ponytail: no hay forma conocida de enlazar un NPG en Guatecompras; si
  // aparece, va en urlGuatecompras.
  const ofertar = numero === "NOG" ? urlGuatecompras(ficha.nog) : null;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(
    `${abierta ? "Concurso abierto" : "Concurso"} en Guatecompras, ${numero} ${ficha.nog}: ${titulo}. ${urlPagina}`,
  )}`;
  const { arriba, abajo } = quienEnDos({
    entidad: comprador.nombre,
    unidad: comprador.unidadNombre,
    departamento: comprador.departamento,
  });
  const porProducto = detalle.parecidas?.base === "producto";
  const analisis = porProducto
    ? `/analisis?${new URLSearchParams({
        q: paraBuscar(ficha.items[0]?.descripcion ?? ""),
      }).toString()}`
    : detalle.parecidas === null ||
        comprador.unidadGcuc === null ||
        ficha.categoriaAprox === null
      ? null
      : `/analisis?${new URLSearchParams({
          unidad: comprador.unidadGcuc,
          rubro: ficha.categoriaAprox,
        }).toString()}`;
  const unico = porProducto ? ficha.items[0] : undefined;
  const comoEste = alertas
    ? enlaceComoEste(
        ficha,
        `/oportunidades/${ficha.nog}${volver.href.replace(/^[^?]*/u, "")}`,
      )
    : null;
  const notaDep = notaDepartamento(
    comprador.nombre,
    comprador.unidadNombre,
    comprador.departamento,
  );
  return (
    <div className="concurso">
      <Migas vista="concurso" actual={numero + " " + ficha.nog} />
      {volver.href !== "/oportunidades" && (
        <Link className="back" href={volver.href}>
          <Icono nombre="left" />
          {volver.texto}
        </Link>
      )}

      <header className="hd">
        <div className="portada">
          <div className="identidad">
            <TituloColapsable titulo={titulo} />
            <p className="who">
              <span className="strong">{arriba}</span>
              {abajo !== null && (
                <>
                  {" · "}
                  <span className="mut">{abajo}</span>
                </>
              )}
            </p>
          </div>
          <div className="hd-acts">
            {ofertar !== null && (
              <a
                className="btn btn-pri"
                href={ofertar}
                target="_blank"
                rel="noopener"
              >
                <Icono nombre="external" />
                Ver en Guatecompras
              </a>
            )}
            <Guardar nog={ficha.nog} titulo={titulo} clase="btn btn-sec" />
            <a
              className="btn btn-gh"
              href={whatsapp}
              target="_blank"
              rel="noopener"
            >
              <Icono nombre="chat" />
              Compartir por WhatsApp
            </a>
          </div>
        </div>
        <div className="linea">
          <p
            className={
              abierta ? "st etiqueta-estado st-open" : "st etiqueta-estado"
            }
          >
            {abierta
              ? "Abierto, recibe ofertas"
              : cerrada
                ? cierre
                : textoEstado(ficha.estado)}
          </p>
          {cerrada ? (
            <p className="t-sm">
              Según los datos cargados{" "}
              {actualizacion === null
                ? "en Radar."
                : `el ${fechaHoraCorta(actualizacion)}`}{" "}
              Revisa en Guatecompras si hubo prórroga.
            </p>
          ) : (
            (abierta || ficha.cierrePublicado !== null) && (
              <p className="strong">{cierre}</p>
            )
          )}
          {abierta &&
            ficha.cierrePublicado !== null &&
            avisaPresentacion(ficha.modalidad) && (
              <p className="t-sm">{AVISO_PRESENTACION}</p>
            )}
          {detalle.vigenteVieja && (
            <p className="t-sm strong">
              Publicado hace más de {DIAS_PUBLICACION_ABIERTA} días: confirma en
              Guatecompras si todavía recibe ofertas.
            </p>
          )}
          <div className="nog">
            <span className="t-sm mut">{numero}</span>{" "}
            <span className="num strong">{ficha.nog}</span>
            <CopiarNog nog={ficha.nog} tipo={numero} corto />
          </div>
        </div>
      </header>
      <div className="dg">
        <div className="dg-main">
          <section className="sec" aria-labelledby="h-que">
            <h2 id="h-que">Qué se compra</h2>
            {ficha.items.length === 0 ? (
              <p className="mut">
                La entidad no publicó los productos en los datos abiertos.
              </p>
            ) : (
              <Productos items={ficha.items} />
            )}
            <p className="t-sm mut">
              Especificaciones y bases: en Guatecompras.
            </p>
          </section>

          <Parecidas
            plazo={
              <dl className="pares">
                <dt>Tiempo para ofertar en esta unidad</dt>
                <dd>
                  <Plazo detalle={detalle} />
                </dd>
              </dl>
            }
            datos={
              <>
                <dl className="pares">
                  <dt>Entidad</dt>
                  <dd>{aNombre(comprador.nombre) || "No publicada"}</dd>
                  <dt>Unidad compradora</dt>
                  <dd>{aNombre(comprador.unidadNombre) || "No publicada"}</dd>
                  <dt>Rubro</dt>
                  <dd>
                    {ficha.categoriaAprox ?? "Sin datos suficientes"}
                    <span className="sub">
                      Estimado por Radar. No es la categoría oficial.
                    </span>
                  </dd>
                  <dt>Modalidad</dt>
                  <dd>{modalidadConArticulo(ficha.modalidad)}</dd>
                </dl>
                <Link className="hit" href={`/analisis/proceso/${ficha.nog}`}>
                  Ver ficha en Análisis
                </Link>
              </>
            }
            parecidas={detalle.parecidas}
            meses={detalle.meses}
            analisis={analisis}
            producto={unico}
            variosProductos={ficha.items.length > 1}
            pocasOfertas={detalle.pocasOfertas}
          />
        </div>

        <aside className="side" aria-labelledby="h-datos">
          <section className="propiedades">
            <h2 id="h-datos">Propiedades</h2>
            <dl>
              <div>
                <dt>Estado</dt>
                <dd>
                  {abierta
                    ? "Abierto"
                    : cerrada
                      ? "Cerrado"
                      : textoEstado(ficha.estado)}
                </dd>
              </div>
              <div>
                <dt>Cierre de ofertas</dt>
                <dd>
                  <Cierre
                    ficha={ficha}
                    href={ofertar}
                    actualizacion={actualizacion}
                    cerrada={cerrada}
                  />
                </dd>
              </div>
              <div>
                <dt>Publicado</dt>
                <dd className="num">
                  {ficha.fechaPublicacion === null
                    ? "Fecha no publicada"
                    : fechaHoraCorta(ficha.fechaPublicacion)}
                </dd>
              </div>
              <div>
                <dt>Modalidad</dt>
                <dd>{modalidadConArticulo(ficha.modalidad)}</dd>
              </div>
              <div>
                <dt>Departamento</dt>
                <dd>
                  {aDepartamento(comprador.departamento)}
                  {notaDep !== null && (
                    <span className="dep-nota">{notaDep}</span>
                  )}
                </dd>
              </div>
              <div>
                <dt>{numero}</dt>
                <dd>{ficha.nog}</dd>
              </div>
            </dl>
            <p className="xs mut">
              Datos publicados por la entidad. Radar no muestra nombres de
              funcionarios.
            </p>
          </section>
          {abierta && ofertar !== null && (
            <section className="sec antes tarjeta" aria-labelledby="h-antes">
              <h2 id="h-antes">Antes de ofertar</h2>
              <ul>
                <li>
                  Lee las bases y los anexos en Guatecompras. Radar no los lee.
                </li>
                <li>
                  Confirma la fecha y la hora de cierre, y el lugar de entrega.
                </li>
                <li>
                  Revisa que puedas ofertar en Guatecompras: usuario activo e
                  inscripción vigente en el RGAE.
                </li>
              </ul>
              <p className="t-sm mut">
                Es una guía de Radar. Los requisitos completos están en las
                bases.{" "}
                <a
                  className="hit"
                  href={ofertar}
                  target="_blank"
                  rel="noopener"
                >
                  Ver el concurso en Guatecompras
                </a>
              </p>
            </section>
          )}
          {comoEste !== null && (
            <p className="como">
              <Link href={comoEste}>
                Recibir concursos como este por correo
              </Link>
            </p>
          )}
        </aside>
      </div>

      <div className="bar only-s">
        <Guardar
          nog={ficha.nog}
          titulo={titulo}
          clase="btn btn-sec btn-ic"
          soloIcono
        />
        <a
          className="btn btn-sec btn-ic"
          href={whatsapp}
          target="_blank"
          rel="noopener"
          aria-label="Compartir por WhatsApp"
        >
          <Icono nombre="chat" />
        </a>
        {abierta && ofertar !== null && (
          <a
            className="btn btn-pri"
            href={ofertar}
            target="_blank"
            rel="noopener"
          >
            <Icono nombre="external" />
            Ofertar<span className="angosto"> en Guatecompras</span>
            <span className="sr"> (abre Guatecompras)</span>
          </a>
        )}
      </div>
    </div>
  );
}

/**
 * La descripción como búsqueda de Análisis, que admite 200 caracteres y donde
 * las comillas y el guion al inicio de una palabra son operadores.
 */
function paraBuscar(descripcion: string): string {
  return descripcion
    .replaceAll(DATO_PERSONAL_OCULTO, " ")
    .replace(/"|(?<![\p{L}\p{N}])-+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .replace(/^(.{0,200})(?:\s.*)?$/u, "$1")
    .slice(0, 200);
}

function planoLugar(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");
}

function escaparRe(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function tienePalabra(texto: string, frase: string): boolean {
  return new RegExp(`(?<!\\p{L})${escaparRe(frase)}(?!\\p{L})`, "u").test(
    texto,
  );
}

/** Municipios cuyo nombre contiene un departamento y no son la cabecera. */
const MUNICIPIOS_CON_DEPARTAMENTO = [...MUNICIPIOS]
  .filter((municipio) => {
    const plano = planoLugar(municipio);
    return DEPARTAMENTOS.some((departamento) => {
      const depto = planoLugar(departamento);
      return plano !== depto && tienePalabra(plano, depto);
    });
  })
  .sort((a, b) => b.length - a.length);

function departamentosEn(texto: string): string[] {
  let plano = planoLugar(texto);
  for (const municipio of MUNICIPIOS_CON_DEPARTAMENTO) {
    plano = plano.replace(
      new RegExp(
        `(?<!\\p{L})${escaparRe(planoLugar(municipio))}(?!\\p{L})`,
        "gu",
      ),
      " ",
    );
  }
  return DEPARTAMENTOS.filter((departamento) =>
    tienePalabra(plano, planoLugar(departamento)),
  );
}

function otrosDepartamentos(texto: string, publicado: string): string[] {
  return departamentosEn(texto).filter((d) => d !== publicado);
}

/** Si el nombre de la entidad o de la unidad nombra otro departamento. */
export function notaDepartamento(
  entidad: string | null,
  unidad: string | null,
  departamento: string | null,
): string | null {
  const publicado = aDepartamento(departamento);
  if (publicado === "No publicado") {
    return null;
  }
  const enEntidad = otrosDepartamentos(aNombre(entidad), publicado);
  const enUnidad = otrosDepartamentos(aNombre(unidad), publicado);
  const otros = enEntidad.length > 0 ? enEntidad : enUnidad;
  if (otros.length === 0) {
    return null;
  }
  const nombres = new Intl.ListFormat("es-GT", { type: "conjunction" }).format(
    otros,
  );
  return `El departamento publicado es ${publicado}; el nombre menciona ${nombres}.`;
}

/** Suma la modalidad del concurso si la alerta nueva no la incluiría. */
function enlaceComoEste(ficha: Ficha, desde: string): string | null {
  const { unidadGcuc } = ficha.comprador;
  if (unidadGcuc === null) {
    return null;
  }
  const search = new URLSearchParams({ unidad: unidadGcuc });
  if (ficha.categoriaAprox !== null) {
    search.set("rubro", ficha.categoriaAprox);
  }
  const corto = modalidadCorta(ficha.modalidad);
  const valor = MODALIDADES.find((m) => m.corto === corto)?.valor;
  if (valor !== undefined && !MODALIDADES_CHICAS.includes(valor)) {
    for (const modalidad of [...MODALIDADES_CHICAS, valor]) {
      search.append("modalidad", modalidad);
    }
  }
  search.set("desde", desde);
  return `/oportunidades/alerta?${search}`;
}

/** «Cotización (Art. 38 LCE)», como en el diseño: con el artículo de la ley. */
function modalidadConArticulo(modalidad: string | null): string {
  if (modalidad === null || modalidad.trim() === "") {
    return "Modalidad no publicada";
  }
  return aTitulo(modalidad).replace(/\(art\. ?/iu, "(Art. ");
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
  ficha: { cierre, cierrePublicado },
  href,
  actualizacion,
  cerrada,
}: {
  ficha: Ficha;
  href: string | null;
  actualizacion: string | null;
  /** Su cierre publicado ya pasó: sin invitar a ofertar. */
  cerrada: boolean;
}) {
  switch (cierre.tipo) {
    case "vigente":
      return (
        <>
          {cierrePublicado !== null && (
            <span className="num">{fechaHoraCorta(cierrePublicado)}</span>
          )}
          {cierrePublicado !== null && <br />}
          {href === null ? (
            "Consúltalo en Guatecompras"
          ) : (
            <a className="hit" href={href} target="_blank" rel="noopener">
              Ver en Guatecompras
            </a>
          )}
          <span className="sub">
            {cierrePublicado === null
              ? "Los datos abiertos no traen la fecha de cierre de este concurso."
              : `Fecha publicada en los datos abiertos${
                  // La hora ya termina en punto: «2:17 a. m.».
                  actualizacion === null
                    ? "."
                    : `, cargados el ${fechaHoraCorta(actualizacion)}`
                }${cerrada ? "" : " Puede cambiar: confírmala en Guatecompras antes de ofertar."}`}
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
  const { plazo } = detalle;
  const estimacion = estimarPlazo(plazo);
  const dias = (n: number) => (n === 1 ? "1 día" : `${formatoEntero(n)} días`);
  if (estimacion.tipo === "mediana") {
    const { valor } = textoPlazo(estimacion);
    return (
      <>
        {valor}
        <span className="sub">{`${reparto(plazo, estimacion)}.`}</span>
      </>
    );
  }
  if (estimacion.tipo === "insuficiente" && plazo !== null) {
    const rango =
      plazo.minimo === plazo.maximo
        ? dias(plazo.minimo)
        : `de ${formatoEntero(plazo.minimo)} a ${dias(plazo.maximo)}`;
    return (
      <>
        Pocas compras para estimar
        <span className="sub">
          {plazo.n === 1
            ? `1 compra anterior: ${rango}.`
            : `${formatoEntero(plazo.n)} compras anteriores: ${rango}.`}
        </span>
      </>
    );
  }
  return (
    <>
      Sin compras anteriores
      <span className="sub">
        Esta unidad no tiene compras anteriores de esta modalidad en los datos
        cargados.
      </span>
    </>
  );
}

/** Sin «entre 4 y 4»: «Todas en 4 días» o «Por lo general, 4 días». */
function reparto(
  plazo: DetalleOportunidad["plazo"],
  estimacion: { desde: number; hasta: number },
): string {
  const dias = (n: number) => (n === 1 ? "1 día" : `${n} días`);
  if (plazo !== null && plazo.minimo === plazo.maximo) {
    return `Todas en ${dias(plazo.minimo)}`;
  }
  return estimacion.desde === estimacion.hasta
    ? `Por lo general, ${dias(estimacion.desde)}`
    : `Por lo general, entre ${estimacion.desde} y ${estimacion.hasta}`;
}

const PRODUCTOS_VISIBLES = 5;

function Productos({ items }: { items: Ficha["items"] }) {
  const restantes = items.length - PRODUCTOS_VISIBLES;
  return (
    <>
      <TablaProductos
        items={items.slice(0, PRODUCTOS_VISIBLES)}
        titulo="Productos de este concurso"
      />
      {restantes > 0 && (
        <details className="otros-productos">
          <summary>
            {restantes === 1
              ? "Ver el otro producto"
              : `Ver los otros ${formatoEntero(restantes)} productos`}
          </summary>
          <TablaProductos
            items={items.slice(PRODUCTOS_VISIBLES)}
            titulo="Otros productos de este concurso"
          />
        </details>
      )}
    </>
  );
}

function TablaProductos({
  items,
  titulo,
}: {
  items: Ficha["items"];
  titulo: string;
}) {
  return (
    <table className="tbl prod">
      <caption className="sr">{titulo}</caption>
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
        {items.map((item, i) => (
          <tr key={item.id ?? i}>
            <td>{aTitulo(item.descripcion) || "Descripción no publicada"}</td>
            <td className="r num">{formatoCantidad(item.cantidad)}</td>
            <td>{item.unidad ?? "No publicada"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
