"use client";

import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

/**
 * Título del detalle (v4.2): se corta en 3 líneas y «Ver título completo» lo
 * abre. El botón solo aparece si el título de verdad se corta; el lector de
 * pantalla lee el título entero siempre (line-clamp no lo esconde). Sin JS
 * no se corta (v4.css, `scripting: enabled`).
 */
/**
 * Va en el HTML del servidor y mide el título antes de que se pinte: si se corta,
 * deja invisible el lugar del botón para que al hidratar nada se mueva. Repite
 * si el título llega después (Suspense) o cargan las fuentes, hasta que React
 * toma el botón y le quita `visibility`.
 */
const RESERVAR =
  "(b=>{const h=b.previousElementSibling,m=()=>{if(b.style.visibility)b.style.display=h.scrollHeight>h.clientHeight+1?'':'none'};m();new ResizeObserver(m).observe(h);document.fonts.ready.then(m)})(document.currentScript.previousElementSibling)";
const SIN_REVELAR = { display: "none", visibility: "hidden" } as const;
const sinCambios = () => () => {};

/** Quita signos que quedarían colgando si el título se corta. */
export function sinSignosColgantes(titulo: string): string {
  return titulo.replace(/[\s;:,.\-–—]+$/u, "").trim();
}

export function TituloColapsable({ titulo }: { titulo: string }) {
  const id = useId();
  const ref = useRef<HTMLHeadingElement>(null);
  // `null`: todavía sin medir en React.
  const [cortado, setCortado] = useState<boolean | null>(null);
  const [completo, setCompleto] = useState(false);
  // El script solo corre en el HTML del servidor, no al navegar dentro del sitio.
  const delServidor = useSyncExternalStore(
    sinCambios,
    () => false,
    () => true,
  );
  const mostrado = cortado && !completo ? sinSignosColgantes(titulo) : titulo;
  useLayoutEffect(() => {
    const h1 = ref.current;
    if (h1 === null) {
      return;
    }
    const medir = () => {
      if (h1.dataset.full === "true") {
        return;
      }
      const visible = h1.textContent;
      // Escribir el mismo texto borraría lo que la persona tenga seleccionado.
      const recortado = visible !== titulo;
      if (recortado) {
        h1.textContent = titulo;
      }
      setCortado(h1.scrollHeight > h1.clientHeight + 1);
      if (recortado) {
        h1.textContent = visible;
      }
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(h1);
    // La fuente final puede sumar líneas sin cambiar la caja, ya cortada en 3, y
    // el observador no avisa. Safari no dispara `loadingdone`: se usa `ready`.
    let vigente = true;
    void document.fonts.ready.then(() => {
      if (vigente) {
        medir();
      }
    });
    return () => {
      vigente = false;
      observador.disconnect();
    };
  }, [titulo]);
  return (
    <>
      <h1 ref={ref} id={id} className="t-page ttl" data-full={completo}>
        {mostrado}
      </h1>
      {(cortado !== false || completo) && (
        <button
          type="button"
          className="lnk t-sm ttl-b"
          aria-expanded={completo}
          aria-controls={id}
          onClick={() => setCompleto(!completo)}
          style={cortado === null ? SIN_REVELAR : undefined}
          suppressHydrationWarning
        >
          {completo ? "Ver menos" : "Ver título completo"}
        </button>
      )}
      {delServidor && <script dangerouslySetInnerHTML={{ __html: RESERVAR }} />}
    </>
  );
}
