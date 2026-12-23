import { Barra, Carga } from "./Base";
/** Detalle (O2): volver, estado, título, quién compra y los datos clave. */
export function EsqueletoDetalle() {
  return (
    <Carga tituloSinJs="Detalle de la compra">
      <Barra ancho="12em" />
      <Barra ancho="10em" />
      <Barra ancho="min(30em, 95%)" alto={28} />
      <Barra ancho="min(22em, 70%)" alto={28} />
      <Barra ancho="min(26em, 85%)" />
      <div className="skl-botones">
        <Barra ancho="9em" alto={44} />
        <Barra ancho="9em" alto={44} />
      </div>
      <div className="skl-datos">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i}>
            <Barra ancho="8em" />
            <Barra ancho="12em" alto={20} />
          </div>
        ))}
      </div>
    </Carga>
  );
}
