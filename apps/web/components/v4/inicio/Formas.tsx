import Link from "next/link";
import { Suspense } from "react";
import { MAX_FILAS_CSV } from "@radar-guatecompras/core/analisis";
import {
  formatoEntero,
  formatoMontoRedondeado,
} from "@radar-guatecompras/core/formato";
import { aNombre, aTitulo } from "@radar-guatecompras/core/titulo";
import { textoRango } from "@/lib/compras";
import type { CifrasDelDia } from "@/lib/inicio";
import { enPeriodo } from "@/lib/parecidas";
import { PestanasPanel } from "../PestanasPanel";
import { AbrirPestana } from "./AbrirPestana";
import { CopiarTexto } from "./CopiarTexto";
import { Conversacion, Espera, TarjetaOfertas } from "./Ejemplo";

type Lectura = Promise<CifrasDelDia | null>;

/** Tres formas de usar Radar: #proveedores, #analistas y #mcp. */
export function Formas({
  cifras,
  alertas,
}: {
  cifras: Lectura;
  alertas: boolean;
}) {
  return (
    <section className="in-sec in-formas" aria-labelledby="h-formas">
      <div className="in-formas-c">
        <h2 id="h-formas">Una misma fuente, tres formas de usarla.</h2>
        <p className="in-baj">
          Si le vendes al Estado, si investigas cómo compra o si trabajas con un
          asistente de IA, Radar trabaja con los mismos datos abiertos.
        </p>
      </div>
      <AbrirPestana dentro="formas" />
      <div className="in-pan" id="formas">
        <PestanasPanel
          hash
          nombre="Formas de usar Radar"
          paneles={[
            {
              id: "proveedores",
              rotulo: "Proveedores",
              contenido: <Proveedores cifras={cifras} alertas={alertas} />,
            },
            {
              id: "analistas",
              rotulo: "Analistas y periodistas",
              contenido: <Analistas cifras={cifras} />,
            },
            {
              id: "mcp",
              rotulo: "Asistentes de IA",
              contenido: <Asistentes cifras={cifras} />,
            },
          ]}
        />
      </div>
    </section>
  );
}

function Proveedores({
  cifras,
  alertas,
}: {
  cifras: Lectura;
  alertas: boolean;
}) {
  return (
    <div className="in-forma">
      <div>
        <h3>Llega a cada concurso sabiendo qué esperar.</h3>
        <p className="in-baj">
          Antes de armar tu oferta, mira cuánto se adjudicó en compras
          parecidas, cuántas ofertas suelen llegar y en cuántos días se decide.
        </p>
        <ol className="in-lista">
          <li>
            Concursos abiertos, con su fecha de cierre cuando Guatecompras la
            publica.
          </li>
          <li>
            <span>
              Compras con la misma descripción en todo el país o, si no hay
              suficientes, de la misma unidad y del mismo rubro, adjudicadas{" "}
              <Suspense fallback={enPeriodo(0)}>
                <Periodo cifras={cifras} />
              </Suspense>
              .
            </span>
          </li>
          {alertas && (
            <li>
              Un correo cuando se publique algo como lo que vendes. Normalmente
              llega dos días después.
            </li>
          )}
        </ol>
        <Link className="btn btn-sec" href="/oportunidades">
          Ver concursos abiertos
        </Link>
      </div>
      <div className="in-col">
        <Suspense fallback={<Espera clase="ofertas" />}>
          <TarjetaOfertas cifras={cifras} />
        </Suspense>
      </div>
    </div>
  );
}

async function Periodo({ cifras }: { cifras: Lectura }) {
  return enPeriodo((await cifras)?.meses.length ?? 0);
}

async function Procesos({ cifras }: { cifras: Lectura }) {
  const n = (await cifras)?.resumen.n;
  return n === undefined ? "los" : formatoEntero(n);
}

function Analistas({ cifras }: { cifras: Lectura }) {
  return (
    <div className="in-forma">
      <div>
        <h3>
          Busca entre{" "}
          <Suspense fallback="los">
            <Procesos cifras={cifras} />
          </Suspense>{" "}
          procesos adjudicados y descarga el resultado.
        </h3>
        <p className="in-baj">
          Busca por entidad, proveedor, producto o mes, agrupa y llévate el
          resultado en CSV a tu propia hoja de cálculo. Hasta{" "}
          {formatoEntero(MAX_FILAS_CSV)} filas por archivo.
        </p>
        <ol className="in-lista">
          <li>
            Medianas de días en evaluación, ofertas y montos, desde 5 procesos
            con el dato.
          </li>
          <li>
            Rango de ofertas de cada proceso y enlace a su ficha en
            Guatecompras.
          </li>
          <li>
            Indicadores que describen lo publicado, sin calificar a nadie.
          </li>
        </ol>
        <Link className="btn btn-sec" href="/analisis">
          Ir a Análisis
        </Link>
      </div>
      <div className="in-col">
        <Suspense fallback={<Espera clase="cierres" />}>
          <TarjetaCierres cifras={cifras} />
        </Suspense>
      </div>
    </div>
  );
}

