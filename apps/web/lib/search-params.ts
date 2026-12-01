export type ParametrosPagina = Promise<
  Record<string, string | string[] | undefined>
>;

export async function aSearchParams(
  searchParams: ParametrosPagina,
): Promise<URLSearchParams> {
  const crudos = await searchParams;
  const search = new URLSearchParams();
  for (const [clave, valor] of Object.entries(crudos)) {
    if (Array.isArray(valor)) {
      for (const parte of valor) {
        search.append(clave, parte);
      }
    } else if (valor !== undefined) {
      search.append(clave, valor);
    }
  }
  return search;
}
