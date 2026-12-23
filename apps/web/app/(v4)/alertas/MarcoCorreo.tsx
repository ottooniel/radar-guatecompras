import type { ReactNode } from "react";
import { MarcoV4 } from "@/components/v4/MarcoV4";
import { leerActualizacionSegura } from "@/lib/actualizacion";
import "../../tokens.css";
import "../../v4.css";
import "../oportunidades/alerta/alerta.css";

/** El marco de lo que abre un correo: sin el aviso de datos atrasados. */
export default async function MarcoCorreo({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <MarcoV4
      modulo="op"
      actualizacion={await leerActualizacionSegura()}
      atrasada={false}
    >
      <div className="alerta-correo">
        <p className="marca">Alertas de Radar</p>
        {children}
      </div>
    </MarcoV4>
  );
}