async function TarjetaCierres({ cifras }: { cifras: Lectura }) {
  const datos = await cifras;
  if (datos === null) {
    return null;
  }
  const { procesos, resumen } = datos;
  return (
    <article className="tarjeta">
      <h4>Agrupa los procesos en Análisis</h4>
      <ul className="in-grupos">
        {(
          [
            ["unidad", "Por unidad", resumen.grupos.unidad],
            ["proveedor", "Por proveedor", resumen.grupos.proveedor],
            ["producto", "Por producto (código IGSS)", resumen.grupos.producto],
          ] as const
        ).map(([pestana, texto, n]) => (
          <li key={pestana}>
            <Link href={`/analisis?pestana=${pestana}`} prefetch={false}>
              {texto} <b className="num">{formatoEntero(n)}</b>
            </Link>
          </li>
        ))}
      </ul>
      <h4>Los cierres más recientes</h4>
      <table className="tbl in-tabla">
        <caption className="sr">
          Procesos adjudicados con el cierre de ofertas más reciente
        </caption>
        <thead>
          <tr>
            <th scope="col">Qué se compró</th>
            <th scope="col" className="r">
              Ofertas
            </th>
            <th scope="col" className="r">
              Rango de ofertas
            </th>
            <th scope="col" className="r">
              Adjudicado
            </th>
          </tr>
        </thead>
        <tbody>
          {procesos.map((fila) => (
            <tr key={fila.nog}>
              <td>
                <Link
                  className="in-tit"
                  href={`/analisis/proceso/${fila.nog}`}
                  prefetch={false}
                >
                  <span className="in-clamp">
                    {aTitulo(fila.titulo) || "Título no publicado"}
                  </span>
                </Link>
                <span className="t-sm mut">
                  {aNombre(fila.unidad) ||
                    aNombre(fila.entidad) ||
                    "Unidad no publicada"}
                </span>
              </td>
              <td className="r num" data-l="Ofertas">
                {fila.ofertas ?? "No publicadas"}
              </td>
              <td className="r num" data-l="Rango de ofertas">
                {textoRango(fila)}
              </td>
              <td className="r num" data-l="Adjudicado">
                {formatoMontoRedondeado(fila.montoGtq) ?? "No publicado"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

/** Los nombres de packages/mcp/README.md. */
export const HERRAMIENTAS = [
  "buscar_oportunidades",
  "ver_oportunidad",
  "explorar_compras",
  "ver_proceso",
  "compras_cercanas",
  "buscar_entidad_o_proveedor",
];

const JSON_MCP = `{
  "mcpServers": {
    "radar-guatecompras": {
      "command": "npx",
      "args": ["-y", "radar-guatecompras-mcp"]
    }
  }
}`;

/** Copiado de packages/mcp/README.md (lo revisa inicio.test.tsx). */
export const INSTALACION = [
  {
    id: "mcp-claude-code",
    cliente: "Claude Code",
    codigo:
      "claude mcp add radar-guatecompras -- npx -y radar-guatecompras-mcp",
    copia: "el comando para Claude Code",
    donde: "Pégalo en tu terminal.",
  },
  {
    id: "mcp-cursor",
    cliente: "Cursor",
    codigo: JSON_MCP,
    copia: "la configuración para Cursor",
    donde: "Va en ~/.cursor/mcp.json o en el MCP del proyecto.",
  },
  {
    id: "mcp-claude-desktop",
    cliente: "Claude Desktop",
    codigo: JSON_MCP,
    copia: "la configuración para Claude Desktop",
    donde: "Va en el archivo de configuración de Claude Desktop.",
  },
];

function Asistentes({ cifras }: { cifras: Lectura }) {
  return (
    <div className="in-forma">
      <div>
        <h3>Pregúntale a tu asistente por compras públicas.</h3>
        <p className="in-baj">
          Radar también es un servidor MCP gratuito en npm. Funciona con Claude
          Desktop, Claude Code, Cursor o VS Code, no pide token y cita cada NOG
          con su enlace a Radar y a Guatecompras.
        </p>
        <ul className="in-herr" aria-label="Herramientas del servidor MCP">
          {HERRAMIENTAS.map((nombre) => (
            <li key={nombre}>
              <code>{nombre}</code>
            </li>
          ))}
        </ul>
        <a
          className="btn btn-sec"
          href="https://www.npmjs.com/package/radar-guatecompras-mcp"
        >
          Ver el paquete en npm
        </a>
      </div>
      <div className="in-col">
        <div className="in-pan seg">
          <PestanasPanel
            nombre="Instalación por asistente"
            aspecto="segmentado"
            paneles={INSTALACION.map((i) => ({
              id: i.id,
              rotulo: i.cliente,
              contenido: (
                <>
                  <div className="banda in-codigo in-inst">
                    <pre>
                      <code>{i.codigo}</code>
                    </pre>
                    <CopiarTexto texto={i.codigo} etiqueta={i.copia} />
                  </div>
                  <p className="t-sm mut">{i.donde} Hace falta Node.js 22.</p>
                </>
              ),
            }))}
          />
        </div>
        <Suspense fallback={<Espera clase="conversacion" />}>
          <Conversacion cifras={cifras} />
        </Suspense>
      </div>
    </div>
  );
}
