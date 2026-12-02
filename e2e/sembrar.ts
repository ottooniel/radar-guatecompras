import { crearCliente } from "../packages/etl/src/postgres";
import { crearBaseConFixture } from "../test/base-fixture";
import { AHORA, BASE, urlServidor } from "./entorno";

const client = crearCliente(await crearBaseConFixture(urlServidor(), BASE));
await client.connect();
// Con «hoy» fijo, la carga también es de hoy a las 3:30 a. m. (hora normal).
await client.query("UPDATE etl_runs SET finished_at = $1", [
  `${AHORA.slice(0, 10)}T03:30:00-06:00`,
]);
// El fixture no tiene una compra vigente con 2 a 4 parecidas: 25454005
// (vigente, real) pasa a la unidad y el rubro de 29921414 y 29921422, las dos
// adjudicadas de la 6-1, para ver el detalle con valores observados.
await client.query(
  `UPDATE tenders SET unit_gcuc = '6-1',
     categoria_aprox = 'Salud e insumos hospitalarios'
   WHERE nog = 25454005`,
);
await client.end();
