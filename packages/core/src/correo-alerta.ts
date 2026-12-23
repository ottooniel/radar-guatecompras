/**
 * El correo de una alerta: uno por destinatario, porque los enlaces son suyos.
 * Tablas y estilos en línea, sin <style>, imágenes ni seguimiento (Gmail,
 * Outlook y el correo del iPhone). Colores de tokens.css.
 */
import { PROMESAS } from "./alerta-borrador";
import { enlaceDeAlerta, type Alerta } from "./alertas";
import {
  AVISO_PRESENTACION,
  avisaPresentacion,
  fechaDeCierre,
  SIN_FECHA_DE_CIERRE,
} from "./cierre";
import { escapar, type Correo } from "./correo";
import { estimarPlazo, textoPlazo, type Plazo } from "./estimacion";
import { formatoEntero } from "./formato";
import { UMBRAL_CASI_IGUALES } from "./oportunidades";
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
  /** Cierre publicado (cierre.ts), si la compra lo trae. */
  cierre: Date | null;
  plazo: Plazo | null;
  /** CLAVE_CASI_IGUALES. Sin ella, la compra va sola. */
  clave?: string;
}

export interface DatosDelCorreo {
  secreto: string;
  /** Origen del sitio, como https://radar.example */
  sitio: string;
  alerta: Pick<
    Alerta,
    "id" | "nombre" | "departamentos" | "frecuencia" | "enlacesVersion"
  >;
  /**
   * La que cierra antes primero y al final las que no publican cuándo. Entran
   * hasta MAX_COMPRAS_EN_CORREO bloques: un grupo de casi iguales cuenta uno y nunca se parte.
   */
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

/**
 * Con día y hora, nunca «hoy» ni «mañana»: el correo se lee después. Sin fecha
 * publicada, dónde consultarla y el plazo habitual.
 */
function lineasDeCierre(
  grupo: readonly CompraDeCorreo[],
  ahora: Date,
): string[] {
  // Vienen por cierre: la primera del grupo es la que cierra antes.
  const [{ cierre, plazo }] = grupo as [CompraDeCorreo];
  if (cierre === null) {
    return [SIN_FECHA_DE_CIERRE, lineaDePlazo(plazo)];
  }
  const verbo =
    grupo.length === 1
      ? "Cierra"
      : grupo.every((c) => c.cierre?.getTime() === cierre.getTime())
        ? "Cierran"
        : "La primera cierra";
  return [`${verbo} el ${fechaDeCierre(cierre.toISOString(), ahora)}`];
}

function quien({ entidad, unidad, modalidad }: CompraDeCorreo): string {
  const nombres = [aTitulo(entidad), aTitulo(unidad)].filter(
    (parte, i, todas) => parte !== "" && todas.indexOf(parte) === i,
  );
  return [...nombres, modalidadSinArticulo(modalidad)].join(" · ");
}

/** Como en la bandeja: desde UMBRAL_CASI_IGUALES van juntas, donde va la primera. */
function bloques(compras: readonly CompraDeCorreo[]): CompraDeCorreo[][] {
  const grupos = new Map<string, CompraDeCorreo[]>();
  for (const compra of compras) {
    const clave = compra.clave ?? compra.nog;
    grupos.set(clave, [...(grupos.get(clave) ?? []), compra]);
  }
  const lugar = new Map(compras.map((c, i) => [c.nog, i]));
  return (
    [...grupos.values()]
      .flatMap((g) =>
        g.length >= UMBRAL_CASI_IGUALES ? [g] : g.map((c) => [c]),
      )
      // Dos casi iguales van sueltas: cada una vuelve a su lugar por cierre.
      .sort((a, b) => lugar.get(a[0]!.nog)! - lugar.get(b[0]!.nog)!)
  );
}

/** «Pedido 1685/2026», «SOLICITUD: 439»: la etiqueta se va con su número. */
const ETIQUETA = String.raw`(?:(?:pedido|solicitud(?: de pedido)?|sol\.(?: de pedido)?|evento|requisici[oó]n)\s*(?:n[o°º]\.?|n[uú]mero|#)?\s*:?\s*)?`;

const conNumero = (texto: string) =>
  (texto.match(/[^\s;,:()]*\d[^\s;,:()]*/g) ?? []).map((n) =>
    n.replace(/\.+$/, ""),
  );

/**
 * El título de la primera sin los números que no comparten todas, y cómo se
 * llama cada compra: su etiqueta con número («Evento 677-2026») o el NOG.
 */
function resumirGrupo(grupo: readonly CompraDeCorreo[]) {
  const titulos = grupo.map((c) => c.titulo ?? "");
  const numeros = titulos.map(conNumero);
  const comunes = new Set(
    numeros[0]!.filter((n) => numeros.every((otros) => otros.includes(n))),
  );
  const patrones = numeros.map((propios) =>
    propios
      .filter((n) => !comunes.has(n))
      .map(
        (n) =>
          new RegExp(
            `${ETIQUETA}(?<![\\w/-])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w/-])`,
            "i",
          ),
      ),
  );
  const titulo = patrones[0]!
    .reduce((t, patron) => t.replace(patron, ""), titulos[0]!)
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/\s+/g, " ")
    .replace(/(?:\s*[;,:])+(?=\s*[;,:.])/g, "")
    .replace(/^[\s;,:.|–-]+|[\s;,:.|–-]+$/g, "");
  const nombres = grupo.map((c, i) => {
    for (const patron of patrones[i]!) {
      const visto = patron.exec(titulos[i]!)?.[0].replace(/\.+$/, "");
      if (visto !== undefined && /^\p{L}{2}/u.test(visto)) {
        return visto.charAt(0).toUpperCase() + visto.slice(1).toLowerCase();
      }
    }
    return `NOG ${c.nog}`;
  });
  return { titulo, nombres };
}

