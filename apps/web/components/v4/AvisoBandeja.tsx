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
  const [visto, setVisto] = useState({ clave, frase, aviso: "" });
  // Al volver a «Guardados» la página puede traer la lista de antes: calla
  // hasta que `Pestanas` pida la de ahora.
  const alDia = nogs === null || nogs.join() === guardadas?.join();
  if (alDia && (visto.clave !== clave || visto.frase !== frase)) {
    setVisto({ clave, frase, aviso: visto.clave === clave ? "" : frase });
  }
  return (
    <div className="sr" role="status">
      {/* Con `key`, la misma frase otra vez también se anuncia. */}
      <p key={visto.clave}>{visto.aviso}</p>
    </div>
  );
}
