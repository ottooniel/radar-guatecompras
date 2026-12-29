"use client";

import { sinRepetidas } from "@radar-guatecompras/core/alerta-borrador";
import { useRef } from "react";
import { Icono } from "../iconos";
import { MAX_TEXTO_LISTA } from "./valores";

/**
 * Palabras como etiquetas y un campo para sumar otra. Lo que sigue escrito en
 * el campo también cuenta: quien no toca «Agregar» no pierde nada. Sin
 * JavaScript es un campo normal, con todas separadas por comas.
 */
export function CampoPalabras({
  id,
  name,
  etiqueta,
  lista,
  agregar,
  ejemplo,
  palabras,
  texto,
  separar,
  onCambio,
  describe,
  error,
}: {
  id: string;
  name: string;
  etiqueta: string;
  /** Nombre de la lista de etiquetas. */
  lista: string;
  /** Nombre del botón: hay uno por campo. */
  agregar: string;
  ejemplo: string;
  palabras: string[];
  texto: string;
  separar: (texto: string) => string[];
  onCambio: (palabras: string[], texto: string) => void;
  describe: string;
  /** El id del aviso, si lo hay. */
  error?: string;
}) {
  const campo = useRef<HTMLInputElement>(null);
  const sumar = (escrito: string, queda = "") =>
    onCambio(sinRepetidas([...palabras, ...separar(escrito)]), queda);
  const quitar = (palabra: string) => {
    onCambio(
      palabras.filter((p) => p !== palabra),
      texto,
    );
    campo.current?.focus();
  };
  return (
    <div className="palabras">
      {palabras.length > 0 && (
        <ul aria-label={lista}>
          {palabras.map((p) => (
            <li className="tok" key={p}>
              {p}
              <button
                type="button"
                aria-label={`Quitar ${p}`}
                onClick={() => quitar(p)}
              >
                <Icono nombre="x" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className="sr" htmlFor={id}>
        {etiqueta}
      </label>
      <input
        ref={campo}
        id={id}
        name={name}
        type="text"
        autoComplete="off"
        enterKeyHint="done"
        maxLength={MAX_TEXTO_LISTA}
        placeholder={ejemplo}
        value={texto}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${describe} ${error}` : describe}
        onChange={(e) => {
          // La coma y no la tecla: los teclados de Android no dicen cuál fue.
          const escrito = e.target.value;
          // La de los miles no separa: «5,000». Si aún puede serlo, espera.
          const coma =
            [...escrito.matchAll(/,(?!(?<=\d,)(?:\d{3}(?!\d)|\d{0,2}$))/gu)].at(
              -1,
            )?.index ?? -1;
          if (coma === -1) {
            onCambio(palabras, escrito);
          } else {
            sumar(escrito.slice(0, coma), escrito.slice(coma + 1).trimStart());
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            sumar(texto);
          } else if (e.key === "Backspace" && texto === "" && !e.repeat) {
            // Sostenida solo borra lo escrito: cada etiqueta pide su pulsación.
            onCambio(palabras.slice(0, -1), "");
          }
        }}
      />
      <button
        type="button"
        className="btn btn-sec solo-js"
        aria-label={agregar}
        onClick={() => {
          sumar(texto);
          campo.current?.focus();
        }}
      >
        Agregar
      </button>
    </div>
  );
}
