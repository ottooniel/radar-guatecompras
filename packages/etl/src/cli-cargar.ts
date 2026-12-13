import { describirFallo } from "@radar-guatecompras/core/fallos";
import { leerRangoOpcional } from "./argumentos.js";
import { cargarOcds } from "./cargar.js";
import { aplicarEntorno, exigirDatabaseUrl } from "./entorno.js";
import { raizDelRepo } from "./rutas.js";

try {
  const raiz = raizDelRepo(process.cwd());
  await aplicarEntorno(raiz);
  const rango = leerRangoOpcional(process.argv.slice(2));
  await cargarOcds({
    raiz,
    databaseUrl: exigirDatabaseUrl(),
    desde: rango?.desde,
    hasta: rango?.hasta,
    rehacerBusqueda: process.env.RADAR_REHACER_BUSQUEDA === "1",
  });
} catch (error) {
  // Sin cadenas de conexión ni contraseñas en el log de Actions.
  console.error(describirFallo(error));
  process.exitCode = 1;
}
