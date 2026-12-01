/**
 * Modalidades con plazo de presentación de ofertas, como patrones ILIKE. Es la
 * única lista: el ETL la usa para deducir el cierre y la web para explicar por
 * qué falta. En las demás (casos de excepción, convenios, ausencia de oferta)
 * la mitad de las adjudicaciones sale antes de la «versión tras la última
 * oferta», así que la regla del cierre no aplica.
 */
export const MODALIDADES_ABIERTAS = [
  "%Oferta Electrónica (Art. 43 LCE Inciso b)%",
  "Cotización%",
  "%Licitación%",
  "%Subasta%",
] as const;

// Solo traduce %, el único comodín que usan los patrones de arriba.
const EXPRESIONES = MODALIDADES_ABIERTAS.map((patron) => {
  const partes = patron
    .split("%")
    .map((parte) => parte.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${partes.join(".*")}$`, "isu");
});

/** Lo mismo que `texto ILIKE ANY (MODALIDADES_ABIERTAS)`, sin ir a la base. */
export function esModalidadAbierta(texto: string | null): boolean {
  return (
    texto !== null && EXPRESIONES.some((expresion) => expresion.test(texto))
  );
}
