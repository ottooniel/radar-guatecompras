import type { ReactNode } from "react";
import { Marco } from "@/components/Marco";
import { leerActualizacionSegura } from "@/lib/actualizacion";
import "../globals.css";

/** Búsqueda y ficha actuales (diseño v3) hasta que las reemplacen las vistas v4. */
export default async function LayoutV3({ children }: { children: ReactNode }) {
  return (
    <Marco actualizacion={await leerActualizacionSegura()}>{children}</Marco>
  );
}
