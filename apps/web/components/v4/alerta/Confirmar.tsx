"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { confirmar } from "@/app/(v4)/alertas/confirmar/acciones";
import { guardarAlerta, idDeToken } from "./misAlertas";

const LISTA = new Intl.ListFormat("es", { type: "conjunction" });

export function Confirmar({ token }: { token: string }) {
  const [hecho, accion, enviando] = useActionState(confirmar, null);
  const router = useRouter();

  // Guarda la alerta en este navegador y lleva a su bandeja.
  useEffect(() => {
    if (hecho?.ok) {
      guardarAlerta({
        id: idDeToken(hecho.ver),
        ver: hecho.ver,
        ...(hecho.editar !== undefined && { editar: hecho.editar }),
        nombre: hecho.nombre,
        zona:
          hecho.departamentos.length === 0
            ? "Todo el país"
            : LISTA.format(hecho.departamentos),
      });
      // Los demás se quedan a leer el aviso de la baja.
      if (hecho.editar !== undefined) {
        router.replace(`/oportunidades?alerta=${hecho.ver}`);
      }
    }
  }, [hecho, router]);

  if (hecho?.ok) {
    return (
      <div role="status">
        <p>Correo confirmado.</p>
        {hecho.editar === undefined && (
          <p>
            Puedes darte de baja cuando quieras, desde cualquiera de los avisos.
          </p>
        )}
        <p>
          <Link className="lnk" href={`/oportunidades?alerta=${hecho.ver}`}>
            Ir a tu bandeja
          </Link>
        </p>
      </div>
    );
  }
  return (
    <form action={accion} aria-busy={enviando || undefined}>
      <input type="hidden" name="t" value={token} />
      <button className="btn btn-pri" type="submit" disabled={enviando}>
        {enviando ? "Confirmando…" : "Confirmar mi correo"}
      </button>
      {hecho && (
        <p className="err" role="alert">
          {hecho.mensaje}
        </p>
      )}
    </form>
  );
}
