"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  type MouseEvent as ClicReact,
  useEffect,
  useRef,
  useState,
} from "react";
import { estadoAlmacen, useBusquedas } from "./busquedas-analisis";
import { Icono } from "./iconos";

export const VISTAS = [
  { href: "/oportunidades", texto: "Oportunidades" },
  { href: "/analisis", texto: "Análisis" },
] as const;

function enVista(ruta: string, href: string): boolean {
  return ruta === href || ruta.startsWith(`${href}/`);
}

/**
 * Encabezado (v6.2 sobre la v4.1): marca a la izquierda y las dos vistas. En
 * Análisis suma «Búsquedas guardadas» y «Cómo se calcula» (bajo «Más» en
 * pantallas angostas).
 */
export function Encabezado() {
  const ruta = usePathname();
  const analisis = enVista(ruta, "/analisis");
  return (
    <header className="top">
      {/* Dentro del banner: axe (regla region) no depende de reconocerlo como
          enlace de salto. Es absoluto, no cuenta en el flex del encabezado. */}
      <a className="saltar" href="#contenido">
        Saltar al contenido
      </a>
      <Link className="brand" href="/">
        <IconoMarca />
        <span>
          <Palabra />
          <span className="full"> Guatecompras</span>
        </span>
      </Link>
      <nav className="nav" aria-label="Vistas">
        {VISTAS.map((vista) => (
          <Link
            key={vista.href}
            href={vista.href}
            aria-current={enVista(ruta, vista.href) ? "page" : undefined}
          >
            {vista.texto}
          </Link>
        ))}
        {analisis && <MenuAnalisis />}
      </nav>
    </header>
  );
}

