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
  pie,
  children,
}: {
  accion: (
    anterior: ResultadoDeAccion | null,
    datos: FormData,
  ) => Promise<ResultadoDeAccion>;
  campos: Record<string, string>;
  antes: Pick<Vista, "titulo"> & { cuerpo: ReactNode };
  boton: string;
  /** El texto del botón mientras envía: «Pausando…». */
  botonEnviando: string;
  /** La nota del final. */
  pie: string;
  /** El resumen: va bajo el texto mientras no se haya confirmado. */
  children?: ReactNode;
}) {
  const [hecho, enviar, enviando] = useActionState(accion, null);
  if (hecho !== null && !("error" in hecho)) {
    return <Hecho vista={hecho} enfocar />;
  }
  return (
    <>
      <h1>{antes.titulo}</h1>
      <p className="lead">{antes.cuerpo}</p>
      {children}
      <FormularioDeCorreo
        accion={enviar}
        campos={campos}
        enviando={enviando}
        boton={boton}
        botonEnviando={botonEnviando}
        error={hecho?.error}
      />
      <p className="nota">{pie}</p>
    </>
  );
}

/** El botón que sí cambia algo, con el porqué. */
export function FormularioDeCorreo({
  accion,
  campos,
  enviando,
  boton,
  botonEnviando,
  error,
}: {
  accion: (datos: FormData) => void;
  campos: Record<string, string>;
  enviando: boolean;
  boton: string;
  botonEnviando: string;
  error?: string;
}) {
  return (
    <form action={accion} aria-busy={enviando || undefined}>
      {Object.entries(campos).map(([nombre, valor]) => (
        <input key={nombre} type="hidden" name={nombre} value={valor} />
      ))}
      <p className="mut">
        Algunos programas de correo abren los enlaces por su cuenta para
        revisarlos. Por eso nada cambia hasta que toques el botón.
      </p>
      <button className="btn btn-pri" type="submit" disabled={enviando}>
        {enviando ? botonEnviando : boton}
      </button>
      {error && (
        <p className="err" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

/** La tarjeta de «ya quedó», o de un enlace que no sirve. */
export function Hecho({
  vista,
  enfocar = false,
}: {
  vista: Vista;
  /** Tras tocar el botón, el foco pasa al título. */
  enfocar?: boolean;
}) {
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (enfocar) {
      titulo.current?.focus();
    }
  }, [enfocar]);
  return (
    <div className="hecho">
      {vista.estado && (
        <p className={vista.estado.activa ? "st st-open" : "st"}>
          {vista.estado.texto}
        </p>
      )}
      <h1 ref={titulo} tabIndex={-1}>
        {vista.titulo}
      </h1>
      <p>{vista.cuerpo}</p>
      {vista.enlace && (
        <Link className="btn btn-pri" href={vista.enlace.href}>
          {vista.enlace.texto}
        </Link>
      )}
    </div>
  );
}
