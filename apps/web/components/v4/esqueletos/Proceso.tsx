import { Barra, Carga } from "./Base";
/** Proceso: ruta, título, entidad y las cuatro cifras. */
export function EsqueletoProceso() {
  return (
    <Carga tituloSinJs="Ficha del proceso">
      <Barra ancho="10em" />
      <Barra ancho="min(30em, 95%)" alto={28} />
      <Barra ancho="min(20em, 70%)" alto={28} />
      <Barra ancho="min(24em, 80%)" />
      <div className="skl-datos">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i}>
            <Barra ancho="8em" />
            <Barra ancho="10em" alto={20} />
          </div>
        ))}
      </div>
    </Carga>
  );
}