const TINTA = "#161B22";
const TINTA_2 = "#4A5565";
const TINTA_3 = "#5B6573";
const LINEA = "#E2E4E0";
const ENLACE = "#0B5D4D";
const JADE = "#0B5D4D";
const FUENTE =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const parrafo = (estilo: string, contenido: string) =>
  `<p style="margin:0;${estilo}">${contenido}</p>`;

/** Enlace de 44 px de alto. */
const enlace = (url: string, texto: string, extra = "") =>
  `<a href="${escapar(url)}" style="display:inline-block;line-height:44px;min-width:44px;text-align:center;color:${ENLACE};text-decoration:underline;font-size:14px;${extra}">${texto}</a>`;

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
  const fuente =
    "Fuente: Datos abiertos de Guatecompras, cargados cada madrugada. Radar es independiente y no oficial.";

  const privacidad = url("/privacidad");

  const todos = bloques(compras);
  const items = todos.slice(0, MAX_COMPRAS_EN_CORREO).map((grupo) => {
    const [compra] = grupo as [CompraDeCorreo];
    const junto = grupo.length > 1 ? resumirGrupo(grupo) : null;
    // En un grupo, «¿Te sirve?» es del bloque entero: la respuesta se guarda
    // con el NOG de la primera.
    const responde = (r: "si" | "no") =>
      url("/alertas/respuesta", { t: responder, nog: compra.nog, r });
    return {
      titulo:
        aTitulo(junto?.titulo ?? compra.titulo) || `Compra NOG ${compra.nog}`,
      meta: quien(compra),
      publicada: junto
        ? `${formatoEntero(grupo.length)} compras casi iguales · publicadas el ${fechaCorta(compra.publicada)}`
        : `Publicada el ${fechaCorta(compra.publicada)}`,
      cierre: lineasDeCierre(grupo, ahora),
      ver: url(`/oportunidades/${compra.nog}`),
      lista:
        junto?.nombres.map((nombre, i) => ({
          texto: nombre,
          url: url(`/oportunidades/${grupo[i]!.nog}`),
        })) ?? null,
      si: responde("si"),
      no: responde("no"),
    };
  });
  const enCorreo = todos.slice(0, MAX_COMPRAS_EN_CORREO).flat();
  const nota = [
    ...(enCorreo.some((c) => c.cierre !== null)
      ? [
          "La fecha de cierre es la publicada en los datos abiertos y puede cambiar: confírmala en Guatecompras antes de ofertar.",
        ]
      : []),
    ...(enCorreo.some(
      (c) => c.cierre !== null && avisaPresentacion(c.modalidad),
    )
      ? [AVISO_PRESENTACION]
      : []),
    ...(enCorreo.some((c) => c.cierre === null)
      ? [
          "Si una compra no trae la fecha de cierre, consúltala en Guatecompras: el plazo habitual es el tiempo que la unidad suele dar para recibir ofertas, estimado con sus compras anteriores (solo con 5 o más).",
        ]
      : []),
  ].join(" ");
  const verTodas =
    todos.length > items.length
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
        ...c.cierre,
        ...(c.lista?.map((e) => `${e.texto}: ${e.url}`) ?? [
          `Ver detalle: ${c.ver}`,
        ]),
        `¿Te sirve? Sí: ${c.si}`,
        `¿Te sirve? No: ${c.no}`,
      ].join("\n"),
    ),
    ...(verTodas ? [`${verTodas.texto}: ${verTodas.url}`] : []),
    nota,
    pie.map((e) => `${e.texto}: ${e.url}`).join("\n"),
    `${fuente}\nPrivacidad: ${privacidad}`,
  ].join("\n\n");

  const filas = items
    .map(
      (c) => `<tr><td style="padding:16px 0 8px;border-top:1px solid ${LINEA};">
<h2 style="margin:0 0 4px;font-size:16px;line-height:1.4;font-weight:600;"><a href="${escapar(c.ver)}" style="color:${TINTA};text-decoration:none;">${escapar(c.titulo)}</a></h2>
${parrafo(`font-size:14px;color:${TINTA_2};`, escapar(c.meta))}
${parrafo(`font-size:14px;color:${TINTA_2};`, escapar(c.publicada))}
${c.cierre.map((linea, i) => parrafo(`font-size:14px;color:${i === 0 ? `${TINTA};font-weight:600` : TINTA_2};`, escapar(linea))).join("\n")}
${c.lista === null ? "" : `${parrafo("", c.lista.map((e) => enlace(e.url, escapar(e.texto), "margin-right:16px;")).join(" "))}\n`}${fila([...(c.lista === null ? [enlace(c.ver, "Ver detalle")] : []), "¿Te sirve?", enlace(c.si, "Sí"), enlace(c.no, "No")])}
</td></tr>`,
    )
    .join("\n");

  const boton = verTodas
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 0;"><tr><td height="44" bgcolor="${TINTA}" style="background:${TINTA};border-radius:8px;">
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
${parrafo("", pie.map((e) => enlace(e.url, e.texto, "margin-right:16px;")).join(" "))}
${parrafo(`font-size:13px;color:${TINTA_3};margin-top:8px;`, `${fuente} <a href="${escapar(privacidad)}" style="color:${TINTA_3};">Privacidad</a>`)}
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
