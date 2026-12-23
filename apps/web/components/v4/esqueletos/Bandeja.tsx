import { Barra, Carga, Filas } from "./Base";
/** Bandeja: título, buscador, pestañas y la lista de compras. */
export function EsqueletoBandeja() {
  return (
    <Carga titulo="Concursos abiertos">
      <Barra ancho="min(28em, 90%)" />
      <Barra ancho="100%" alto={48} />
      <div className="skl-tabs">
        <Barra ancho="13%" alto={44} />
        <Barra ancho="24%" alto={44} />
        <Barra ancho="18%" alto={44} />
        <Barra ancho="18%" alto={44} />
      </div>
      <Filas n={6} conMonto />
    </Carga>
  );
}
