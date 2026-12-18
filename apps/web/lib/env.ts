import "server-only";
import { REMITENTE_POR_OMISION } from "@radar-guatecompras/core/correo";
import { z } from "zod";

/**
 * Variables de entorno del servidor, validadas en un solo lugar.
 * Se leen al primer uso (no al importar) porque `next build` corre sin
 * secretos. Las del correo, en leerCorreo.
 */
const esquema = z.object({
  DATABASE_URL: z
    .string({
      error:
        "Falta DATABASE_URL. En local, copia apps/web/.env.example a apps/web/.env.local.",
    })
    .trim()
    .min(
      1,
      "Falta DATABASE_URL. En local, copia apps/web/.env.example a apps/web/.env.local.",
    )
    .refine((valor) => /^postgres(ql)?:\/\//.test(valor), {
      message: "DATABASE_URL debe empezar con postgres:// o postgresql://",
    }),
});

export type Entorno = z.infer<typeof esquema>;

/** Valida `fuente` (por defecto `process.env`). Los mensajes nunca incluyen valores. */
export function leerEntorno(
  fuente: Record<string, string | undefined> = process.env,
): Entorno {
  const parsed = esquema.safeParse(fuente);
  if (!parsed.success) {
    const mensajes = parsed.error.issues.map((issue) => issue.message);
    throw new Error([...new Set(mensajes)].join(". "));
  }
  return parsed.data;
}

type Fuente = Record<string, string | undefined>;

/** Alertas encendidas solo con ALERTAS_ABIERTAS=1; en producción, apagadas
 * hasta que exista el envío diario. */
export function alertasAbiertas(fuente: Fuente = process.env): boolean {
  return fuente.ALERTAS_ABIERTAS?.trim() === "1";
}

export const AVISO_APAGADAS = "Las alertas todavía no están disponibles";

/**
 * Correo de contacto de Privacidad y Términos: CONTACTO_CORREO, si es una
 * dirección de correo, o si falta la de ALERTAS_REMITENTE, para que quien
 * escribe y quien recibe sean la misma. Un valor que no es un correo se
 * rechaza: no se publica en la página.
 */
const correo = z.string().trim().pipe(z.email());

export function correoDeContacto(fuente: Fuente = process.env): string {
  const remitente = fuente.ALERTAS_REMITENTE?.trim() || REMITENTE_POR_OMISION;
  const delRemitente = (
    /<([^<>\s]+@[^<>\s]+)>/.exec(remitente)?.[1] ?? remitente
  ).trim();
  const propio = fuente.CONTACTO_CORREO?.trim();
  if (!propio) {
    return delRemitente;
  }
  const leido = correo.safeParse(propio);
  if (leido.success) {
    return leido.data;
  }
  // Una variable mal puesta no tumba Privacidad ni Términos: se usa el
  // remitente y se avisa en el registro, sin escribir el valor.
  console.error(
    "CONTACTO_CORREO no es una dirección de correo (como hola@radar.example); se usa la del remitente.",
  );
  return delRemitente;
}

/** Solo con correo a archivo y fuera de producción: desarrollo y e2e. */
const SECRETO_LOCAL = "solo-para-desarrollo-local-no-es-un-secreto";

const texto = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || undefined);

function entero(nombre: string, porOmision: string) {
  return texto.pipe(
    z
      .string()
      .regex(/^\d+$/, `${nombre} debe ser un entero, 0 o más`)
      .default(porOmision)
      .transform(Number),
  );
}

const esquemaCorreo = z.object({
  CORREO_PROVEEDOR: texto.pipe(
    z
      .enum(["resend", "archivo"], "CORREO_PROVEEDOR es resend o archivo")
      .default("resend"),
  ),
  RESEND_API_KEY: texto,
  ALERTAS_REMITENTE: texto,
  ALERTAS_SECRETO: texto.pipe(
    z
      .string()
      .min(32, "ALERTAS_SECRETO necesita al menos 32 caracteres")
      .optional(),
  ),
  CORREO_TOPE_DIARIO: entero("CORREO_TOPE_DIARIO", "90"),
  CORREO_TOPE_CONFIRMACIONES: entero("CORREO_TOPE_CONFIRMACIONES", "30"),
});

export interface ConfigCorreo {
  proveedor: "resend" | "archivo";
  llave: string;
  remitente: string;
  secreto: string;
  topeDiario: number;
  /** Como máximo un tercio del diario: el resto es para los avisos. */
  topeConfirmaciones: number;
}

export type LecturaCorreo =
  | { ok: true; config: ConfigCorreo }
  /** `mensaje` es para la persona; `detalle`, para el registro. */
  | { ok: false; mensaje: string; detalle: string };

/**
 * Correo y firma de enlaces. En local, sin llave se escribe a archivo. En
 * Vercel (Preview o Production) no hay sustituto: no se crean alertas.
 */
