import { Barra, Carga, Filas } from "./Base";
/** Explorar (A1): pregunta, fichas, cifras y tabla. */
export function EsqueletoExplorar() {
  return (
    <Carga titulo="Análisis de compras públicas">
      <Barra ancho="min(40em, 100%)" alto={44} />
      <div className="skl-botones">
        <Barra ancho="8em" alto={32} />
        <Barra ancho="10em" alto={32} />
        <Barra ancho="6em" alto={32} />
      </div>
      <div className="skl-datos">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i}>
            <Barra ancho="7em" />
            <Barra ancho="5em" alto={30} />
          </div>
        ))}
      </div>
      <Filas n={5} />
    </Carga>
  );
}
