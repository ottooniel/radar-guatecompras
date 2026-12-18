"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { renovarEnlaces } from "@/app/(v4)/oportunidades/alerta/acciones";
import { esFallo, SIN_RESPUESTA_ACCION, sinCaerse } from "@/lib/sin-conexion";
import { useTardanza } from "@/lib/use-tardanza";
import { guardarAlerta, idDeToken, useMisAlertas } from "./misAlertas";

/** Para cuando un enlace de la alerta llegó a quien no debía. */
export function CambiarEnlaces({ token }: { token: string }) {
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");
  const [enviando, iniciar] = useTransition();
  const tarda = useTardanza(enviando);
  const [porConfirmar, setPorConfirmar] = useState(false);
  const router = useRouter();
  const guardada = useMisAlertas().find((a) => a.id === idDeToken(token));
  return (
    <div className="enlaces">
      <p className="t-sm mut">
        ¿Compartiste un enlace de esta alerta con quien no debías? Cámbialos:
        los de antes dejan de servir.
      </p>
      {porConfirmar && (
        <p className="t-sm">
          Los demás destinatarios pierden su enlace de ver hasta el próximo
          aviso.
        </p>
      )}
      <button
        type="button"
        className="lnk"
        disabled={enviando}
        onClick={() => {
          if (!porConfirmar) {
            setPorConfirmar(true);
            return;
          }
          iniciar(async () => {
            const r = await sinCaerse(
              () => renovarEnlaces(token),
              "cambiar los enlaces",
            );
            if (esFallo(r) || !r.ok) {
              setMensaje("");
              setError(esFallo(r) ? r.fallo : r.mensaje);
              return;
            }
            setError("");
            guardarAlerta({
              id: idDeToken(r.ver),
              ver: r.ver,
              editar: r.editar,
              nombre: guardada?.nombre ?? "Tu alerta",
              zona: guardada?.zona ?? "",
            });
            setMensaje("Listo: los enlaces de antes ya no sirven.");
            setPorConfirmar(false);
            router.replace(`/oportunidades/alerta/editar?t=${r.editar}`);
          });
        }}
      >
        {porConfirmar ? "Sí, cambiar mis enlaces" : "Cambiar mis enlaces"}
      </button>
      {porConfirmar && (
        <button
          type="button"
          className="lnk"
          onClick={() => setPorConfirmar(false)}
        >
          Cancelar
        </button>
      )}
      {mensaje && <p role="status">{mensaje}</p>}
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
      {tarda && (
        <p className="err" role="alert">
          {SIN_RESPUESTA_ACCION}
        </p>
      )}
    </div>
  );
}
