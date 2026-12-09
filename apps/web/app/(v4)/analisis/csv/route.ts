import {
  CLAVES_FILTRO,
  csvAnalisis,
  leerAnalisis,
  leerFormatoCsv,
  valorFiltro,
} from "@radar-guatecompras/core/analisis";
import {
  csvComprasCercanas,
  existeGrupo,
  leerGrupo,
} from "@radar-guatecompras/core/compras-cercanas";
import { leerActualizacion } from "@radar-guatecompras/core/consultas";
import { formatoFecha } from "@radar-guatecompras/core/formato";
import { obtenerPool } from "@/lib/db";
import { jsonError, registrarFallo } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * CSV de Explorar: los mismos filtros de /analisis, una fila por proceso o,
 * con ?por=adjudicacion, una por proveedor adjudicado. Fecha de corte,
 * universo y filtros arriba (formato en docs/referencia.md). Va por partes
 * (ReadableStream): hasta 50,000 procesos pasan de los 4.5 MB que Vercel
 * acepta en una respuesta que no va en streaming.
 */
export async function GET(request: Request): Promise<Response> {
  const search = new URL(request.url).searchParams;
  // La pestaña y la página no cambian qué procesos entran: se ignoran.
  search.delete("pestana");
  search.delete("pagina");
  const formato = leerFormatoCsv(search);
  if (!formato.ok) {
    return jsonError(400, formato.error);
  }
  const leido = leerAnalisis(search);
  if (!leido.ok) {
    return jsonError(400, leido.error);
  }
  const { filtros } = leido;
  const grupo = leerGrupo(search);
  if (!grupo.ok) {
    return jsonError(400, grupo.error);
  }
  if (grupo.grupo !== null && formato.por !== "grupo") {
    return jsonError(400, "El grupo solo va en el CSV de compras cercanas");
  }
  // El tramo de días sí cambia qué procesos entran.
  const descripcion = CLAVES_FILTRO.flatMap((c) => {
    const v = valorFiltro(filtros, c);
    return v === null ? [] : [`${c}=${v}`];
  });
  if (formato.por === "grupo") {
    // En compras cercanas cuentan la ventana y el grupo; el tramo, no.
    descripcion.push(`ventana=${filtros.ventana}`);
    if (grupo.grupo !== null) {
      descripcion.push(`grupo=${grupo.grupo}`);
    }
  } else if (filtros.dias !== null) {
    descripcion.push(`dias=${filtros.dias}`);
  }
  try {
    const pool = obtenerPool();
    if (
      grupo.grupo !== null &&
      !(await existeGrupo(pool, grupo.grupo, filtros.ventana))
    ) {
      return jsonError(
        404,
        `No hay un grupo ${grupo.grupo} con ventana=${filtros.ventana}. Revisa la ventana: el mismo grupo puede existir solo con ventana=${filtros.ventana === 0 ? 7 : 0}.`,
      );
    }
    const corte = await leerActualizacion(pool);
    const meta = {
      corte: corte === null ? "fecha no registrada" : formatoFecha(corte),
      filtros:
        descripcion.length === 0
          ? "ninguno (todos los procesos adjudicados de los meses cargados)"
          : descripcion.join("; "),
    };
    const dia = (corte ?? new Date().toISOString()).slice(0, 10);
    const nombre = {
      proceso: "radar-analisis",
      adjudicacion: "radar-adjudicaciones",
      grupo: "radar-compras-cercanas",
    }[formato.por];
    const partes =
      formato.por === "grupo"
        ? csvComprasCercanas(pool, filtros, grupo.grupo, meta)
        : csvAnalisis(pool, filtros, formato.por, meta);
    // La primera parte (orden, conteo y encabezado) se pide antes de
    // responder: un error de la base todavía puede ser un 500 legible.
    const primera = await partes.next();
    const codificar = new TextEncoder();
    const cuerpo = new ReadableStream<Uint8Array>({
      start(control) {
        if (!primera.done) {
          control.enqueue(codificar.encode(primera.value));
        }
      },
      async pull(control) {
        try {
          const siguiente = await partes.next();
          if (siguiente.done) {
            control.close();
          } else {
            control.enqueue(codificar.encode(siguiente.value));
          }
        } catch (error) {
          registrarFallo("GET /analisis/csv (por partes)", error);
          control.error(error);
        }
      },
      async cancel() {
        await partes.return(undefined);
      },
    });
    return new Response(cuerpo, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${nombre}-${dia}.csv"`,
        // no-store: si un lote falla, el cuerpo se corta y la cabecera ya
        // salió. Un CSV cortado en el CDN es peor que no cachearlo.
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    registrarFallo("GET /analisis/csv", error);
    return jsonError(500, "No se pudo consultar la base");
  }
}
