import type { ReactNode } from "react";
import { MarcoV4 } from "@/components/v4/MarcoV4";
import { leerActualizacionSegura } from "@/lib/actualizacion";
import "../../tokens.css";
import "../../v4.css";

export default async function LayoutOportunidades({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <MarcoV4 modulo="op" actualizacion={await leerActualizacionSegura()}>
      {children}
    </MarcoV4>
  );
}
