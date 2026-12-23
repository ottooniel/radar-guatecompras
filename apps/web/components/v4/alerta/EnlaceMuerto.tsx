import { Hecho } from "./AccionDeCorreo";

/** Token inválido, vencido, de otro propósito o de una versión vieja. */
export function EnlaceMuerto() {
  return (
    <div role="alert">
      <Hecho
        vista={{
          titulo: "Este enlace ya no sirve",
          cuerpo:
            "Puede que haya vencido o que la alerta haya cambiado. Usa los enlaces del correo más reciente.",
          enlace: { texto: "Ver concursos abiertos", href: "/oportunidades" },
        }}
      />
    </div>
  );
}
