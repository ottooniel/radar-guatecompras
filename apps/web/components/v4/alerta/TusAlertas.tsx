"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { reenviar } from "@/app/(v4)/oportunidades/alerta/acciones";
import { esFallo, SIN_RESPUESTA_ACCION, sinCaerse } from "@/lib/sin-conexion";
import { useTardanza } from "@/lib/use-tardanza";
import { Pendiente } from "../Pendiente";
import { guardarAlerta, idDeToken, useMisAlertas } from "./misAlertas";

export interface AlertaActual {
  ver: string;
  nombre: string;
  zona: string;
}

/** La columna «Tus alertas»: las que guardó este navegador. */
export function TusAlertas({ actual }: { actual?: AlertaActual }) {
  const guardadas = useMisAlertas();
  const id = actual && idDeToken(actual.ver);

  useEffect(() => {
    if (actual && id) {
      guardarAlerta({
        id,
        ver: actual.ver,
        nombre: actual.nombre,
        zona: actual.zona,
      });
    }
  }, [actual, id]);

  // La actual va aunque este navegador todavía no la tenga (o sin JS).
  const lista =
    actual && !guardadas.some((a) => a.id === id)
      ? [{ ...actual, id: id! }, ...guardadas]
      : guardadas;
  if (lista.length === 0) {
    return null;
  }
  const editar = guardadas.find((a) => a.id === id)?.editar;
  return (
    <div className="alertas">
      <h2 className="t-sec">Tus alertas</h2>
      <ul className="al">
        {lista.map((a) => (
          <li key={a.id}>
            <Link
              className="al-b"
              href={`/oportunidades?alerta=${a.ver}`}
              aria-current={a.id === id ? "page" : undefined}
              prefetch={false}
            >
              <span className="al-n">{a.nombre}</span>
              <span className="al-z">{a.zona}</span>
              <Pendiente zona="panel-compras" />
            </Link>
          </li>
        ))}
      </ul>
      {editar && (
        <Link
          className="lnk"
          href={`/oportunidades/alerta/editar?t=${editar}`}
          prefetch={false}
        >
          Editar esta alerta
          <Pendiente zona="panel-compras" />
        </Link>
      )}
    </div>
  );
}

export function SinConfirmar({ ver }: { ver: string }) {
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");
  const [enviando, iniciar] = useTransition();
  const tarda = useTardanza(enviando);
  return (
    <div className="t-sm">
      <p>Falta confirmar el correo: abre el enlace que te mandamos.</p>
      <button
        type="button"
        className="lnk"
        disabled={enviando}
        aria-busy={enviando || undefined}
        onClick={() =>
          iniciar(async () => {
            const r = await sinCaerse(() => reenviar(ver), "mandar el enlace");
            setMensaje("");
            setError("");
            if (esFallo(r)) {
              setError(r.fallo);
            } else if (r.estado === "aviso") {
              setError(r.mensaje);
            } else if (r.estado === "ok") {
              const resultados = r.envios.map((e) => e.resultado);
              if (resultados.includes("tope")) {
                setError(
                  "Llegamos al límite de correos de hoy. Inténtalo mañana.",
                );
              } else if (resultados.includes("fallido")) {
                setError("No pudimos mandarlo. Inténtalo en un momento.");
              } else {
                setMensaje(
                  resultados.includes("espera")
                    ? "Acaba de salir uno. Espera un minuto."
                    : "Enlace reenviado.",
                );
              }
            }
          })
        }
      >
        {enviando ? "Reenviando…" : "Reenviar enlace"}
      </button>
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
