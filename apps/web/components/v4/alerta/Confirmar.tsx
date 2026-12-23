"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, type ReactNode } from "react";
import { confirmar } from "@/app/(v4)/alertas/confirmar/acciones";
import { FormularioDeCorreo, Hecho } from "./AccionDeCorreo";
import { guardarAlerta, idDeToken } from "./misAlertas";

const LISTA = new Intl.ListFormat("es", { type: "conjunction" });

export function Confirmar({
  token,
  children,
}: {
  token: string;
  /** El título y el resumen, mientras no se haya confirmado. */
  children: ReactNode;
}) {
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
      <Hecho
        enfocar
        vista={{
          estado: { texto: "Activa", activa: true },
          titulo: "Correo confirmado",
          cuerpo:
            "Puedes darte de baja cuando quieras, desde cualquiera de los avisos.",
          enlace: {
            texto: "Ir a tu bandeja",
            href: `/oportunidades?alerta=${hecho.ver}`,
          },
        }}
      />
    );
  }
  return (
    <>
      {children}
      <FormularioDeCorreo
        accion={accion}
        campos={{ t: token }}
        enviando={enviando}
        boton="Confirmar mi correo"
        botonEnviando="Confirmando…"
        error={hecho?.mensaje}
      />
      <p className="nota">
        Si no pediste esta alerta, ignora el correo: sin tu confirmación no te
        escribimos.
      </p>
    </>
  );
}
