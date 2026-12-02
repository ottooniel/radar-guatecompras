type Consulta = (...args: never[]) => Promise<unknown>;

/**
 * Un cliente de pg dentro de una transacción, con la forma de un Pool para
 * las funciones de core (`D`, el tipo que piden). Las consultas que core lanza
 * en paralelo (Promise.all) se encolan: pg no admite dos a la vez en el mismo
 * cliente. Sin tipos de pg: test/ no tiene la dependencia.
 */
export function enSerie<D>(client: { query: Consulta }): D {
  let cola: Promise<unknown> = Promise.resolve();
  const query = (...args: never[]) => {
    const siguiente = cola.then(() => client.query(...args));
    cola = siguiente.catch(() => undefined);
    return siguiente;
  };
  return { query } as D;
}
