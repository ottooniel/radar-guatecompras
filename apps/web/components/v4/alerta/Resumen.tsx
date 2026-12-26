import type { Alerta } from "@radar-guatecompras/core/alertas";
import { MODALIDADES } from "@radar-guatecompras/core/modalidades";
import type { ReactNode } from "react";

const LISTA = new Intl.ListFormat("es", { type: "conjunction" });

/** Lo que busca una alerta, en las páginas que abren sus correos. */
export function Resumen({
  alerta,
  unidades,
}: {
  alerta: Pick<
    Alerta,
    | "palabras"
    | "excluir"
    | "departamentos"
    | "modalidades"
    | "rubros"
    | "frecuencia"
  >;
  /** Nombres de las unidades compradoras elegidas. */
  unidades: string[];
}) {
  const modalidades = MODALIDADES.filter((m) =>
    alerta.modalidades.includes(m.patron),
  ).map((m, i) => (i === 0 ? m.corto : m.corto.toLowerCase()));
  return (
    <dl className="resumen">
      <Fila nombre="Vendes">{LISTA.format(alerta.palabras)}</Fila>
      <Fila nombre="Departamento del comprador">
        {alerta.departamentos.length === 0
          ? "Todo el país"
          : LISTA.format(alerta.departamentos)}
      </Fila>
      <Fila nombre="No te avisamos de">
        {alerta.excluir.length === 0
          ? "Nada excluido"
          : LISTA.format(alerta.excluir)}
      </Fila>
      <Fila nombre="Modalidades">
        {modalidades.length === 0 ? "Todas" : LISTA.format(modalidades)}
      </Fila>
      {alerta.rubros.length > 0 && (
        <Fila nombre="Rubro aproximado">{alerta.rubros.join("; ")}</Fila>
      )}
      {unidades.length > 0 && (
        <Fila nombre="Unidades compradoras">{unidades.join("; ")}</Fila>
      )}
      <Fila nombre="Cada cuánto">
        {alerta.frecuencia === "diaria" ? "Diario" : "Semanal, los lunes"}
      </Fila>
    </dl>
  );
}

function Fila({ nombre, children }: { nombre: string; children: ReactNode }) {
  return (
    <div>
      <dt>{nombre}</dt>
      <dd>{children}</dd>
    </div>
  );
}
