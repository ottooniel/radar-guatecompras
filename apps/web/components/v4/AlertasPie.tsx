"use client";
import Link from "next/link";
import { createContext, useContext, type ReactNode } from "react";
const Abiertas = createContext(false);
export function DisponibilidadAlertas({
  abiertas,
  children,
}: {
  abiertas: boolean;
  children: ReactNode;
}) {
  return <Abiertas.Provider value={abiertas}>{children}</Abiertas.Provider>;
}
export function AlertasPie() {
  return useContext(Abiertas) ? (
    <Link href="/oportunidades/alerta">Alertas por correo</Link>
  ) : null;
}
