/** PostgreSQL puede separar incluso «5,000» en «5» y «000».
 * Con separadores, evita atribuir toda la expresión a los productos. */
export function puedeRepartirse(expresion: string): boolean {
  return /[^\p{L}\p{M}\p{N}]/u.test(expresion);
}
