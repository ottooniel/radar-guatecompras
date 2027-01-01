"use client";

import { useState } from "react";
import { useGuardadas } from "./guardadas";
import { Anuncio } from "./Pendiente";

/**
 * Dice a los lectores de pantalla qué se muestra al cambiar de pestaña, de
 * filtro o de grupo y, al quitar uno en «Guardados», cuántos quedan. Calla en la
 * carga y si solo cambió la lista: al guardar ya habla `Guardar`. Va siempre en la página, fuera de la zona con
 * aria-busy: una región viva solo se anuncia si ya existía al cambiar.
 */
export function AvisoBandeja({
  clave,
  frase,
  nogs,
}: {
  /** Lo que se busca, sin orden ni página. */
  clave: string;
  frase: string;
  /** En «Guardados», los que pidió la página; `null` en las demás pestañas. */
  nogs: string[] | null;
}) {
  const guardadas = useGuardadas();
  // Al volver a «Guardados» la página puede traer la lista de antes: `null`
  // hasta que `Pestanas` pida la de ahora.
  const actual =
    nogs === null || nogs.join() === guardadas?.join() ? frase : null;
  const [visto, setVisto] = useState<{
    clave: string;
    /** `null`: ya cambió lo que se busca y falta decirlo. */
    frase: string | null;
    /** La última lista al día de «Guardados»; `null` si todavía no la hay. */
    nogs: string[] | null;
    /** Se quitó alguno de esa lista y falta decir cuántos quedan. */
    quito: boolean;
    aviso: string;
  }>({ clave, frase, nogs: null, quito: false, aviso: "" });
  const cambio = visto.clave !== clave;
  if (
    cambio ||
    (actual !== null &&
      (actual !== visto.frase || nogs?.join() !== visto.nogs?.join()))
  ) {
    const habla = cambio || visto.frase === null;
    const dice =
      !cambio && visto.quito && nogs?.length === 0
        ? "No quedan concursos guardados."
        : actual;
    setVisto({
      clave,
      frase: actual,
      nogs: actual === null ? null : nogs,
      quito: false,
      aviso: habla ? (dice ?? "") : "",
    });
  } else if (
    actual === null &&
    visto.nogs?.some((nog) => guardadas?.includes(nog) === false)
  ) {
    // Lo que falte por decir ya es de una lista vieja.
    setVisto({ clave, frase: null, nogs: null, quito: true, aviso: "" });
  }
  return (
    <div className="sr" role="status">
      {/* Con `key`, la misma frase otra vez también se anuncia. */}
      <p key={visto.clave}>
        <Anuncio texto={visto.aviso} />
      </p>
    </div>
  );
}
