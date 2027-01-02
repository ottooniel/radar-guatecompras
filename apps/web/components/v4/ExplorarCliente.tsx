"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from "react";
import {
  consultaDeTerminos,
  textoVisible,
  usaCualquiera,
} from "@/lib/consulta-or";
import {
  alternarBusqueda,
  MAX_BUSQUEDAS,
  useBusquedas,
} from "./busquedas-analisis";
import { Icono } from "./iconos";
import { NumeroPestana } from "./NumeroPestana";
import { Anuncio, Pendiente, useZonaOcupada } from "./Pendiente";
import { SelectCustom } from "./SelectCustom";

/** El control de los resultados que recibe el foco si el suyo desaparece. */
const MAS_FILTRO = "mas-filtro";

/**
 * La búsqueda o el enlace que lleva a los resultados desde donde no se ven
 * (tablero, ficha, enlace no válido) o desde las búsquedas guardadas: los
 * parámetros que abre y el id de lo que debe tener el foco ("" si no lo tenía
 * nada). En los resultados se anuncia, el foco va ahí y queda en null.
 */
type Llegada = { destino: string; foco: string };
let llegada: Llegada | null = null;

const parametrosDe = (href: string) =>
  new URLSearchParams(href.split("?")[1]).toString();

/**
 * Olvida la llegada si la persona se fue antes de ver los resultados. Va en el
 * layout: sigue montado mientras se ve el esqueleto.
 */
export function OlvidarLlegada() {
  const search = useSearchParams().toString();
  useEffect(() => {
    if (llegada?.destino !== search) {
      llegada = null;
    }
  }, [search]);
  useEffect(
    () => () => {
      llegada = null;
    },
    [],
  );
  return null;
}

/**
 * Dentro del enlace pulsado: si deja de navegar y no llegó, se pulsó otra cosa.
 * El de una búsqueda guardada sigue ahí también al llegar; la ruta cuenta porque
 * una ficha puede llevar los mismos parámetros. Olvida solo la suya: una búsqueda
 * posterior puede abrir lo mismo.
 */
function OlvidarSiSeCancela({ suya }: { suya: RefObject<Llegada | null> }) {
  const { pending } = useLinkStatus();
  const ruta = usePathname();
  const search = useSearchParams().toString();
  useEffect(() => {
    if (
      !pending &&
      suya.current !== null &&
      llegada === suya.current &&
      (ruta !== "/analisis" || llegada.destino !== search)
    ) {
      llegada = null;
    }
  }, [pending, ruta, search, suya]);
  return null;
}

/**
 * Un enlace a los resultados que apunta la llegada. `onNavigate` no corre al
 * abrirlo en otra pestaña.
 */
export function EnlaceAResultados({
  href,
  children,
  ...resto
}: Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & {
  href: string;
}) {
  const suya = useRef<Llegada>(null);
  return (
    <Link
      {...resto}
      href={href}
      onNavigate={() => {
        const destino = parametrosDe(href);
        // La búsqueda guardada que ya está abierta no llega a ninguna parte. Si
        // todavía carga, sigue valiendo lo que apuntó quien la abrió.
        if (
          location.pathname === "/analisis" &&
          destino === parametrosDe(location.search)
        ) {
          return;
        }
        llegada = { destino, foco: "" };
        suya.current = llegada;
      }}
    >
      {children}
      <OlvidarSiSeCancela suya={suya} />
    </Link>
  );
}

/**
 * «Qué buscas»: Enter envía, Mayúsculas + Enter hace salto de línea. Es un
 * formulario GET: sin JavaScript también funciona con el botón. `ocultos`
 * conserva los filtros que no son la pregunta.
 */
