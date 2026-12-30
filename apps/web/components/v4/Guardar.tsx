"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MAX_GUARDADAS } from "@radar-guatecompras/core/parametros";
import { alternarGuardada, useGuardadas } from "./guardadas";

/** Cierra el aviso a la vista: solo hay uno a la vez. */
let cerrarAviso: (() => void) | undefined;

export function Guardar({
  nog,
  titulo,
  clase = "btn btn-gh",
  soloIcono = false,
}: {
  nog: string;
  titulo: string;
  clase?: string;
  /** v6.2: en la fila de la bandeja solo va el ícono (el nombre lo lleva aria-label). */
  soloIcono?: boolean;
}) {
  const guardada = useGuardadas()?.includes(nog) ?? false;
  const texto = guardada ? "Guardada" : "Guardar";
  // Solo tras el clic, nunca al cargar: dónde quedó. Se ve si algo salió
  // distinto de lo que dice el botón.
  const [anuncio, setAnuncio] = useState<ReactNode>("");
  const [visible, setVisible] = useState(false);
  const caja = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const aviso = caja.current;
    if (!visible || aviso === null) {
      return;
    }
    const cerrar = () => {
      setVisible(false);
      setAnuncio("");
    };
    cerrarAviso = cerrar;
    // Como popover sale de `.rg`: en navegadores sin las reglas nuevas de
    // `container-type`, un `fixed` queda al final de la página.
    aviso.setAttribute("popover", "manual");
    aviso.showPopover?.();
    const espera = setTimeout(() => {
      // Con el foco en su enlace, espera a que salga.
      if (aviso.contains(document.activeElement)) {
        aviso.addEventListener("focusout", cerrar, { once: true });
      } else {
        cerrar();
      }
    }, 12_000);
    return () => {
      clearTimeout(espera);
      aviso.removeEventListener("focusout", cerrar);
      aviso.removeAttribute("popover");
      if (cerrarAviso === cerrar) {
        cerrarAviso = undefined;
      }
    };
  }, [visible, anuncio]);
  return (
    <>
      <button
        type="button"
        className={clase}
        aria-pressed={guardada}
        aria-label={`${texto}: ${titulo}`}
        onClick={() => {
          cerrarAviso?.();
          const { guardo, salio } = alternarGuardada(nog);
          setVisible(!guardo || salio !== null);
          setAnuncio(
            !guardo ? (
              guardada ? (
                "No se pudo quitar: este navegador no dejó guardar el cambio."
              ) : (
                "Guardada solo hasta que recargues: este navegador no dejó guardarla. Copia el enlace si la quieres conservar."
              )
            ) : guardada ? (
              ""
            ) : salio !== null ? (
              <>
                Guardada. Ya tenías {MAX_GUARDADAS}: salió la más antigua,{" "}
                <Link href={`/oportunidades/${salio}`}>NOG {salio}</Link>.
              </>
            ) : (
              "Guardada en la pestaña Guardados, solo en este navegador."
            ),
          );
        }}
      >
        <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
          <path
            className="i-mark"
            d="M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1z"
          />
        </svg>
        {soloIcono ? null : texto}
      </button>
      <span
        ref={caja}
        className={visible ? "t-sm aviso-guardar" : "sr"}
        aria-live="polite"
      >
        {anuncio}
      </span>
    </>
  );
}
