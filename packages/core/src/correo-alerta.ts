/**
 * El correo de una alerta: uno por destinatario, porque los enlaces son suyos.
 * Tablas y estilos en línea, sin <style>, imágenes ni seguimiento (Gmail,
 * Outlook y el correo del iPhone). Colores de tokens.css.
 */
import { PROMESAS } from "./alerta-borrador";
import { enlaceDeAlerta, type Alerta } from "./alertas";
import { escapar, type Correo } from "./correo";
import { estimarPlazo, textoPlazo, type Plazo } from "./estimacion";
import { formatoEntero } from "./formato";
import { aTitulo, modalidadSinArticulo } from "./titulo";
import { firmar } from "./tokens";

export const MAX_COMPRAS_EN_CORREO = 10;

export interface CompraDeCorreo {
  nog: string;
  titulo: string | null;
  entidad: string | null;
  unidad: string | null;
  modalidad: string | null;
  publicada: Date;
  plazo: Plazo | null;
}

export interface DatosDelCorreo {
  secreto: string;
  /** Origen del sitio, como https://radar.example */
  sitio: string;
  alerta: Pick<
    Alerta,
    "id" | "nombre" | "departamentos" | "frecuencia" | "enlacesVersion"
  >;
  /** Las más recientes primero; entran hasta MAX_COMPRAS_EN_CORREO. */
  compras: readonly CompraDeCorreo[];
  destinatarioId: string;
  /** Solo quien creó la alerta recibe «Editar» y «Pausar». */
  creador: boolean;
  /** Con esta hora se firman los enlaces y se fecha el asunto. */
  ahora: Date;
}

const FECHA_CORTA = new Intl.DateTimeFormat("es-GT", {
  day: "numeric",
  month: "short",
  timeZone: "America/Guatemala",
});
const fechaCorta = (fecha: Date) =>
  FECHA_CORTA.format(fecha).replace(/\.$/, "");

const LISTA = new Intl.ListFormat("es", { type: "conjunction" });

function lineaDePlazo(plazo: Plazo | null): string {
  const estimacion = estimarPlazo(plazo);
  const { valor, detalle } = textoPlazo(estimacion);
  switch (estimacion.tipo) {
    case "mediana":
      return `Plazo habitual: ${valor} (mediana) · ${detalle} · con ${formatoEntero(estimacion.n)} compras`;
    case "insuficiente": {
      const { minimo, maximo } = estimacion;
      const visto =
        minimo === maximo
          ? `${formatoEntero(minimo)} ${minimo === 1 ? "día" : "días"}`
          : `de ${formatoEntero(minimo)} a ${formatoEntero(maximo)} días`;
      return `Plazo habitual: sin datos suficientes · visto antes: ${visto}`;
    }
    default:
      return "Plazo habitual: sin datos suficientes";
  }
}

function quien({ entidad, unidad, modalidad }: CompraDeCorreo): string {
  const nombres = [aTitulo(entidad), aTitulo(unidad)].filter(
    (parte, i, todas) => parte !== "" && todas.indexOf(parte) === i,
  );
  return [...nombres, modalidadSinArticulo(modalidad)].join(" · ");
}

const TINTA = "#0B1B3B";
const TINTA_2 = "#44506A";
const TINTA_3 = "#5B6882";
const LINEA = "#E3E7EF";
const AZUL = "#1D5FD6";
const JADE = "#0E7C66";
const FUENTE =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const parrafo = (estilo: string, contenido: string) =>
  `<p style="margin:0;${estilo}">${contenido}</p>`;

/** Enlace de 44 px de alto. */
const enlace = (url: string, texto: string, extra = "") =>
  `<a href="${escapar(url)}" style="display:inline-block;line-height:44px;min-width:44px;text-align:center;color:${AZUL};text-decoration:underline;font-size:14px;${extra}">${texto}</a>`;

