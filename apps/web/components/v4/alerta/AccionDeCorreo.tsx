"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, type ReactNode } from "react";

export interface Vista {
  titulo: string;
  cuerpo: string;
  /** Punto y texto sobre el título. */
  estado?: { texto: string; activa?: boolean };
  enlace?: { texto: string; href: string };
}

export type ResultadoDeAccion = Vista | { error: string };

/**
 * Lo que abre un enlace del correo: la acción va en un POST desde este botón,
 * nunca al abrir la página (los antivirus abren los enlaces).
 */
export function AccionDeCorreo({
  accion,
  campos,
  antes,
  boton,
  botonEnviando,
  children,
}: {
  accion: (
    anterior: ResultadoDeAccion | null,
    datos: FormData,
  ) => Promise<ResultadoDeAccion>;
  campos: Record<string, string>;
  antes: Vista;
  boton: string;
  /** El texto del botón mientras envía: «Pausando…». */
  botonEnviando: string;
  /** Va bajo el texto mientras no se haya confirmado. */
  children?: ReactNode;
}) {
  const [hecho, enviar, enviando] = useActionState(accion, null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const listo = hecho !== null && !("error" in hecho);
  const vista = listo ? hecho : antes;

  useEffect(() => {
    if (listo) {
      titulo.current?.focus();
    }
  }, [listo]);

  return (
    <div className="ok">
      <Contenido vista={vista} titulo={titulo} />
      {!listo && (
        <>
          {children}
          <form action={enviar} aria-busy={enviando || undefined}>
            {Object.entries(campos).map(([nombre, valor]) => (
              <input key={nombre} type="hidden" name={nombre} value={valor} />
            ))}
            <button className="btn btn-pri" type="submit" disabled={enviando}>
              {enviando ? botonEnviando : boton}
            </button>
            {hecho && "error" in hecho && (
              <p className="err" role="alert">
                {hecho.error}
              </p>
            )}
          </form>
        </>
      )}
    </div>
  );
}

export function Contenido({
  vista,
  titulo,
}: {
  vista: Vista;
  titulo?: React.Ref<HTMLHeadingElement>;
}) {
  return (
    <>
      {vista.estado && (
        <p className={vista.estado.activa ? "st st-open" : "st"}>
          {vista.estado.texto}
        </p>
      )}
      <h1 className="t-page" ref={titulo} tabIndex={-1}>
        {vista.titulo}
      </h1>
      <p>{vista.cuerpo}</p>
      {vista.enlace && (
        <p>
          <Link className="lnk" href={vista.enlace.href}>
            {vista.enlace.texto}
          </Link>
        </p>
      )}
    </>
  );
}