export function Pregunta({
  q,
  ocultos,
  placeholder,
}: {
  q: string;
  placeholder: string;
  ocultos: [string, string][];
}) {
  const formulario = useRef<HTMLFormElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const ayudaCaja = useRef<HTMLSpanElement>(null);
  const ayudaBoton = useRef<HTMLButtonElement>(null);
  const analizar = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const search = useSearchParams().toString();
  const [pendiente, startTransition] = useTransition();
  useZonaOcupada("resultados", pendiente);
  const [cualquiera, setCualquiera] = useState(usaCualquiera(q));
  const [ayuda, setAyuda] = useState(false);
  // Con otra búsqueda sigue montado, para no perder el foco: se pone al día.
  const [vista, setVista] = useState(q);
  if (vista !== q) {
    setVista(q);
    setCualquiera(usaCualquiera(q));
    setAyuda(false);
  }
  // Al hidratar, React repone el texto del servidor y el cursor se iría al
  // principio. Un campo ya editado no cambia con eso, y escribir en él su mismo
  // texto lo marca como editado sin mover el cursor. Va en el render: después
  // habría un rato en que se escribiría en otro lugar.
  useState(() => {
    if (typeof document !== "undefined") {
      const nodo = document.querySelector<HTMLTextAreaElement>("textarea#q");
      const texto = nodo?.value;
      if (nodo && texto !== undefined) {
        nodo.value = texto;
      }
    }
  });
  const escrita = useRef(q);
  useLayoutEffect(() => {
    // No al montarse: puede haber algo escrito antes de hidratar.
    if (campo.current !== null && escrita.current !== q) {
      campo.current.value = textoVisible(q);
    }
    escrita.current = q;
  }, [q]);
  useLayoutEffect(() => {
    if (!pendiente) {
      if (
        llegada?.destino === search &&
        llegada.foco !== "" &&
        document.activeElement === document.body
      ) {
        const destino =
          document.getElementById(llegada.foco) ??
          document.getElementById(MAS_FILTRO);
        destino?.focus({ preventScroll: true });
      }
      llegada = null;
    }
    return () => {
      // React corre esto antes de quitar el tablero.
      const foco = document.activeElement;
      if (llegada !== null) {
        llegada.foco =
          foco === null || foco === document.body ? "" : foco.id || MAS_FILTRO;
      }
    };
  }, [pendiente, search]);
  useEffect(() => {
    if (!ayuda) {
      return;
    }
    const cerrar = (evento: KeyboardEvent | MouseEvent) => {
      if (evento instanceof KeyboardEvent && evento.key === "Escape") {
        setAyuda(false);
        ayudaBoton.current?.focus();
      } else if (
        evento instanceof MouseEvent &&
        !ayudaCaja.current?.contains(evento.target as Node)
      ) {
        setAyuda(false);
      }
    };
    // «click» y no «mousedown»: al cerrarse sube lo que está debajo, y con el
    // botón del ratón abajo el clic caería fuera de ahí.
    document.addEventListener("keydown", cerrar);
    document.addEventListener("click", cerrar);
    return () => {
      document.removeEventListener("keydown", cerrar);
      document.removeEventListener("click", cerrar);
    };
  }, [ayuda]);
  const urlDeConsulta = (consulta: string) => {
    const search = new URLSearchParams();
    if (consulta !== "") {
      search.set("q", consulta);
    }
    for (const [nombre, valor] of ocultos) {
      search.append(nombre, valor);
    }
    const qs = search.toString();
    return qs === "" ? "/analisis?pestana=procesos" : `/analisis?${qs}`;
  };
  const enviar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    // En una pantalla táctil, con el foco en el campo el teclado taparía los
    // resultados.
    if (window.matchMedia("(pointer: coarse)").matches) {
      analizar.current?.focus({ preventScroll: true });
    }
    const consulta = consultaDeTerminos(campo.current?.value ?? "", cualquiera);
    const href = urlDeConsulta(consulta);
    llegada = { destino: parametrosDe(href), foco: "" };
    startTransition(() => {
      router.push(href);
    });
  };
  return (
    <form className="ask" action="/analisis" ref={formulario} onSubmit={enviar}>
      <label className="sr" htmlFor="q">
        Qué buscas
      </label>
      <div className="caja-q">
        <textarea
          className="in qa"
          id="q"
          name="q"
          ref={campo}
          rows={1}
          maxLength={200}
          // En una lista, aunque sea un solo texto: al hidratar, React compara el
          // que mandó el servidor con este por identidad y, si son iguales, lo
          // vuelve a escribir encima de lo que ya se escribió (initTextarea).
          defaultValue={[textoVisible(q)]}
          placeholder={placeholder}
          aria-describedby="q-h q-n"
          enterKeyHint="search"
          onKeyDown={(evento) => {
            if (evento.key === "Enter" && !evento.shiftKey) {
              evento.preventDefault();
              if (evento.nativeEvent.isComposing || evento.keyCode === 229) {
                return;
              }
              formulario.current?.requestSubmit();
            }
          }}
        />
        <button
          type="submit"
          className="btn btn-pri"
          id="analizar"
          ref={analizar}
        >
          <Icono nombre="search" />
          Analizar
        </button>
      </div>
      <span className="sr" id="q-h">
        Enter analiza. Mayúsculas más Enter agrega un salto de línea.
      </span>
      <div
        className="modo-q"
        role="group"
        aria-label="Cómo combinar las palabras"
      >
        <button
          type="button"
          className="btn btn-sec"
          aria-pressed={!cualquiera}
          onClick={() => setCualquiera(false)}
        >
          Todas las palabras
        </button>
        <button
          type="button"
          className="btn btn-sec"
          aria-pressed={cualquiera}
          onClick={() => setCualquiera(true)}
        >
          Cualquiera de estas palabras
        </button>
      </div>
      <p className="t-sm mut" id="q-n">
        Separa varios términos con coma.{" "}
        <span className="ayuda-q" ref={ayudaCaja}>
          <button
            ref={ayudaBoton}
            type="button"
            className="lnk"
            aria-expanded={ayuda}
            onClick={() => setAyuda(!ayuda)}
          >
            ¿Cómo buscar?
          </button>
          {ayuda && (
            <span className="pop-q t-sm" role="note">
              «Todas las palabras» pide que aparezcan juntas. «Cualquiera»
              encuentra procesos con uno u otro término. Una frase exacta va
              entre comillas, como «guante descartable». En los resultados
              puedes agregar entidad, unidad o periodo con «Filtro».
            </span>
          )}
        </span>
      </p>
      {ocultos.map(([nombre, valor]) => (
        <input key={nombre} type="hidden" name={nombre} value={valor} />
      ))}
    </form>
  );
}

