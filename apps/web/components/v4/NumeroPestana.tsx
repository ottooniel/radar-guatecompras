/**
 * El conteo de una pestaña. Empieza con un espacio duro porque NVDA une los
 * textos del enlace: sin él lee «Procesos28». Va aquí, en el HTML del servidor,
 * y no en un aria-label puesto al hidratar, que NVDA no siempre ve. El espacio
 * no ocupa lugar: lo quita `word-spacing` en tokens.css.
 */
export function NumeroPestana({ n }: { n: number }) {
  return <span className="n">{`\u00a0${n.toLocaleString("en-US")}`}</span>;
}
