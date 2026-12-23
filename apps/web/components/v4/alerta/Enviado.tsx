"use client";

import type { Envio } from "@radar-guatecompras/core/alertas";
import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { reenviar } from "@/app/(v4)/oportunidades/alerta/acciones";
import { esFallo, SIN_RESPUESTA_ACCION, sinCaerse } from "@/lib/sin-conexion";
import { useTardanza } from "@/lib/use-tardanza";

const LISTA = new Intl.ListFormat("es", { type: "conjunction" });

/** Lo que queda en lugar del formulario; el foco pasa al título. */
export function Listo({
  titulo,
  children,
}: {
  titulo: string;
  children: ReactNode;
}) {
  const h2 = useRef<HTMLHeadingElement>(null);
  useEffect(() => h2.current?.focus(), []);
  return (
    <div className="listo">
      <h2 className="t-sec" ref={h2} tabIndex={-1}>
        {titulo}
      </h2>
      {children}
    </div>
  );
}

/** «Revisa tu correo», con lo que de verdad pasó con cada envío. */
export function Enviado({
  ver,
  envios,
}: {
  ver: string | null;
  envios: Envio[];
}) {
  const [ultimos, setUltimos] = useState(envios);
  const [aviso, setAviso] = useState("");
  const [espera, setEspera] = useState(60);
  const [enviando, iniciar] = useTransition();
  const tarda = useTardanza(enviando);

  useEffect(() => {
    if (espera <= 0) {
      return;
    }
    const reloj = setTimeout(() => setEspera(espera - 1), 1000);
    return () => clearTimeout(reloj);
  }, [espera]);

  const de = (resultado: Envio["resultado"]) =>
    ultimos.filter((e) => e.resultado === resultado).map((e) => e.correo);
  const enviados = de("enviado");
  const fallidos = de("fallido");
  const sinCupo = de("tope");

  return (
    <Listo titulo="Revisa tu correo">
      <div role="status">
        {enviados.length > 0 && (
          <p>
            Te mandamos un enlace a{" "}
            <b className="strong">{LISTA.format(enviados)}</b>. Las alertas
            empiezan cuando lo abras y confirmes; vence en 48 horas.
          </p>
        )}
        {fallidos.length > 0 && (
          <p>
            No pudimos mandar el enlace a {LISTA.format(fallidos)}. Tu alerta
            quedó guardada: toca «Reenviar enlace» en un momento.
          </p>
        )}
        {sinCupo.length > 0 && (
          <p>
            El enlace para {LISTA.format(sinCupo)} todavía no salió: llegamos al
            límite de correos de hoy. Tu alerta quedó guardada; vuelve mañana y
            toca «Reenviar enlace».
          </p>
        )}
        {de("espera").length > 0 && (
          <p>El enlace salió hace poco. Revisa también el correo no deseado.</p>
        )}
      </div>
      {aviso && (
        <p className="err" role="alert">
          {aviso}
        </p>
      )}
      {tarda && (
        <p className="err" role="alert">
          {SIN_RESPUESTA_ACCION}
        </p>
      )}
      <div className="acts">
        {ver !== null && (
          <button
            type="button"
            className="btn btn-sec solo-js"
            disabled={espera > 0 || enviando}
            onClick={() =>
              iniciar(async () => {
                const r = await sinCaerse(
                  () => reenviar(ver),
                  "mandar el enlace",
                );
                if (esFallo(r)) {
                  setAviso(r.fallo);
                  return;
                }
                if (r.estado === "ok") {
                  setUltimos(r.envios);
                  setAviso("");
                } else if (r.estado === "aviso") {
                  setAviso(r.mensaje);
                }
                setEspera(60);
              })
            }
          >
            {enviando
              ? "Reenviando…"
              : espera > 0
                ? `Reenviar enlace (${espera} s)`
                : "Reenviar enlace"}
          </button>
        )}
        <Link
          className="lnk"
          href={
            ver === null ? "/oportunidades" : `/oportunidades?alerta=${ver}`
          }
        >
          Ir a tu bandeja
        </Link>
      </div>
    </Listo>
  );
}
