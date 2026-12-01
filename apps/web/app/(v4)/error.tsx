"use client";

import { usePathname, useRouter } from "next/navigation";
import { startTransition } from "react";
import { MarcoV4 } from "@/components/v4/MarcoV4";
import "../tokens.css";
import "../v4.css";

/**
 * «No se pudo consultar», en las dos vistas. Este límite queda por encima del
 * layout de cada vista, por eso pone el marco.
 */
export default function ErrorConsulta({ reset }: { reset: () => void }) {
  const router = useRouter();
  const ruta = usePathname();
  return (
    <MarcoV4
      modulo={ruta.startsWith("/analisis") ? "an" : "op"}
      actualizacion={null}
      atrasada={false}
    >
      <div className="estado" role="alert">
        <h1 className="t-page">No se pudo consultar</h1>
        <p>
          No pudimos conectar con la base de datos. Tus filtros se conservan.
        </p>
        <button
          type="button"
          className="btn btn-pri"
          onClick={() =>
            // reset() solo vuelve a pintar; refresh() repite la consulta.
            startTransition(() => {
              router.refresh();
              reset();
            })
          }
        >
          Reintentar
        </button>
      </div>
    </MarcoV4>
  );
}
