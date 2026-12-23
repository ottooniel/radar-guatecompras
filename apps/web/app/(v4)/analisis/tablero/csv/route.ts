import { formatoFecha } from "@radar-guatecompras/core/formato";
import { lineasCsv } from "@radar-guatecompras/core/analisis";
import {
  registrarErrorTablero,
  leerTablero,
  type DatosTablero,
} from "@/lib/tablero";

function filas(d: DatosTablero) {
  return {
    meses: [
      ["mes", "procesos", "mediana_monto_gtq", "mediana_dias", "incompleto"],
      ...d.meses.map((m, i) => [
        m.mes,
        m.n,
        m.monto,
        m.dias,
        i === 0 || i === d.meses.length - 1 ? "sí" : "no",
      ]),
    ],
    entidades: [
      ["nit", "entidad", "procesos"],
      ...d.entidades.map((e) => [e.clave, e.nombre, e.n]),
    ],
    modalidades: [
      ["modalidad", "procesos"],
      ...d.modalidades.map((m) => [m.clave ?? "Sin dato publicado", m.n]),
    ],
    ofertas: [
      ["ofertas", "procesos"],
      ...d.ofertas.map((o) => [
        o.clave === "6" ? "6 o más" : (o.clave ?? "Sin dato publicado"),
        o.n,
      ]),
    ],
    unidades: [
      [
        "gcuc",
        "unidad",
        "procesos",
        "mediana_monto_gtq",
        "mediana_ofertas",
        "mediana_dias",
      ],
      ...d.unidades.map((u) => [
        u.clave,
        u.nombre,
        u.n,
        u.monto,
        u.ofertas,
        u.dias,
      ]),
    ],
  };
}

export async function GET(request: Request) {
  const p = new URL(request.url).searchParams;
  const bloque = p.get("bloque");
  const modalidad = p.get("tablero");
  const invalido = () =>
    new Response("Revisa el bloque y la modalidad.", { status: 400 });
  if (
    !bloque ||
    !["meses", "entidades", "modalidades", "ofertas", "unidades"].includes(
      bloque,
    ) ||
    p.size !== (modalidad === null ? 1 : 2) ||
    modalidad === "" ||
    (modalidad?.length ?? 0) > 200
  )
    return invalido();
  const d = await leerTablero(modalidad).catch((error) => {
    registrarErrorTablero("CSV del tablero", error);
    return undefined;
  });
  if (d === undefined)
    return new Response("No pudimos cargar las cifras.", { status: 503 });
  if (!d) return invalido();
  const tabla = filas(d)[bloque as keyof ReturnType<typeof filas>];
  const contenido = lineasCsv(
    tabla.map((f) =>
      f.map((c) =>
        typeof c === "string" && /^[=+@\-\t\r]/.test(c) ? "'" + c : c,
      ),
    ),
  );
  return new Response(
    "\uFEFF# Radar Guatecompras. Datos al " +
      formatoFecha(d.fecha).replace(/\.$/, "") +
      ". " +
      (d.modalidad
        ? "Modalidad: " + d.modalidad.replace(/[\r\n]/g, " ")
        : "Todas las modalidades") +
      ". Fuente: datos abiertos OCDS de Guatecompras. Licencia CC BY 4.0. Procesos adjudicados con días en evaluación. Adjudicado no confirma pago.\r\n" +
      contenido,
    {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition":
          'attachment; filename="radar-' + bloque + '.csv"',
      },
    },
  );
}
