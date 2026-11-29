import type { ReactNode } from "react";
import { MarcoV4 } from "@/components/v4/MarcoV4";
import { leerActualizacionSegura } from "@/lib/actualizacion";
import "../../tokens.css";
import "../../v4.css";

export default async function LayoutAnalisis({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <MarcoV4 modulo="an" actualizacion={await leerActualizacionSegura()}>
      {children}
    </MarcoV4>
  );
}