export type CampoFiltro =
  | "entidad"
  | "unidad"
  | "proveedor"
  | "modalidad"
  | "rubro"
  | "departamento"
  | "codigo_igss"
  | "desde"
  | "hasta";

export interface OpcionLista {
  valor: string;
  nombre: string;
}

const CAMPOS: { campo: CampoFiltro; texto: string; ejemplo?: string }[] = [
  { campo: "entidad", texto: "Entidad", ejemplo: "Por ejemplo: IGSS" },
  { campo: "unidad", texto: "Unidad", ejemplo: "Por ejemplo: Policlínica" },
  { campo: "proveedor", texto: "Proveedor", ejemplo: "Nombre o NIT" },
  { campo: "codigo_igss", texto: "Producto (código IGSS)", ejemplo: "10403" },
  { campo: "modalidad", texto: "Modalidad" },
  { campo: "rubro", texto: "Rubro" },
  { campo: "departamento", texto: "Departamento" },
  { campo: "desde", texto: "Publicado desde (mes)" },
  { campo: "hasta", texto: "Publicado hasta (mes)" },
];

const CON_SUGERENCIAS = new Set<CampoFiltro>([
  "entidad",
  "unidad",
  "proveedor",
]);

/** Texto de una sugerencia en la lista: nombre y clave, para distinguirlas. */
const rotulo = (o: OpcionLista) => `${o.nombre} (${o.valor})`;

const plano = (v: string) =>
  v.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es").trim();

/**
 * La sugerencia que corresponde a `texto`: la igual (rótulo, clave o nombre)
 * o, si no hay, la única que lo contiene, sin tildes ni mayúsculas («IGSS»
 * está en «… Seguridad Social -IGSS-»). Si no hay una sola, cuántas lo
 * contienen.
 */
