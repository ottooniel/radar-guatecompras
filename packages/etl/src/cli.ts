import { describirFallo } from "@radar-guatecompras/core/fallos";
import { leerArgumentos } from "./argumentos.js";
import { ejecutarEtl } from "./ejecutar.js";
import { raizDelRepo } from "./rutas.js";

try {
  const { desde, hasta } = leerArgumentos(process.argv.slice(2));
  await ejecutarEtl({
    desde,
    hasta,
    raiz: raizDelRepo(process.cwd()),
  });
} catch (error) {
  // Sin cadenas de conexión ni contraseñas en el log de Actions.
  console.error(describirFallo(error));
  process.exitCode = 1;
}
