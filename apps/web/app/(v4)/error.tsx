"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { MarcoV4 } from "@/components/v4/MarcoV4";
import { almacenSesion, marcarReintento, planReintento } from "@/lib/reintento";
import "../tokens.css";
import "../v4.css";
import "./estados.css";

/** Antes del reintento automático: el primer 500 suele ser un arranque en frío. */
const ESPERA_MS = 2_000;

/**
 * «Radar tardó en responder», en las dos vistas. Reintenta solo una vez por
 * URL a los 2 s; si vuelve a fallar, queda el botón. Este límite queda por
 * encima del layout de cada vista, por eso pone el marco.
 */
export default function ErrorConsulta({ retry }: { retry: () => void }) {
  const ruta = usePathname();
  const q = useSearchParams().get("q")?.trim() ?? "";
  // Se decide al montar; tras el reintento queda en falso: si vuelve a
  // fallar, este mismo límite muestra el botón.
  const [auto, setAuto] = useState(
    () =>
      typeof window !== "undefined" &&
      planReintento(almacenSesion(), urlActual(), Date.now()) === "auto",
  );
  const [pendiente, empezar] = useTransition();

  useEffect(() => {
    if (!auto) {
      return;
    }
    const espera = setTimeout(() => {
      marcarReintento(almacenSesion(), urlActual(), Date.now());
      setAuto(false);
      empezar(() => retry());
    }, ESPERA_MS);
    return () => clearTimeout(espera);
  }, [auto, retry]);

  const reintentando = auto || pendiente;
  return (
    <MarcoV4
      modulo={ruta.startsWith("/analisis") ? "an" : "op"}
      actualizacion={null}
      atrasada={false}
    >
      <div className="estado">
        <div className="estado-alerta" role="alert">
          <h1 className="t-page">Radar tardó en responder</h1>
          <p>
            {q === ""
              ? "Vuelve a intentar; tus filtros siguen aquí."
              : `Vuelve a intentar; tu búsqueda «${q}» sigue aquí.`}
          </p>
        </div>
        <p className="estado-reintento" aria-live="polite">
          {reintentando ? "Reintentando…" : ""}
        </p>
        {!reintentando && (
          <div className="estado-acts">
            <button
              type="button"
              className="btn btn-pri"
              onClick={() => empezar(() => retry())}
            >
              Reintentar
            </button>
          </div>
        )}
      </div>
    </MarcoV4>
  );
}

function urlActual(): string {
  return window.location.pathname + window.location.search;
}