export function elegirSugerencia(
  texto: string,
  sugerencias: OpcionLista[],
): OpcionLista | number {
  const buscado = plano(texto);
  const igual = sugerencias.find((o) =>
    [rotulo(o), o.valor, o.nombre].some((v) => plano(v) === buscado),
  );
  if (igual !== undefined) {
    return igual;
  }
  const contienen = sugerencias.filter((o) =>
    plano(rotulo(o)).includes(buscado),
  );
  return contienen.length === 1 && contienen[0] !== undefined
    ? contienen[0]
    : contienen.length;
}

const NOMBRES: Record<string, [string, string]> = {
  entidad: ["una entidad", "entidades"],
  unidad: ["una unidad", "unidades"],
  proveedor: ["un proveedor", "proveedores"],
};

/** Máximo de sugerencias que da /analisis/sugerencias (sugerir en core). */
const MAX_SUGERENCIAS = 8;

async function pedirSugerencias(
  campo: CampoFiltro,
  q: string,
  signal?: AbortSignal,
): Promise<OpcionLista[]> {
  const r = await fetch(
    `/analisis/sugerencias?${new URLSearchParams({ campo, q }).toString()}`,
    { signal },
  );
  return r.ok ? ((await r.json()) as OpcionLista[]) : [];
}

/**
 * «+ Filtro»: Filtrar por / Valor / Agregar. Entidad, unidad y proveedor se
 * eligen de sugerencias de la base; un valor que no está en ellas da error en
 * el campo (aria-invalid y mensaje enlazado), nunca un filtro que no filtra.
 */