const fila = (celdas: string[]) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${celdas
    .map(
      (celda) =>
        `<td height="44" valign="middle" style="padding:0 16px 0 0;font-size:14px;color:${TINTA_2};">${celda}</td>`,
    )
    .join("")}</tr></table>`;

export function correoDeAlerta({
  secreto,
  sitio,
  alerta,
  compras,
  destinatarioId,
  creador,
  ahora,
}: DatosDelCorreo): Pick<Correo, "asunto" | "html" | "texto" | "encabezados"> {
  const url = (ruta: string, parametros: Record<string, string> = {}) => {
    const destino = new URL(ruta, sitio);
    destino.search = new URLSearchParams(parametros).toString();
    return destino.toString();
  };
  const responder = firmar(secreto, "responder", destinatarioId, ahora);
  const baja = firmar(secreto, "baja", destinatarioId, ahora);
  const deAlerta = (proposito: "ver" | "editar" | "pausar") =>
    enlaceDeAlerta(secreto, proposito, alerta, ahora);

  const total = compras.length;
  const una = total === 1;
  const asunto = `${formatoEntero(total)} ${una ? "compra abierta" : "compras abiertas"} de ${alerta.nombre} · ${fechaCorta(ahora)}`;
  const saludo = `Buenos días. Hay ${formatoEntero(total)} ${una ? "compra nueva en la" : "compras nuevas en las"} que puedes ofertar.`;
  const zona =
    alerta.departamentos.length === 0
      ? "Todo el país"
      : LISTA.format(alerta.departamentos);
  const contexto = `Alerta «${alerta.nombre}» · ${zona}`;
  const promesa = PROMESAS[alerta.frecuencia];
  const nota =
    "El plazo habitual es el tiempo que la unidad suele dar para recibir ofertas, estimado con sus compras anteriores (solo con 5 o más). La fecha límite de cada compra, consúltala en Guatecompras.";
  const fuente =
    "Fuente: Datos abiertos de Guatecompras, cargados cada madrugada. Radar es independiente y no oficial.";

  const items = compras.slice(0, MAX_COMPRAS_EN_CORREO).map((compra) => ({
    titulo: aTitulo(compra.titulo) || `Compra NOG ${compra.nog}`,
    meta: quien(compra),
    publicada: `Publicada el ${fechaCorta(compra.publicada)}`,
    plazo: lineaDePlazo(compra.plazo),
    ver: url(`/oportunidades/${compra.nog}`),
    si: url("/alertas/respuesta", { t: responder, nog: compra.nog, r: "si" }),
    no: url("/alertas/respuesta", { t: responder, nog: compra.nog, r: "no" }),
  }));
  const verTodas =
    total > items.length
      ? {
          texto: `Ver las ${formatoEntero(total)} en Radar`,
          url: url("/oportunidades", { alerta: deAlerta("ver") }),
        }
      : null;
  const pie = [
    ...(creador
      ? [
          {
            texto: "Editar alerta",
            url: url("/oportunidades/alerta/editar", {
              t: deAlerta("editar"),
            }),
          },
          {
            texto: "Pausar una semana",
            url: url("/alertas/pausar", { t: deAlerta("pausar") }),
          },
        ]
      : []),
    { texto: "Dejar de recibir", url: url("/alertas/baja", { t: baja }) },
  ];

  const texto = [
    saludo,
    promesa,
    contexto,
    ...items.map((c) =>
      [
        c.titulo,
        c.meta,
        c.publicada,
        c.plazo,
        `Ver detalle: ${c.ver}`,
        `¿Te sirve? Sí: ${c.si}`,
        `¿Te sirve? No: ${c.no}`,
      ].join("\n"),
    ),
    ...(verTodas ? [`${verTodas.texto}: ${verTodas.url}`] : []),
    nota,
    pie.map((e) => `${e.texto}: ${e.url}`).join("\n"),
    fuente,
  ].join("\n\n");

  const filas = items
    .map(
      (c) => `<tr><td style="padding:16px 0 8px;border-top:1px solid ${LINEA};">
<h2 style="margin:0 0 4px;font-size:16px;line-height:1.4;font-weight:600;"><a href="${escapar(c.ver)}" style="color:${TINTA};text-decoration:none;">${escapar(c.titulo)}</a></h2>
${parrafo(`font-size:14px;color:${TINTA_2};`, escapar(c.meta))}
${parrafo(`font-size:14px;color:${TINTA_2};`, escapar(c.publicada))}
${parrafo(`font-size:14px;color:${TINTA_2};`, escapar(c.plazo))}
${fila([enlace(c.ver, "Ver detalle"), "¿Te sirve?", enlace(c.si, "Sí"), enlace(c.no, "No")])}
</td></tr>`,
    )
    .join("\n");

  const boton = verTodas
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 0;"><tr><td height="44" bgcolor="${JADE}" style="background:${JADE};border-radius:8px;">
<a href="${escapar(verTodas.url)}" style="display:inline-block;line-height:44px;padding:0 20px;color:#FFFFFF;font-weight:bold;text-decoration:none;font-size:15px;">${verTodas.texto}</a>
</td></tr></table>`
    : "";

  const html = `<!doctype html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapar(asunto)}</title></head>
<body style="margin:0;padding:0;background:#FFFFFF;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="padding:24px 16px 32px;">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;text-align:left;font-family:${FUENTE};color:${TINTA};font-size:15px;line-height:1.55;word-break:break-word;">
<tr><td style="padding:0 0 12px;border-bottom:2px solid ${JADE};font-size:16px;font-weight:bold;">Radar Guatecompras</td></tr>
<tr><td style="padding:16px 0;">
${parrafo("font-size:17px;line-height:1.45;margin-bottom:12px;", saludo)}
${parrafo(`font-size:14px;color:${TINTA_2};margin-bottom:4px;`, escapar(contexto))}
${parrafo(`font-size:14px;color:${TINTA_2};`, promesa)}
</td></tr>
${filas}
<tr><td style="padding:16px 0 0;border-top:1px solid ${LINEA};">
${boton}
${parrafo(`font-size:13px;color:${TINTA_3};margin:16px 0 8px;`, nota)}
${fila(pie.slice(0, 2).map((e) => enlace(e.url, e.texto)))}
${pie.length > 2 ? fila([enlace(pie[2]!.url, pie[2]!.texto)]) : ""}
${parrafo(`font-size:13px;color:${TINTA_3};margin-top:8px;`, fuente)}
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body>
</html>`;

  return {
    asunto,
    html,
    texto,
    // RFC 8058: baja con un clic desde el cliente de correo.
    encabezados: {
      "List-Unsubscribe": `<${url("/api/alertas/baja", { t: baja })}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}
