"use client";

import { useEffect } from "react";

/** La sección puede llegar después de que el navegador buscó el ancla. */
export function IrAlAncla({ id }: { id: string }) {
  useEffect(() => {
    if (window.location.hash === `#${id}`) {
      document.getElementById(id)?.scrollIntoView();
    }
  }, [id]);

  return null;
}
