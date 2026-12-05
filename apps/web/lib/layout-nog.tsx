import { existeNog } from "@radar-guatecompras/core/consultas";
import { leerNog } from "@radar-guatecompras/core/parametros";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { obtenerPool } from "./db";

/**
 * Layout de /oportunidades/[nog] y /analisis/proceso/[nog]. Queda fuera del
 * esqueleto de loading.tsx: un NOG que no está en Radar responde 404 antes de
 * que empiece la transmisión (después ya no se puede cambiar el estado).
 */
export default async function LayoutNog({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ nog: string }>;
}) {
  const leido = leerNog((await params).nog);
  if (!leido.ok || !(await existeNog(obtenerPool(), leido.nog))) {
    notFound();
  }
  return children;
}