export function leerCorreo(fuente: Fuente = process.env): LecturaCorreo {
  const vercel = fuente.VERCEL_ENV;
  const publicado = vercel === "production" || vercel === "preview";
  const sin = (detalle: string): LecturaCorreo => ({
    ok: false,
    mensaje:
      vercel === "preview"
        ? "Las alertas se crean en el sitio publicado."
        : "Ahora mismo no podemos crear alertas. Inténtalo más tarde.",
    detalle,
  });
  const parsed = esquemaCorreo.safeParse(fuente);
  if (!parsed.success) {
    return sin(parsed.error.issues.map((i) => i.message).join(". "));
  }
  const datos = parsed.data;
  const archivo =
    datos.CORREO_PROVEEDOR === "archivo" || datos.RESEND_API_KEY === undefined;
  if (publicado && archivo) {
    return sin("En Vercel hace falta CORREO_PROVEEDOR=resend y RESEND_API_KEY");
  }
  // Falla cerrado: el secreto de desarrollo está en el repo.
  const secreto =
    datos.ALERTAS_SECRETO ??
    (archivo && fuente.NODE_ENV !== "production" ? SECRETO_LOCAL : undefined);
  if (secreto === undefined) {
    return sin("Falta ALERTAS_SECRETO");
  }
  return {
    ok: true,
    config: {
      proveedor: archivo ? "archivo" : "resend",
      llave: datos.RESEND_API_KEY ?? "",
      remitente: datos.ALERTAS_REMITENTE ?? REMITENTE_POR_OMISION,
      secreto,
      topeDiario: datos.CORREO_TOPE_DIARIO,
      topeConfirmaciones: Math.min(
        datos.CORREO_TOPE_CONFIRMACIONES,
        Math.floor(datos.CORREO_TOPE_DIARIO / 3),
      ),
    },
  };
}

/** La IP fija de local y e2e. */
export const IP_DE_PRUEBA = "127.0.0.1";

/**
 * La IP del visitante. Solo en Vercel se cree en los encabezados (fuera los
 * pone cualquiera): x-real-ip y, si falta, la primera de x-forwarded-for.
 *
 * Fuera de Vercel todas las visitas cuentan como una sola IP, así que los
 * límites por IP son globales. Un despliegue propio necesita un proxy de
 * confianza o cambiar esta lectura.
 */
export function ipDeVisitante(
  encabezados: Headers,
  fuente: Fuente = process.env,
): string | null {
  if (!fuente.VERCEL) {
    return IP_DE_PRUEBA;
  }
  return (
    encabezados.get("x-real-ip")?.trim() ||
    encabezados.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    null
  );
}

const SITIO_INVALIDO =
  "SITIO_URL debe ser el origen del sitio, sin ruta: https://… en producción (http://localhost:3000 en local)";

/**
 * SITIO_URL: origen canónico (https://dominio, sin ruta). Obligatorio en
 * producción (VERCEL_ENV=production). Fuera de producción es opcional.
 */
export function leerSitioUrl(fuente: Fuente = process.env): URL | null {
  const produccion = fuente.VERCEL_ENV === "production";
  const valor = fuente.SITIO_URL?.trim() ?? "";
  if (valor === "") {
    if (produccion) {
      throw new Error(
        "Falta SITIO_URL. En producción es obligatoria: el origen del sitio, como https://radar.example",
      );
    }
    return null;
  }
  let sitio: URL;
  try {
    sitio = new URL(valor);
  } catch {
    throw new Error(SITIO_INVALIDO);
  }
  const protocolos = produccion ? ["https:"] : ["https:", "http:"];
  if (
    !protocolos.includes(sitio.protocol) ||
    sitio.pathname !== "/" ||
    sitio.search !== "" ||
    sitio.hash !== "" ||
    sitio.username !== "" ||
    sitio.password !== ""
  ) {
    throw new Error(SITIO_INVALIDO);
  }
  return sitio;
}

/**
 * URL absoluta de `ruta` en el sitio. En producción, siempre SITIO_URL: el
 * Host de la petición no se usa (lo puede poner cualquiera). Fuera de
 * producción, SITIO_URL si existe y si no el origen de la petición: su URL o
 * sus encabezados (un Host raro da null).
 */
export function urlCanonica(
  ruta: string,
  peticion: string | Headers,
  fuente: Fuente = process.env,
): string | null {
  const sitio = leerSitioUrl(fuente);
  if (sitio !== null) {
    return new URL(ruta, sitio).toString();
  }
  const origen = typeof peticion === "string" ? peticion : origenDe(peticion);
  return origen === null ? null : new URL(ruta, origen).toString();
}

function origenDe(encabezados: Headers): string | null {
  const host =
    encabezados.get("x-forwarded-host") ?? encabezados.get("host") ?? "";
  const protocolo =
    encabezados.get("x-forwarded-proto")?.split(",")[0]?.trim() ??
    (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https");
  if (!/^[a-z0-9.-]+(:\d+)?$/i.test(host) || !/^https?$/.test(protocolo)) {
    return null;
  }
  return `${protocolo}://${host}`;
}
