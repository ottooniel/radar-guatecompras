import "server-only";
import { z } from "zod";

/**
 * Variables de entorno del servidor, validadas en un solo lugar.
 * Se leen al primer uso (no al importar) porque `next build` corre sin
 * secretos. Las de la Fase 4 (Resend, remitente, secreto de baja) se
 * agregan aquí.
 */
const esquema = z.object({
  DATABASE_URL: z
    .string({
      required_error:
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
