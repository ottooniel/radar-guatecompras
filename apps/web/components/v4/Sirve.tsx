"use client";

import type { Respuesta } from "@radar-guatecompras/core/alertas";
import { useSearchParams } from "next/navigation";
import {
  startTransition,
  useActionState,
  useEffect,
  useOptimistic,
  useState,
} from "react";
import {
  responder,
  responderSinJs,
} from "@/app/(v4)/oportunidades/(bandeja)/acciones";
import { esFallo, SIN_RESPUESTA, sinCaerse } from "@/lib/sin-conexion";

/** Sin respuesta en este tiempo, la fila avisa que Radar está tardando. */
const LIMITE_MS = 15_000;

interface Estado {
  /** La última respuesta guardada. */
  respuesta: Respuesta | null;
  mensaje: string;
  error: string;
}

/**
 * «¿Te sirve?» de una fila de la bandeja. Sin JS, el formulario hace POST a la
 * acción y Next vuelve a pintar la bandeja. Con JS, el botón queda presionado
 * al instante y, si falla, vuelve a como estaba con el error a la vista.
 */
export function Sirve({
  ver,
  nog,
  inicial,
}: {
  ver: string;
  nog: string;
  inicial: Respuesta | null;
}) {
  const [estado, enviar, enviando] = useActionState(
    async (anterior: Estado, datos: FormData): Promise<Estado> => {
      const r = await sinCaerse(() => responder(datos), "guardar");
      if (esFallo(r) || "error" in r) {
        return {
          ...anterior,
          mensaje: "",
          error: esFallo(r) ? r.fallo : r.error,
        };
      }
      return {
        respuesta: r.respuesta,
        error: "",
        mensaje:
          anterior.respuesta === null || anterior.respuesta === r.respuesta
            ? "Gracias, anotado."
            : r.respuesta === "si"
              ? "Cambiado a: sí te sirve."
              : "Cambiado a: no te sirve.",
      };
    },
    { respuesta: inicial, mensaje: "", error: "" },
  );
  const [actual, marcar] = useOptimistic(estado.respuesta);
  // Las pestañas y páginas de la bandeja reusan esta fila: al cambiar la
  // dirección, «Gracias, anotado.» y el error de antes ya no se muestran.
  const direccion = useSearchParams().toString();
  const [visto, setVisto] = useState({ direccion, estado });
  if (visto.direccion !== direccion) {
    setVisto({ direccion, estado });
  }
  const aviso = visto.estado === estado ? null : estado;
  // Si la acción no responde, React no suelta la fila hasta que termine: al
  // menos se dice. Es una actualización aparte, fuera de la transición.
  const [lenta, setLenta] = useState(false);
  useEffect(() => {
    if (!enviando) {
      return;
    }
    const reloj = setTimeout(() => setLenta(true), LIMITE_MS);
    return () => {
      clearTimeout(reloj);
      setLenta(false);
    };
  }, [enviando]);
  return (
    <form
      action={responderSinJs}
      className="sirve"
      aria-busy={enviando || undefined}
      onSubmit={(evento) => {
        // Con JS va por useActionState; la acción del form queda para sin JS.
        evento.preventDefault();
        const datos = new FormData(
          evento.currentTarget,
          (evento.nativeEvent as SubmitEvent).submitter,
        );
        startTransition(() => {
          marcar(datos.get("respuesta") as Respuesta);
          enviar(datos);
        });
      }}
    >
      <input type="hidden" name="alerta" value={ver} />
      <input type="hidden" name="nog" value={nog} />
      <span className="t-sm" id={`sirve-${nog}`}>
        ¿Te sirve?
      </span>
      {(["si", "no"] as const).map((valor) => (
        <button
          key={valor}
          type="submit"
          name="respuesta"
          value={valor}
          className="btn btn-sec"
          aria-pressed={actual === valor}
          aria-describedby={`sirve-${nog}`}
        >
          {valor === "si" ? "Sí" : "No"}
        </button>
      ))}
      <p className="t-sm sirve-txt">
        <span aria-live="polite">{aviso?.mensaje}</span>{" "}
        <span className="mut">
          Nos ayuda a mejorar tus avisos. No oculta ninguna compra.
        </span>
      </p>
      {lenta && enviando && (
        <p className="err" role="alert">
          {SIN_RESPUESTA}
        </p>
      )}
      {aviso?.error && (
        <p className="err" role="alert">
          {aviso.error}
        </p>
      )}
    </form>
  );
}
