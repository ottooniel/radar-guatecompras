"use client";

import { useState } from "react";
import { useGuardadas } from "./guardadas";

/**
 * Dice a los lectores de pantalla qué se muestra al cambiar de pestaña, de
 * filtro o de grupo. Calla en la carga y si solo cambió la lista: al guardar o
 * quitar ya habla `Guardar`. Va siempre en la página, fuera de la zona con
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
    aviso: string;
  }>({ clave, frase, aviso: "" });
  const cambio = visto.clave !== clave;
  if (cambio || (actual !== null && actual !== visto.frase)) {
    const habla = cambio || visto.frase === null;
    setVisto({ clave, frase: actual, aviso: habla ? (actual ?? "") : "" });
  }
  return (
    <div className="sr" role="status">
      {/* Con `key`, la misma frase otra vez también se anuncia. */}
      <p key={visto.clave}>{visto.aviso}</p>
    </div>
  );
}