function MenuAnalisis() {
  const [abierto, setAbierto] = useState(false);
  const busquedas = useBusquedas();
  const menu = useRef<HTMLDivElement>(null);
  /** El botón que abrió el menú: «Búsquedas guardadas» o «Más». */
  const boton = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!abierto) {
      return;
    }
    const cerrar = (evento: KeyboardEvent | MouseEvent) => {
      if (evento instanceof KeyboardEvent && evento.key === "Escape") {
        setAbierto(false);
        boton.current?.focus();
      } else if (
        evento instanceof MouseEvent &&
        !menu.current?.parentElement?.contains(evento.target as Node)
      ) {
        setAbierto(false);
      }
    };
    document.addEventListener("keydown", cerrar);
    document.addEventListener("click", cerrar);
    return () => {
      document.removeEventListener("keydown", cerrar);
      document.removeEventListener("click", cerrar);
    };
  }, [abierto]);
  const alternar = (evento: ClicReact<HTMLButtonElement>) => {
    boton.current = evento.currentTarget;
    setAbierto(!abierto);
  };
  return (
    <>
      <button
        type="button"
        className="extra"
        aria-expanded={abierto}
        aria-controls="menu-busquedas"
        onClick={alternar}
      >
        Búsquedas guardadas
      </button>
      <Link className="extra" href="/analisis#calc">
        Cómo se calcula
      </Link>
      <button
        type="button"
        className="more-b"
        aria-expanded={abierto}
        aria-controls="menu-busquedas"
        aria-label="Más opciones"
        onClick={alternar}
      >
        Más
        <Icono nombre="down" />
      </button>
      {abierto && (
        <div
          className="pop"
          id="menu-busquedas"
          role="dialog"
          aria-label="Búsquedas guardadas"
          aria-describedby="nota-busquedas"
          ref={menu}
        >
          <Link
            className="more-only"
            href="/analisis#calc"
            onClick={() => setAbierto(false)}
          >
            Cómo se calcula
          </Link>
          <div className="sv">
            <p className="strong">Búsquedas guardadas</p>
            {/* El menú solo se abre en el cliente: localStorage ya existe. */}
            <p className="mut3" id="nota-busquedas">
              {NOTA_ALMACEN[estadoAlmacen()]}
            </p>
            {busquedas === null || busquedas.length === 0 ? (
              <p className="mut">
                Todavía no guardas búsquedas. Usa «Guardar búsqueda» en una
                consulta.
              </p>
            ) : (
              <ul>
                {busquedas.map((b) => (
                  <li key={b.consulta}>
                    <Link
                      className="it"
                      href={
                        b.consulta === ""
                          ? "/analisis"
                          : `/analisis?${b.consulta}`
                      }
                      onClick={() => setAbierto(false)}
                    >
                      {b.titulo}
                    </Link>
                    <p className="mut3">
                      Guardada el {fechaGuardada(b.guardada)}
                      {b.corte === null ? "" : ` · datos al ${b.corte}`}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </>
  );
}

const NOTA_ALMACEN = {
  ok: "Se guardan solo en este navegador.",
  lleno:
    "No hubo espacio para guardar la última búsqueda. Las de esta lista siguen guardadas en este navegador.",
  bloqueado: "Este navegador no deja guardar búsquedas.",
} as const;

function fechaGuardada(iso: string): string {
  const fecha = new Date(iso);
  return Number.isNaN(fecha.getTime())
    ? "día no registrado"
    : fecha.toLocaleDateString("es-GT", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "America/Guatemala",
      });
}

const AZUL_MARCA = "#1A56C4";

/**
 * Ícono de la marca (dic 2026): círculo, barrido de 90° y un punto. Recortado
 * al trazo exterior para que mida lo mismo que la palabra.
 */
function IconoMarca() {
  return (
    <svg
      className="brand-ico"
      viewBox="69 69 374 374"
      aria-hidden="true"
      focusable="false"
    >
      <circle
        cx="256"
        cy="256"
        r="166"
        fill="none"
        stroke={AZUL_MARCA}
        strokeWidth="42"
      />
      <path
        d="M256 256 L256 172 A84 84 0 0 1 340 256 Z"
        fill={AZUL_MARCA}
        stroke={AZUL_MARCA}
        strokeWidth="22"
        strokeLinejoin="round"
      />
      <circle cx="204" cy="308" r="30" fill={AZUL_MARCA} />
    </svg>
  );
}

/**
 * «Radar» del logo horizontal, en trazos. Mismo alto y mismo espacio con el
 * ícono que en el logo; su nombre accesible es la palabra.
 */
function Palabra() {
  return (
    <svg
      className="brand-pal"
      viewBox="438 69 721 374"
      role="img"
      aria-label="Radar"
      focusable="false"
    >
      <path
        fill={AZUL_MARCA}
        d="M482 331V180.8H579.1Q595.7 180.8 606.6 187.1Q617.5 193.3 622.9 204.1Q628.4 214.8 628.4 228.2Q628.4 242.6 621.7 254Q615 265.4 602.2 271.7L632.9 331H590.9L565.2 278.1H519.6V331ZM519.6 249.4H570.9Q579.8 249.4 584.9 243.9Q590 238.4 590 229.1Q590 223.1 587.7 218.8Q585.5 214.5 581.2 212.3Q577 210 570.9 210H519.6Z M689.3 333.6Q681.6 333.6 674.1 332.2Q666.6 330.7 660.6 327.1Q654.5 323.5 651 317.1Q647.4 310.7 647.4 300.7Q647.4 287.9 653.5 280Q659.5 272.1 670.6 268Q681.6 263.8 697 262.3Q712.4 260.8 731.1 260.8V254.1Q731.1 248.5 728.7 244.8Q726.4 241.1 721.6 239.1Q716.7 237.2 708.7 237.2Q701.8 237.2 696.7 238.6Q691.6 240 688.9 242.6Q686.2 245.1 686.2 248.7V250.8H652.2Q651.9 249.9 651.9 249Q651.9 248.1 651.9 246.9Q651.9 236.7 658.7 229.1Q665.5 221.5 678.4 217.3Q691.3 213.2 709.5 213.2Q727.1 213.2 739.6 217.1Q752.1 221.1 758.8 229.3Q765.5 237.5 765.5 250.6V300.2Q765.5 304.1 767.5 306.3Q769.5 308.4 772.9 308.4H781.5V329.7Q779 330.9 773.6 332.2Q768.3 333.5 761.2 333.5Q753.2 333.5 747.6 331.6Q742.1 329.6 738.8 326Q735.6 322.5 734.2 317.8H732.7Q728 322.5 721.6 326.1Q715.3 329.7 707.2 331.7Q699.2 333.6 689.3 333.6ZM700.6 309.4Q706.2 309.4 711.6 307.9Q717 306.3 721.4 303.5Q725.8 300.7 728.4 296.5Q731.1 292.3 731.1 287.1V280.3Q715.5 280.3 704.5 282Q693.5 283.7 687.8 287.5Q682.1 291.3 682.1 297.6Q682.1 301.9 684.5 304.5Q687 307.1 691.2 308.2Q695.4 309.4 700.6 309.4Z M842.2 333.6Q826.7 333.6 815.2 327.1Q803.7 320.7 797.4 307.3Q791.1 293.9 791.1 273.3Q791.1 252.7 797.4 239.4Q803.8 226.1 815.1 219.6Q826.4 213.2 841.2 213.2Q848.7 213.2 855.5 214.8Q862.3 216.5 867.9 219.9Q873.5 223.4 877.3 228.6H878.8V172.7H913.3V331H885.1L882.5 314.5H880.8Q874.2 324.5 864.2 329.1Q854.2 333.6 842.2 333.6ZM852.6 306.5Q861.6 306.5 867.5 302.6Q873.3 298.8 876.1 291.9Q879 284.9 879 275.4V271.8Q879 264.6 877.4 258.8Q875.8 252.9 872.5 248.9Q869.2 244.8 864.2 242.6Q859.2 240.3 852.5 240.3Q843.2 240.3 837.4 243.9Q831.6 247.4 828.9 254.2Q826.1 261 826.1 270.8V276.2Q826.1 286 828.9 292.7Q831.6 299.5 837.5 303Q843.3 306.5 852.6 306.5Z M976.9 333.6Q969.1 333.6 961.6 332.2Q954.2 330.7 948.1 327.1Q942.1 323.5 938.5 317.1Q935 310.7 935 300.7Q935 287.9 941 280Q947 272.1 958.1 268Q969.2 263.8 984.6 262.3Q999.9 260.8 1018.6 260.8V254.1Q1018.6 248.5 1016.3 244.8Q1014 241.1 1009.1 239.1Q1004.3 237.2 996.3 237.2Q989.4 237.2 984.3 238.6Q979.1 240 976.4 242.6Q973.7 245.1 973.7 248.7V250.8H939.7Q939.5 249.9 939.5 249Q939.4 248.1 939.4 246.9Q939.4 236.7 946.2 229.1Q953 221.5 965.9 217.3Q978.8 213.2 997.1 213.2Q1014.6 213.2 1027.1 217.1Q1039.6 221.1 1046.3 229.3Q1053.1 237.5 1053.1 250.6V300.2Q1053.1 304.1 1055.1 306.3Q1057.1 308.4 1060.4 308.4H1069.1V329.7Q1066.6 330.9 1061.2 332.2Q1055.8 333.5 1048.7 333.5Q1040.7 333.5 1035.2 331.6Q1029.6 329.6 1026.4 326Q1023.1 322.5 1021.8 317.8H1020.2Q1015.5 322.5 1009.2 326.1Q1002.8 329.7 994.8 331.7Q986.8 333.6 976.9 333.6ZM988.1 309.4Q993.7 309.4 999.2 307.9Q1004.6 306.3 1009 303.5Q1013.4 300.7 1016 296.5Q1018.6 292.3 1018.6 287.1V280.3Q1003 280.3 992.1 282Q981.1 283.7 975.3 287.5Q969.6 291.3 969.6 297.6Q969.6 301.9 972.1 304.5Q974.5 307.1 978.7 308.2Q982.9 309.4 988.1 309.4Z M1083.9 331V215.8H1112.2L1114.7 234.3H1116.3Q1119 228.1 1123.1 223.3Q1127.2 218.5 1133.1 215.8Q1138.9 213.1 1146.2 213.1Q1150.2 213.1 1153.6 213.8Q1157 214.5 1159.1 215.4V245.1H1146.3Q1139.1 245.1 1133.8 247.2Q1128.5 249.3 1125.1 253.3Q1121.7 257.3 1120 262.9Q1118.4 268.5 1118.4 275.5V331Z"
      />
    </svg>
  );
}
