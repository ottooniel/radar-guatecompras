import { Barra, Carga, Filas } from "./Base";
/** Bandeja (O1): título, pestañas y la lista de compras. */
export function EsqueletoBandeja() {
  return (
    <Carga titulo="Compras abiertas para tu negocio">
      <Barra ancho="min(28em, 90%)" />
      <div className="skl-tabs">
        <Barra ancho="6em" alto={32} />
        <Barra ancho="9em" alto={32} />
        <Barra ancho="7em" alto={32} />
      </div>
      <Filas n={6} conMonto />
    </Carga>
  );
}