export function AgregarFiltro({
  consulta,
  listas,
}: {
  /** Consulta actual, sin página ni tramo. */
  consulta: string;
  listas: Record<
    "modalidad" | "rubro" | "departamento" | "meses",
    OpcionLista[]
  >;
}) {
  const router = useRouter();
  const [pendiente, empezar] = useTransition();
  useZonaOcupada("resultados", pendiente);
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  const [campo, setCampo] = useState<CampoFiltro>("unidad");
  const [valor, setValor] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sugeridas, setSugeridas] = useState<{
    para: string;
    lista: OpcionLista[];
  }>({ para: "", lista: [] });
  const sugerencias = sugeridas.lista;
  const campoValor = useRef<HTMLInputElement>(null);

  const conSugerencias = CON_SUGERENCIAS.has(campo);
  const lista =
    campo === "desde" || campo === "hasta"
      ? listas.meses
      : campo === "modalidad" || campo === "rubro" || campo === "departamento"
        ? listas[campo]
        : null;

  useEffect(() => {
    if (!conSugerencias || valor.trim().length < 2) {
      return;
    }
    const control = new AbortController();
    const para = valor.trim();
    const espera = setTimeout(() => {
      pedirSugerencias(campo, para, control.signal).then(
        (lista) => setSugeridas({ para, lista }),
        () => undefined,
      );
    }, 200);
    return () => {
      clearTimeout(espera);
      control.abort();
    };
  }, [campo, valor, conSugerencias]);

  async function agregar(evento: FormEvent) {
    evento.preventDefault();
    const texto = valor.trim();
    let elegido: string | null = null;
    if (texto === "") {
      setError("Escribe o elige un valor.");
    } else if (conSugerencias) {
      // La lista que se ve (también si se eligió su rótulo, que sugerir no
      // encuentra); si no resuelve y es de otro texto, Enter llegó antes que
      // las sugerencias de lo escrito: se piden ya.
      let hallada = elegirSugerencia(texto, sugerencias);
      if (typeof hallada === "number" && sugeridas.para !== texto) {
        hallada = elegirSugerencia(
          texto,
          await pedirSugerencias(campo, texto).catch(() => []),
        );
      }
      const [uno, varios] = NOMBRES[campo] ?? ["una opción", "opciones"];
      if (typeof hallada !== "number") {
        elegido = hallada.valor;
      } else if (hallada > 1) {
        setError(
          `Hay ${hallada >= MAX_SUGERENCIAS ? `${MAX_SUGERENCIAS} o más` : hallada} ${varios} con «${texto}»: elige una de las sugerencias o escribe más del nombre.`,
        );
      } else {
        setError(
          `Elige ${uno} de las sugerencias: escribe parte del nombre y selecciónalo.`,
        );
      }
    } else if (campo === "codigo_igss" && !/^\d{1,7}$/.test(texto)) {
      setError("El código IGSS va en números, como 10403.");
    } else {
      elegido = texto;
    }
    if (elegido === null) {
      (campoValor.current ?? document.getElementById(`${id}-valor`))?.focus();
      return;
    }
    const search = new URLSearchParams(consulta);
    search.set(campo, elegido);
    search.delete("pagina");
    // El panel se queda abierto, vacío, listo para el siguiente filtro.
    setValor("");
    setError(null);
    setSugeridas({ para: "", lista: [] });
    document.getElementById(`${id}-campo`)?.focus();
    empezar(() =>
      router.push(`/analisis?${search.toString()}`, { scroll: false }),
    );
  }

  const actual = CAMPOS.find((c) => c.campo === campo);
  return (
    <>
      <button
        type="button"
        className="btn btn-gh"
        // Recibe el foco de los enlaces de filtro que desaparecen (PasarFoco).
        id={MAS_FILTRO}
        aria-expanded={abierto}
        aria-controls={`${id}-f`}
        onClick={() => setAbierto(!abierto)}
      >
        <Icono nombre="plus" />
        Filtro
      </button>
      {abierto && (
        <form
          className="addf"
          id={`${id}-f`}
          onSubmit={(e) => void agregar(e)}
          noValidate
        >
          <label>
            <span className="t-sm mut" id={`${id}-campo-l`}>
              Filtrar por
            </span>
            <SelectCustom
              id={`${id}-campo`}
              labelledBy={`${id}-campo-l`}
              value={campo}
              options={CAMPOS.map((c) => ({
                valor: c.campo,
                nombre: c.texto,
              }))}
              onChange={(valor) => {
                setCampo(valor as CampoFiltro);
                setValor("");
                setError(null);
                setSugeridas({ para: "", lista: [] });
              }}
            />
          </label>
          <label>
            <span className="t-sm mut" id={`${id}-valor-l`}>
              Valor
            </span>
            {lista !== null ? (
              <SelectCustom
                id={`${id}-valor`}
                labelledBy={`${id}-valor-l`}
                value={valor}
                invalid={error !== null}
                describedBy={error === null ? undefined : `${id}-e`}
                options={[
                  { valor: "", nombre: "Elige una opción" },
                  ...lista.map((o) => ({ valor: o.valor, nombre: o.nombre })),
                ]}
                onChange={(v) => {
                  setValor(v);
                  setError(null);
                }}
              />
            ) : (
              <input
                className="in"
                ref={campoValor}
                value={valor}
                list={conSugerencias ? `${id}-l` : undefined}
                inputMode={campo === "codigo_igss" ? "numeric" : undefined}
                autoComplete="off"
                maxLength={120}
                placeholder={actual?.ejemplo}
                aria-invalid={error !== null}
                aria-describedby={error === null ? undefined : `${id}-e`}
                onChange={(e) => {
                  setValor(e.target.value);
                  setError(null);
                }}
              />
            )}
            {conSugerencias && (
              <datalist id={`${id}-l`}>
                {sugerencias.map((o) => (
                  <option key={o.valor} value={rotulo(o)} />
                ))}
              </datalist>
            )}
          </label>
          <button type="submit" className="btn btn-sec">
            Agregar
          </button>
          {error !== null && (
            <p className="err" id={`${id}-e`} role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </>
  );
}

export interface Barra {
  id: string;
  href: string;
  seleccionada: boolean;
  mediana: boolean;
  etiqueta: string;
  n: number;
  /** Alto relativo, de 0 a 1. */
  v: number;
}

/** Barras del histograma como botones: tocar una filtra la tabla (URL). */
export function Histograma({ barras }: { barras: Barra[] }) {
  const router = useRouter();
  const [pendiente, empezar] = useTransition();
  useZonaOcupada("resultados", pendiente);
  const conSeleccion = barras.some((b) => b.seleccionada);
  return (
    <div
      className={conSeleccion ? "hist has-sel" : "hist"}
      role="group"
      aria-label="Días en evaluación: procesos por semana de espera, del cierre de ofertas a la adjudicación"
    >
      {barras.map((b) => (
        <button
          key={b.etiqueta}
          id={b.id}
          type="button"
          className={`hb${b.mediana ? " med" : ""}${b.n === 0 ? " cero" : ""}`}
          style={{ "--v": b.v.toFixed(3) } as React.CSSProperties}
          aria-pressed={b.seleccionada}
          onClick={() => empezar(() => router.push(b.href, { scroll: false }))}
        >
          {/* Sin aria-label: el nombre sale del texto visible más los .sr
              (WCAG 2.5.3, el control por voz usa lo que se ve). Cada .sr es
              un bloque para el árbol de accesibilidad: el resto de la frase
              va en uno solo para no dejar un espacio antes del punto. Las
              dos marcas visibles de «mediana» (arriba en escritorio, junto
              al rango en celular) van ocultas y la frase la dice una vez. */}
          <span className="hv num">
            <span className="md" aria-hidden="true">
              {b.mediana ? "mediana" : ""}
            </span>
            {b.n.toLocaleString("en-US")}
            <span className="sr">{b.n === 1 ? " proceso," : " procesos,"}</span>
          </span>
          <span className="bar">
            <i />
          </span>
          <span className="hl">
            {b.etiqueta}
            <span className="sr">
              {` días${b.mediana ? ", incluye la mediana" : ""}. ${
                b.seleccionada
                  ? "Quitar el filtro de la tabla"
                  : "Filtrar la tabla"
              }`}
            </span>
            <span className="hl-m" aria-hidden="true">
              {b.mediana ? " · mediana" : ""}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

export interface PestanaAnalisis {
  id: string;
  href: string;
  corta: string;
  larga: string;
  n: number;
  activa: boolean;
}

/** Pestañas como enlaces: navegación con aria-current, no tablist. */
export function PestanasAnalisis({
  pestanas,
}: {
  pestanas: PestanaAnalisis[];
}) {
  return (
    <nav className="tabs" aria-label="Agrupar resultados">
      {pestanas.map((p) => (
        <Link
          key={p.id}
          className="tab"
          href={p.href}
          scroll={false}
          prefetch={false}
          aria-current={p.activa ? "page" : undefined}
        >
          <Pendiente zona="resultados" />
          <span className="tl-s">{p.corta}</span>
          <span className="tl-w">{p.larga}</span>
          <NumeroPestana n={p.n} />
        </Link>
      ))}
    </nav>
  );
}

/**
 * La única voz de los resultados para los lectores de pantalla: al cambiar un
 * filtro dice `resultado`, y al cambiar de pestaña o de ventana, qué se muestra
 * y cuántos hay. Calla en la carga. Va siempre en la página, fuera de la zona
 * con aria-busy: una región viva solo se anuncia si ya existía al cambiar.
 */
export function AvisoPestana({
  busqueda,
  que,
  cuantos,
  resultado = "",
}: {
  /** Los filtros, sin pestaña, ventana ni página. */
  busqueda: string;
  que: string;
  /** "" si no hay nada que contar: se dice `resultado`. */
  cuantos: string;
  /** Sin él, calla al cambiar un filtro. */
  resultado?: string;
}) {
  const ahora = { busqueda, que, cuantos };
  const search = useSearchParams().toString();
  const [visto, setVisto] = useState({
    ...ahora,
    aviso: llegada?.destino === search ? resultado : "",
  });
  const otraBusqueda = visto.busqueda !== busqueda;
  const otraVista = visto.que !== que;
  if (otraBusqueda || otraVista || visto.cuantos !== cuantos) {
    const deVista = cuantos === "" ? resultado : `${que}: ${cuantos}`;
    setVisto({
      ...ahora,
      aviso: otraBusqueda ? resultado : otraVista ? deVista : "",
    });
  }
  return (
    <p className="sr" role="status">
      <Anuncio key={`${visto.busqueda} ${visto.que}`} texto={visto.aviso} />
    </p>
  );
}

const PREPARANDO =
  "Preparando el CSV… tu navegador lo mostrará en unos segundos.";
/** Más filas que esto y el CSV tarda: se avisa. */
const FILAS_LENTAS = 20_000;

/**
 * La descarga es nativa (hasta 25 MB, sin fetch): mientras el navegador espera
 * las cabeceras no se ve nada. Esto avisa unos 6 s.
 */
function useAvisoCsv(): [string, (filas?: number) => void] {
  const [aviso, setAviso] = useState("");
  useEffect(() => {
    if (aviso === "") {
      return;
    }
    const espera = setTimeout(() => setAviso(""), 6000);
    return () => clearTimeout(espera);
  }, [aviso]);
  return [
    aviso,
    (filas = 0) =>
      setAviso(
        filas > FILAS_LENTAS
          ? `${PREPARANDO} Con muchos procesos puede tardar hasta medio minuto.`
          : PREPARANDO,
      ),
  ];
}

/** Un enlace CSV de compras cercanas, con el aviso de que se prepara. */
export function EnlaceCsv({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  const [aviso, avisar] = useAvisoCsv();
  return (
    <>
      <a className="lnk" href={href} download onClick={() => avisar()}>
        {children}
      </a>{" "}
      <span className="t-sm mut" aria-live="polite">
        {aviso}
      </span>
    </>
  );
}

/**
 * Descargar CSV (menú de dos formatos), Guardar búsqueda y Copiar enlace. El
 * menú es <details>: abre con Enter o Espacio y funciona sin JavaScript. Flota
 * sobre el contenido y se cierra con Escape, al elegir una opción o con un
 * clic fuera; con Escape o al elegir, el foco vuelve al botón.
 */
export function Acciones({
  csv,
  consulta,
  titulo,
  corte,
  notas,
  filas,
}: {
  /** Procesos con estos filtros: con muchos, el aviso dice que tarda. */
  filas: number;
  csv: string;
  consulta: string;
  titulo: string;
  corte: string | null;
  /** Tope, tamaño y filas de notas (notasCsv en Explorar). */
  notas: string[];
}) {
  const guardada =
    useBusquedas()?.some((b) => b.consulta === consulta) ?? false;
  const [copiado, setCopiado] = useState<boolean | null>(null);
  const [aviso, avisar] = useAvisoCsv();
  const [anuncio, setAnuncio] = useState("");
  const [avisoVisible, setAvisoVisible] = useState(false);
  const menu = useRef<HTMLDetailsElement>(null);
  const elegir = () => {
    cerrar(true);
    avisar(filas);
  };
  const cerrar = (enfocar: boolean) => {
    const details = menu.current;
    if (details?.open) {
      details.open = false;
      if (enfocar) {
        details.querySelector("summary")?.focus();
      }
    }
  };
  useEffect(() => {
    const alTeclear = (evento: globalThis.KeyboardEvent) => {
      if (evento.key === "Escape" && menu.current?.open) {
        evento.preventDefault();
        cerrar(true);
      }
    };
    const alTocar = (evento: PointerEvent) => {
      if (!menu.current?.contains(evento.target as Node)) {
        cerrar(false);
      }
    };
    document.addEventListener("keydown", alTeclear);
    document.addEventListener("pointerdown", alTocar);
    return () => {
      document.removeEventListener("keydown", alTeclear);
      document.removeEventListener("pointerdown", alTocar);
    };
  }, []);
  useEffect(() => {
    if (copiado === null) {
      return;
    }
    const espera = setTimeout(() => setCopiado(null), 2200);
    return () => clearTimeout(espera);
  }, [copiado]);
  return (
    <div className="bt">
      <details className="dl" ref={menu}>
        <summary className="btn btn-sec">
          <Icono nombre="download" />
          Descargar CSV
        </summary>
        <div className="dl-m">
          {notas.map((n) => (
            <p key={n} className="t-sm mut">
              {n}
            </p>
          ))}
          <a className="btn btn-sec" href={csv} download onClick={elegir}>
            Una fila por proceso
          </a>
          <a
            className="btn btn-sec"
            href={`${csv}${csv.includes("?") ? "&" : "?"}por=adjudicacion`}
            download
            onClick={elegir}
          >
            Una fila por proveedor adjudicado
          </a>
        </div>
      </details>
      <button
        type="button"
        className="btn btn-sec"
        aria-pressed={guardada}
        onClick={() => {
          const quitando = guardada;
          const { guardo, salio } = alternarBusqueda({
            consulta,
            titulo,
            corte,
            guardada: new Date().toISOString(),
          });
          if (!guardo) {
            setAvisoVisible(true);
            setAnuncio(
              quitando
                ? "No se pudo quitar. Sigue en Búsquedas guardadas."
                : "No se pudo guardar esta búsqueda en este navegador.",
            );
            return;
          }
          setAvisoVisible(salio !== null);
          setAnuncio(
            quitando
              ? ""
              : salio !== null
                ? `Guardada. Ya tenías ${MAX_BUSQUEDAS}: salió la más antigua, «${salio}».`
                : "Está en Búsquedas guardadas, solo en este navegador, en la barra de Análisis.",
          );
        }}
      >
        <Icono nombre="bookmark" />
        {guardada ? "Búsqueda guardada" : "Guardar búsqueda"}
      </button>
      <span
        className={avisoVisible ? "t-sm err aviso-busqueda" : "sr"}
        aria-live="polite"
      >
        {anuncio}
      </span>
      <button
        type="button"
        className="btn btn-gh"
        onClick={() => {
          void (
            navigator.clipboard?.writeText(window.location.href) ??
            Promise.reject(new Error("Sin portapapeles"))
          ).then(
            () => setCopiado(true),
            () => setCopiado(false),
          );
        }}
      >
        <Icono nombre="link" />
        <span aria-live="polite">
          {copiado === true
            ? "Enlace copiado"
            : copiado === false
              ? "No se pudo copiar"
              : "Copiar enlace"}
        </span>
      </button>
      <span className="t-sm mut" aria-live="polite">
        {aviso}
      </span>
    </div>
  );
}

/**
 * Una sección de «Cómo se calcula». El mismo `name` deja abierta una a la vez,
 * sin JavaScript. El número y el signo + / − son decoración.
 */
export function SeccionCalc({
  numero,
  titulo,
  children,
}: {
  numero: number;
  titulo: string;
  children: ReactNode;
}) {
  return (
    <details name="calc" onToggle={dejarALaVista}>
      <summary>
        <span className="calc-n" aria-hidden="true">
          0{numero}
        </span>
        <span className="calc-t">{titulo}</span>
        <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 12h14" />
          <path className="calc-v" d="M12 5v14" />
        </svg>
      </summary>
      <div className="calc-c">{children}</div>
    </details>
  );
}

/**
 * Al abrir una sección se cierra la anterior y, si estaba más arriba, todo
 * sube: el título que se tocó puede quedar fuera de la ventana. Solo entonces
 * se lleva bajo el encabezado (el margen es el scroll-padding de v4.css).
 */
function dejarALaVista({ currentTarget }: SyntheticEvent<HTMLDetailsElement>) {
  const titulo = currentTarget.querySelector("summary");
  if (!currentTarget.open || titulo === null) {
    return;
  }
  const caja = titulo.getBoundingClientRect();
  // Las de arriba que se están cerrando todavía ocupan su alto: se descuenta.
  let top = caja.top;
  let previa = currentTarget.previousElementSibling;
  while (previa !== null) {
    if (previa instanceof HTMLDetailsElement && !previa.open) {
      top -=
        previa.querySelector(".calc-c")?.getBoundingClientRect().height ?? 0;
    }
    previa = previa.previousElementSibling;
  }
  const encabezado =
    document.querySelector(".top")?.getBoundingClientRect().bottom ?? 0;
  const raiz = document.documentElement;
  if (top < encabezado || top + caja.height > raiz.clientHeight) {
    const margen = parseFloat(getComputedStyle(raiz).scrollPaddingTop) || 0;
    window.scrollTo({
      top: window.scrollY + top - margen,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
}
