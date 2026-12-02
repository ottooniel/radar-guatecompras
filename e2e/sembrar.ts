import { crearCliente } from "../packages/etl/src/postgres";
import { crearBaseConFixture } from "../test/base-fixture";
import { AHORA, BASE, urlServidor } from "./entorno";

const client = crearCliente(await crearBaseConFixture(urlServidor(), BASE));
await client.connect();
// Con «hoy» fijo, la carga también es de hoy a las 3:30 a. m. (hora normal).
await client.query("UPDATE etl_runs SET finished_at = $1", [
  `${AHORA.slice(0, 10)}T03:30:00-06:00`,
]);
await client.end();
