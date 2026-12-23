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
// En noviembre ninguna vigente traía el cierre publicado (los registros reales
// que sí lo traen son de diciembre, fuera del «hoy» de e2e): se les pone uno a
// cuatro reales para ver cada texto. 30534224 ya cerró: sale de la lista.
await client.query(
  `UPDATE tenders AS t SET tender_end = v.f::timestamptz
   FROM (VALUES
     (29956382, '2026-11-24T14:00:00-06:00'),
     (32146396, '2026-11-25T08:00:00-06:00'),
     (28873629, '2026-11-26T09:00:00-06:00'),
     (30534224, '2026-11-24T10:00:00-06:00')
   ) AS v(n, f)
   WHERE t.nog = v.n`,
);
// Ninguna vigente del fixture tiene 5 parecidas, y sin ellas Inicio no trae
// ejemplo: 32146396 (cierra el 25) pasa a la unidad y el rubro de las seis
// adjudicadas de la 52-154.
await client.query(
  `UPDATE tenders SET unit_gcuc = '52-154',
     categoria_aprox = 'Salud e insumos hospitalarios'
   WHERE nog = 32146396`,
);
await client.end();
