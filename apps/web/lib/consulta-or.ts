/** Parte una pregunta en términos: comas, «OR» o saltos. */
export function terminosDe(q: string): string[] {
  return q
    .split(/\s+OR\s+|,|\n/iu)
    .map((t) => t.trim())
    .filter((t) => t !== "");
}

export function usaCualquiera(q: string): boolean {
  return /\sOR\s/i.test(q) || q.includes(",");
}

/** Arma `q` para la URL: AND con espacios, OR con « OR ». */
export function consultaDeTerminos(texto: string, cualquiera: boolean): string {
  const terminos = terminosDe(texto);
  if (terminos.length === 0) {
    return "";
  }
  return cualquiera ? terminos.join(" OR ") : terminos.join(" ");
}

/** Texto visible: sin el operador OR. */
export function textoVisible(q: string): string {
  return usaCualquiera(q) ? terminosDe(q).join(", ") : q;
}
