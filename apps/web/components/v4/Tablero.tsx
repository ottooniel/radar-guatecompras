import { Suspense } from "react";
import { TableroAncla } from "./TableroAncla";
import Link from "next/link";
import {
  formatoEntero as numero,
  formatoFecha,
} from "@radar-guatecompras/core/formato";
import { aNombre, unidadYEntidad } from "@radar-guatecompras/core/titulo";
import { rotuloModalidad } from "@/lib/compras";
import {
  registrarErrorTablero,
  leerTablero,
  type DatosTablero,
} from "@/lib/tablero";
import { EnlaceAResultados, Pregunta } from "./ExplorarCliente";
import { PasarFoco } from "./Pendiente";
import { PestanasPanel } from "./PestanasPanel";
import { SelectCustom } from "./SelectCustom";

const mes = (valor: string) =>
  new Date(valor + "-01T12:00Z").toLocaleDateString("es-GT", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
const monto = (valor: number | string | null) =>
  valor === null ? "Sin dato" : "Q" + numero(Math.round(Number(valor)));

export function Tablero({ modalidad }: { modalidad: string | null }) {
  return (
    <div className="exp tablero">
      <h1 className="t-page">Análisis de compras públicas</h1>
      <div className="entrada">
        <Pregunta
          q=""
          placeholder="Ej.: guantes"
          ocultos={
            modalidad ? [["modalidad", modalidad]] : [["pestana", "procesos"]]
          }
        />
        <EnlaceAResultados className="lnk" href="/analisis?pestana=procesos">
          Ver todos los procesos
        </EnlaceAResultados>
      </div>

      <TableroAncla />
      <Suspense
        fallback={
          <>
            <noscript>
              <style>{".tablero .tablero-carga{display:none}"}</style>
              <p className="aviso-js">Esta página necesita JavaScript.</p>
            </noscript>
            <div className="tablero-carga" role="status">
              Cargando cifras…
            </div>
          </>
        }
      >
        <Contenido modalidad={modalidad} />
      </Suspense>
      <section id="calc">
        <h2 className="t-sec">Cómo calculamos las cifras</h2>
        <p>
          Contamos procesos adjudicados con días en evaluación, desde el cierre
          de ofertas hasta la adjudicación publicada. El monto adjudicado no
          confirma un pago. Los concursos abiertos reciben ofertas al momento
          del cálculo.
        </p>
        <p>
          La mediana es el valor del medio al ordenar los datos. Por unidad la
          mostramos con al menos cinco procesos que publican el dato. Cada
          proveedor con adjudicación habilitada cuenta una vez.
        </p>
        <p>
          Fuente: datos abiertos de Guatecompras (OCDS, licencia CC BY 4.0). Las
          cifras describen los datos publicados y no califican a entidades ni
          proveedores.
        </p>
      </section>
    </div>
  );
}

async function Contenido({ modalidad }: { modalidad: string | null }) {
  const datos = await leerTablero(modalidad).catch((error) => {
    registrarErrorTablero("Tablero", error);
    return undefined;
  });

  if (datos === null && modalidad)
    return (
      <p>
        No hay procesos con días en evaluación para esta modalidad.{" "}
        <EnlaceAResultados
          href={"/analisis?" + new URLSearchParams({ modalidad })}
        >
          Explorar esta modalidad
        </EnlaceAResultados>
        {" · "}
        <Link href="/analisis">
          Ver el tablero completo
          <PasarFoco a="tablero" />
        </Link>
      </p>
    );
  return (
    <>
      <div className="cabecera-tablero">
        <div>
          {datos && (
            <p>
              {datos.meses.length === 1
                ? mes(datos.meses[0]!.mes)
                : datos.meses.length
                  ? mes(datos.meses[0]!.mes) +
                    " a " +
                    mes(datos.meses.at(-1)!.mes)
                  : "Sin meses publicados"}{" "}
              · Datos al {formatoFecha(datos.fecha)}
            </p>
          )}
        </div>
        {datos && (
          <form action="/analisis">
            <span className="sr" id="tablero-l">
              Modalidad
            </span>
            <SelectCustom
              id="tablero"
              name="tablero"
              labelledBy="tablero-l"
              defaultValue={modalidad ?? ""}
              options={[
                { valor: "", nombre: "Todas las modalidades" },
                ...datos.lista.map((m) => ({
                  valor: m,
                  nombre: rotuloModalidad(m),
                })),
              ]}
            />
            <button className="btn btn-sec">Aplicar</button>
          </form>
        )}
      </div>
      {datos ? (
        <Bloques d={datos} />
      ) : (
        <p role="alert">
          No pudimos cargar las cifras.{" "}
          <Link href="/analisis">
            Volver a intentar sin filtros
            <PasarFoco a="tablero" />
          </Link>
        </p>
      )}
    </>
  );
}
function Bloques({ d }: { d: DatosTablero }) {
  const { resumen: r, meses } = d;
  const filtrar = (campo: string, valor: string) =>
    "/analisis?" +
    new URLSearchParams({
      [campo]: valor,
      ...(d.modalidad ? { modalidad: d.modalidad } : {}),
    });
  const csv = (bloque: string) => (
    <a
      download
      className="lnk"
      href={
        "/analisis/tablero/csv?" +
        new URLSearchParams({
          bloque,
          ...(d.modalidad ? { tablero: d.modalidad } : {}),
        })
      }
    >
      CSV de {bloque}
    </a>
  );
  const cifras = [
    ["Concursos abiertos", d.abiertas, "Reciben ofertas"],
    ["Procesos adjudicados", r.n, "Con días en evaluación"],
    [
      "Unidades compradoras",
      r.grupos.unidad,
      "Con al menos un proceso adjudicado",
    ],
    ["Proveedores adjudicados", r.grupos.proveedor, "Cada uno cuenta una vez"],
  ] as const;
  return (
    <>
      <div className="indicadores">
        {cifras.map(([titulo, n, nota]) => (
          <div key={titulo}>
            {titulo}
            <strong className="t-fig">{numero(n)}</strong>
            {nota}
          </div>
        ))}
      </div>
      <section>
        <h2 className="t-sec">
          ¿Cuántas compras se adjudican cada mes, por cuánto y en cuánto tiempo?
        </h2>
        <p>
          {numero(r.n)} procesos adjudicados. Monto y días muestran la mediana.
        </p>
        <PestanasPanel
          nombre="Cifras por mes"
          aspecto="segmentado"
          paneles={(
            [
              ["n", "Volumen"],
              ["monto", "Monto"],
              ["dias", "Días"],
            ] as const
          ).map(([campo, rotulo]) => {
            const max = Math.max(1, ...meses.map((m) => m[campo] ?? 0));
            return {
              id: "mes-" + campo,
              rotulo,
              contenido: (
                <div
                  className="mensual"
                  role="region"
                  aria-label={rotulo + " por mes"}
                  tabIndex={0}
                >
                  {meses.map((m, i) => {
                    const parcial = i === 0 || i === meses.length - 1;
                    return (
                      <div key={m.mes}>
                        <b>
                          {campo === "monto"
                            ? monto(m.monto)
                            : campo === "n"
                              ? numero(m.n)
                              : m.dias}
                        </b>
                        <span
                          data-parcial={parcial}
                          style={{ height: (200 * (m[campo] ?? 0)) / max }}
                        />
                        <div>
                          {mes(m.mes).split(" ")[0]}
                          {parcial ? "*" : ""}
                          <small>{m.mes.slice(0, 4)}</small>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ),
            };
          })}
        />
        <p>
          * El primer y el último mes están incompletos. En los primeros meses
          los días salen más cortos, porque Radar no tiene los procesos
          publicados antes.
        </p>
        {csv("meses")}{" "}
      </section>
      <div className="repartos">
        <section>
          <h2 className="t-sec">Entidades con más adjudicaciones</h2>
          <p>Procesos adjudicados por entidad compradora.</p>
          {d.entidades.map((e) => (
            <div
              className="fila-reparto"
              key={e.clave}
              style={{
                backgroundSize: (100 * e.n) / d.entidades[0]!.n + "% 100%",
              }}
            >
              <EnlaceAResultados
                prefetch={false}
                href={filtrar("entidad", e.clave)}
              >
                {aNombre(e.nombre) || "NIT " + e.clave}
              </EnlaceAResultados>
              <b>{numero(e.n)}</b>
            </div>
          ))}
          {csv("entidades")}
        </section>
        <section>
          <h2 className="t-sec">Modalidades y ofertas</h2>
          <p>Porcentaje de los {numero(r.n)} procesos adjudicados.</p>
          {(["modalidades", "ofertas"] as const).map((tipo) => (
            <div key={tipo}>
              <h3>
                {tipo === "modalidades" ? "Modalidad" : "Ofertas por proceso"}
              </h3>
              {d[tipo].map(({ clave, n }) => {
                if (clave === null && n === 0) return null;
                const porcentaje = r.n ? (100 * n) / r.n : 0;
                return (
                  <div
                    className="fila-reparto"
                    key={clave ?? ""}
                    style={{ backgroundSize: porcentaje + "% 100%" }}
                  >
                    <span>
                      {clave === null
                        ? "Sin dato publicado"
                        : tipo === "modalidades"
                          ? rotuloModalidad(clave)
                          : clave === "6"
                            ? "6 o más ofertas"
                            : clave === "1"
                              ? "1 oferta"
                              : clave + " ofertas"}
                    </span>
                    <b>
                      {numero(n)}{" "}
                      <small>
                        {porcentaje > 0 && porcentaje < 0.05
                          ? "menos de 0.1"
                          : porcentaje.toFixed(1)}{" "}
                        %
                      </small>
                    </b>
                  </div>
                );
              })}
              {csv(tipo)}{" "}
            </div>
          ))}
        </section>
      </div>
      <section>
        <h2 className="t-sec">
          ¿Qué unidades compradoras adjudican más procesos?
        </h2>
        <p>
          Las {d.unidades.length} unidades con más procesos adjudicados y sus
          medianas.
        </p>
        {d.unidades.map((u) => (
          <div key={u.clave} className="unidad">
            <UnidadDelTablero {...u} href={filtrar("unidad", u.clave)} />
            <dl>
              {[
                ["Procesos", numero(u.n)],
                ["Monto", monto(u.monto)],
                ["Ofertas", u.ofertas],
                ["Días", u.dias],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v ?? "Sin dato"}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
        {csv("unidades")}{" "}
      </section>
    </>
  );
}

/** La unidad y, debajo, su entidad si el nombre no la repite. */
export function UnidadDelTablero({
  clave,
  nombre,
  entidad,
  href,
}: Pick<DatosTablero["unidades"][number], "clave" | "nombre" | "entidad"> & {
  href: string;
}) {
  const { arriba, abajo } =
    aNombre(nombre) === ""
      ? { arriba: "GCUC " + clave, abajo: aNombre(entidad) || null }
      : unidadYEntidad(nombre, entidad);
  return (
    <div>
      <EnlaceAResultados prefetch={false} href={href}>
        {arriba}
      </EnlaceAResultados>
      {abajo !== null && <small>{abajo}</small>}
    </div>
  );
}
