import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Versión del paquete, para el User-Agent. Vale igual desde src/ y desde dist/. */
export function versionPaquete(): string {
  const ruta = join(
    dirname(fileURLToPath(import.meta.url)),
    "..",
    "package.json",
  );
  const paquete = JSON.parse(readFileSync(ruta, "utf8")) as {
    version?: string;
  };
  return paquete.version ?? "0.0.0";
}
