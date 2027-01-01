"use client";

import Link from "next/link";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { MAX_GUARDADAS } from "@radar-guatecompras/core/parametros";
import { alternarGuardada, useGuardadas } from "./guardadas";
import { PESTANA_ACTIVA } from "./Pendiente";

/** Cierra el aviso a la vista: solo hay uno a la vez. */
let cerrarAviso: (() => void) | undefined;

const SIN_ANUNCIO: { texto: ReactNode; visible: boolean } = {
  texto: "",
  visible: false,
};

export function Guardar({
  nog,
  titulo,
  clase = "btn btn-gh",
  soloIcono = false,
  enGuardados = false,
}: {
  nog: string;
  titulo: string;
  clase?: string;
  /** v6.2: en la fila de la bandeja solo va el ícono (el nombre lo lleva aria-label). */
  soloIcono?: boolean;
  /** En la pestaña «Guardados»: al quitarla, la fila se va con este botón. */
  enGuardados?: boolean;
}) {
  const guardada = useGuardadas()?.includes(nog) ?? false;
  const texto = guardada ? "Guardada" : "Guardar";
  // Solo tras el clic, nunca al cargar: dónde quedó. Se ve si algo salió
  // distinto de lo que dice el botón. Cada clic deja un objeto nuevo: aunque
  // diga lo mismo, los 12 segundos vuelven a empezar.
  const [anuncio, setAnuncio] = useState(SIN_ANUNCIO);
  const caja = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const aviso = caja.current;
    if (!anuncio.visible || aviso === null) {
      return;
    }
    const cerrar = () => setAnuncio(SIN_ANUNCIO);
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
  }, [anuncio]);
  const boton = useRef<HTMLButtonElement>(null);
  const pulsado = useRef(false);
  // Si la fila quitada se va con el foco puesto, lo pasa al botón de la
  // siguiente, al de la anterior o, sin más filas, a la pestaña.
  useLayoutEffect(() => {
    const suyo = boton.current;
    const fila = suyo?.closest("li");
    if (!enGuardados || !fila) {
      return;
    }
    // «Guardados»: al quitar la fila puede que ya no sea la activa.
    const pestana = document.querySelector<HTMLElement>(PESTANA_ACTIVA);
    return () => {
      // React corre esto antes de quitar la fila, y la microtarea, ya sin ella.
      if (!pulsado.current || document.activeElement !== suyo) {
        return;
      }
      const filas = [...fila.parentElement!.children] as HTMLElement[];
      const lugar = filas.indexOf(fila);
      const vecinas = [
        ...filas.slice(lugar + 1),
        ...filas.slice(0, lugar).reverse(),
      ];
      queueMicrotask(() => {
        if (document.activeElement !== document.body) {
          return;
        }
        // `hidden`: las que oculta «Buscar en guardados».
        const vecina = vecinas.find((otra) => otra.isConnected && !otra.hidden);
        const destino =
          vecina?.querySelector<HTMLElement>("button[aria-pressed]") ??
          // Con Atrás se fue la lista entera: ahí no se mueve.
          (pestana?.matches(PESTANA_ACTIVA) ? pestana : null);
        destino?.focus({ preventScroll: true });
      });
    };
  }, [enGuardados]);
  return (
    <>
      <button
        ref={boton}
        type="button"
        className={clase}
        aria-pressed={guardada}
        aria-label={`${texto}: ${titulo}`}
        onClick={() => {
          pulsado.current = true;
          cerrarAviso?.();
          const { guardo, salio } = alternarGuardada(nog);
          setAnuncio({
            visible: !guardo || salio !== null,
            texto: !guardo ? (
              guardada ? (
                "No se pudo quitar: este navegador no dejó guardar el cambio."
              ) : salio !== null ? (
                `No se pudo guardar: ya tienes ${MAX_GUARDADAS} y este navegador no dejó guardar el cambio. Quita una y vuelve a intentarlo.`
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
          });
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
        className={anuncio.visible ? "t-sm aviso-guardar" : "sr"}
        aria-live="polite"
      >
        {anuncio.texto}
      </span>
    </>
  );
}
