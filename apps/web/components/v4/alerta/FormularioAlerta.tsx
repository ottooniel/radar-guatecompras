"use client";

// aria-invalid va en el role="group" del filtro que falla.
/* eslint-disable jsx-a11y/role-supports-aria-props */

import {
  correoValido,
  DEMASIADAS,
  erroresDe,
  esquemaBorrador,
  esquemaCambios,
  esquemaFiltros,
  MAX_DESTINATARIOS,
  MAX_LARGO_PALABRA,
  MAX_TEXTO,
  palabrasDeTexto,
  PROMESAS,
  sinRepetidas,
  type Campo,
  type Errores,
  type Formulario,
  type Frecuencia,
} from "@radar-guatecompras/core/alerta-borrador";
import type { VistaPrevia } from "@radar-guatecompras/core/alertas";
import { formatoEntero } from "@radar-guatecompras/core/formato";
import { DEPARTAMENTOS } from "@radar-guatecompras/core/lugares";
import {
  incluyeCompraDirecta,
  MODALIDADES,
} from "@radar-guatecompras/core/modalidades";
import { MAX_RUBROS } from "@radar-guatecompras/core/parametros";
import { aDepartamento, aTitulo } from "@radar-guatecompras/core/titulo";
import Link from "next/link";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  crear,
  editar,
  type Resultado,
} from "@/app/(v4)/oportunidades/alerta/acciones";
import { Icono } from "../iconos";
import { Enviado } from "./Enviado";
import {
  esFallo,
  SIN_RESPUESTA_FORMULARIO,
  sinCaerse,
} from "@/lib/sin-conexion";
import { useTardanza } from "@/lib/use-tardanza";
import { guardarAlerta, idDeToken } from "./misAlertas";
import { SelectorUnidades, type Unidad } from "./SelectorUnidades";

export interface Inicial {
  /** Lo que ya escribió, tal cual; sin él la caja lleva `palabras`. */
  texto?: string;
  palabras: string[];
  excluir: string[];
  todoElPais: boolean;
  departamentos: string[];
  rubros: string[];
  unidades: Unidad[];
  /** Patrones de MODALIDADES. */
  modalidades: string[];
  frecuencia: Frecuencia;
}

export interface DestinatarioVisible {
  id: string;
  /** Enmascarado. */
  correo: string;
  confirmado: boolean;
}

const PRINCIPALES = ["Guatemala", "Sacatepéquez", "Chimaltenango", "Escuintla"];

/**
 * Lo escrito antes de que cargue el JavaScript. Se lee al calcular el primer
 * estado: después React pone su valor en la caja y ya no está.
 */
function escritoAntes(id: string): string | null {
  const campo =
    typeof document === "undefined"
      ? null
      : document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
          `#${id}`,
        );
  return campo !== null && campo.value !== campo.defaultValue
    ? campo.value
    : null;
}

/** Los que van en «Más opciones». `correos` depende de cuál falle. */
const EN_OPCIONES: readonly Campo[] = [
  "excluir",
  "departamentos",
  "rubros",
  "unidades",
  "frecuencia",
];

const LISTA = new Intl.ListFormat("es", { type: "conjunction" });
const cuantos = (n: number, uno: string, varios: string) =>
  n === 0 ? null : `${n} ${n === 1 ? uno : varios}`;
const alternar = (lista: string[], valor: string) =>
  lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor];

export function FormularioAlerta({
  inicial,
  rubros: opciones,
  token,
  destinatarios = [],
}: {
  inicial: Inicial;
  /** Rubros que hay en la base. */
  rubros: string[];
  /** Token de editar; sin él se crea una alerta. */
  token?: string;
  destinatarios?: DestinatarioVisible[];
}) {
  const editando = token !== undefined;
  /** Lo único que dice qué se vende: de aquí salen las palabras. */
  const [texto, setTexto] = useState(
    inicial.texto ?? inicial.palabras.join(", "),
  );
  const [antes] = useState(() => ({
    texto: escritoAntes("vendo"),
    correo: escritoAntes("mail-0"),
  }));
  const [excluir, setExcluir] = useState(inicial.excluir);
  const [rubros, setRubros] = useState(inicial.rubros);
  const [todo, setTodo] = useState(inicial.todoElPais);
  const [deps, setDeps] = useState(inicial.departamentos);
  const [unidades, setUnidades] = useState(inicial.unidades);
  const [modalidades, setModalidades] = useState(inicial.modalidades);
  const [correos, setCorreos] = useState([""]);
  const [quitar, setQuitar] = useState<string[]>([]);
  const [frecuencia, setFrecuencia] = useState(inicial.frecuencia);
  const [trampa, setTrampa] = useState("");
  // Una unidad o un rubro que la persona no eligió aquí se ven al llegar.
  const [mas, setMas] = useState(
    inicial.rubros.length > 0 ||
      inicial.unidades.length > 0 ||
      (editando &&
        (inicial.excluir.length > 0 ||
          !inicial.todoElPais ||
          inicial.frecuencia !== "diaria")),
  );
  const [verModalidades, setVerModalidades] = useState(false);
  const [errores, setErrores] = useState<Errores>({});
  /** Los correos que rechazó el servidor: aquí no hay cómo volver a revisarlos. */
  const [rechazados, setRechazados] = useState<string | null>(null);
  const [aEnfocar, setAEnfocar] = useState(0);
  const [aviso, setAviso] = useState("");
  const [hecho, setHecho] = useState<Extract<
    Resultado,
    { estado: "ok" }
  > | null>(null);
  const [guardando, iniciar] = useTransition();
  const tarda = useTardanza(guardando);
  const form = useRef<HTMLFormElement>(null);

  const quitados = destinatarios.filter((d) => quitar.includes(d.id)).length;
  const quedan = destinatarios.length - quitados;
  const cupo = MAX_DESTINATARIOS - quedan;

  const formulario: Formulario = {
    palabras: palabrasDeTexto(texto, inicial.palabras),
    excluir,
    todoElPais: todo,
    departamentos: deps,
    rubros,
    unidades: unidades.map((u) => u.valor),
    modalidades: modalidades as Formulario["modalidades"],
    frecuencia,
    correos: correos.filter((c) => c.trim() !== ""),
    quitar,
  };

  // Sin ninguna marcada todavía no hay nada que explicar: falta elegir.
  const conDirecta =
    modalidades.length > 0 && incluyeCompraDirecta(modalidades);

  /** Al agregar la compra directa, el aviso pasa a diario y Frecuencia lo dice. */
  function cambiarModalidad(patron: string) {
    const nuevas = alternar(modalidades, patron);
    setModalidades(nuevas);
    if (nuevas.includes(patron) && incluyeCompraDirecta([patron])) {
      setFrecuencia("diaria");
    }
  }

  // En un efecto y no como primer estado: ese tiene que ser igual al del
  // servidor. Antes de pintar, para que la caja no parpadee.
  useLayoutEffect(() => {
    if (antes.texto !== null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTexto(antes.texto);
    }
    if (antes.correo !== null) {
      setCorreos([antes.correo]);
    }
  }, [antes]);

  useEffect(() => {
    if (aEnfocar > 0) {
      form.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus();
    }
  }, [aEnfocar]);

  const llenos = correos.map((c) => c.trim().toLowerCase());
  const correosRotos = llenos.some((c) => c !== "" && !correoValido(c));
  const hayRepetido = llenos.some((c, i) => c !== "" && llenos.indexOf(c) < i);
  /** Cuál de los correos falla: ese lleva el aviso y el foco. */
  const correoMalo = (i: number): boolean => {
    const c = llenos[i]!;
    if (c === "") {
      return i === 0 && llenos.every((otro) => otro === "");
    }
    return correosRotos
      ? !correoValido(c)
      : !hayRepetido || llenos.indexOf(c) < i;
  };
  const malos = correos.map(
    (_, i) => errores.correos !== undefined && correoMalo(i),
  );
  const falloEnOtroCorreo = malos.includes(true) && !malos[0];

  // Un error corregido se quita al momento. Solo se quitan: los nuevos salen al
  // guardar, no mientras la persona escribe.
  const claveCorreos = JSON.stringify([correos, quitar]);
  const vistos = Object.entries(errores);
  if (vistos.length > 0) {
    const ahora = validar();
    const siguen = vistos.filter(
      ([campo, mensaje]) =>
        ahora[campo as Campo] === mensaje ||
        (campo === "correos" && rechazados === claveCorreos),
    );
    if (siguen.length < vistos.length) {
      setErrores(Object.fromEntries(siguen));
    }
  }

  function mostrar(nuevos: Errores): boolean {
    setErrores(nuevos);
    if (Object.keys(nuevos).length === 0) {
      return false;
    }
    if (
      EN_OPCIONES.some((campo) => nuevos[campo]) ||
      (nuevos.correos && !correoMalo(0))
    ) {
      setMas(true);
    }
    if (nuevos.modalidades) {
      setVerModalidades(true);
    }
    setAEnfocar((n) => n + 1);
    return true;
  }

  function validar(): Errores {
    const leido = (editando ? esquemaCambios : esquemaBorrador).safeParse(
      formulario,
    );
    return leido.success ? {} : erroresDe(leido.error);
  }

  function guardar() {
    setAviso("");
    if (mostrar(validar())) {
      return;
    }
    iniciar(async () => {
      const r = await sinCaerse(
        () =>
          editando ? editar(token, formulario) : crear(formulario, trampa),
        "guardar",
      );
      if (esFallo(r)) {
        setAviso(r.fallo);
      } else if (r.estado === "errores") {
        setRechazados(claveCorreos);
        mostrar(r.errores);
      } else if (r.estado === "aviso") {
        setAviso(r.mensaje);
      } else {
        if (r.ver !== null) {
          guardarAlerta({
            id: idDeToken(r.ver),
            ver: r.ver,
            ...(r.editar !== undefined && { editar: r.editar }),
            nombre: r.nombre,
            zona: todo ? "Todo el país" : LISTA.format(deps),
          });
        }
        setHecho(r);
      }
    });
  }

  if (hecho !== null) {
    if (editando && hecho.envios.length === 0) {
      return (
        <div className="ok" role="status">
          <h2 className="t-sec">Alerta guardada</h2>
          <div className="acts2">
            <Link
              className="btn btn-pri"
              href={`/oportunidades?alerta=${hecho.ver}`}
            >
              Ir a tu bandeja
            </Link>
          </div>
        </div>
      );
    }
    return <Enviado ver={hecho.ver} envios={hecho.envios} />;
  }

  const fichas = [
    ...PRINCIPALES,
    ...deps.filter((d) => !PRINCIPALES.includes(d)),
  ];
  const caben = correos.slice(0, Math.max(cupo, 0));
  const elegidas = MODALIDADES.filter((m) => modalidades.includes(m.patron));
  const resumenModalidades = LISTA.format(
    elegidas.map((m, i) => (i === 0 ? m.corto : m.corto.toLowerCase())),
  );
  const resumen = [
    todo
      ? "Todo el país"
      : deps.length > 0
        ? LISTA.format(deps)
        : "Sin departamento",
    cuantos(unidades.length, "unidad", "unidades"),
    cuantos(rubros.length, "rubro", "rubros"),
    cuantos(excluir.length, "palabra excluida", "palabras excluidas"),
    cuantos(
      llenos.slice(1).filter((c) => c !== "").length,
      "correo más",
      "correos más",
    ),
    frecuencia === "diaria" ? "cada mañana" : "cada lunes",
  ]
    .filter(Boolean)
    .join(" · ");
  const campoCorreo = (valor: string, i: number) => (
    <div className="fld" key={i}>
      <label className="fl" htmlFor={`mail-${i}`}>
        {i > 0
          ? `Correo ${i + 1}`
          : editando
            ? "Agregar un correo"
            : "Tu correo"}
      </label>
      <div className="add">
        <input
          className="in"
          id={`mail-${i}`}
          type="email"
          autoComplete={i === 0 ? "email" : "off"}
          value={valor}
          onChange={(e) => setCorreos(correos.with(i, e.target.value))}
          aria-invalid={malos[i] ? true : undefined}
          aria-describedby={malos[i] ? "mail-h err-correos" : "mail-h"}
        />
        {i > 0 && (
          <button
            type="button"
            className="btn btn-gh"
            aria-label={`Quitar correo ${i + 1}`}
            onClick={() => setCorreos(correos.filter((_, j) => j !== i))}
          >
            <Icono nombre="x" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="lay">
      <form
        className="frm"
        ref={form}
        noValidate
        aria-busy={guardando || undefined}
        onSubmit={(e) => {
          e.preventDefault();
          guardar();
        }}
      >
        <div className="fld">
          <label className="fl" htmlFor="vendo">
            ¿Qué vendes?
          </label>
          <textarea
            className="in"
            id="vendo"
            rows={2}
            maxLength={MAX_TEXTO}
            placeholder="Por ejemplo: cloro, escobas"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            aria-describedby={
              errores.palabras ? "vendo-h err-palabras" : "vendo-h"
            }
            aria-invalid={errores.palabras ? true : undefined}
          />
          <p className="hint" id="vendo-h">
            Sepáralo con comas. Buscamos esas palabras en el título y en los
            productos de cada compra.
          </p>
          <Falla campo="palabras" errores={errores} />
        </div>
        {destinatarios.length > 0 && (
          <ul className="dest">
            {destinatarios.map((d) => (
              <li key={d.id}>
                <span>
                  {d.correo}{" "}
                  <span className="mut3">
                    {quitar.includes(d.id)
                      ? "se quitará al guardar"
                      : d.confirmado
                        ? "confirmado"
                        : "sin confirmar"}
                  </span>
                </span>
                <button
                  type="button"
                  className="lnk"
                  aria-label={`${quitar.includes(d.id) ? "Conservar" : "Quitar"} ${d.correo}`}
                  onClick={() => setQuitar(alternar(quitar, d.id))}
                >
                  {quitar.includes(d.id) ? "Conservar" : "Quitar"}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="fld">
          {caben.slice(0, 1).map(campoCorreo)}
          <p className="hint" id="mail-h">
            Usamos cada correo solo para mandarte esta alerta. Cada uno confirma
            por su cuenta y puede darse de baja en cualquier momento. No
            necesitas contraseña.
          </p>
          {!falloEnOtroCorreo && <Falla campo="correos" errores={errores} />}
        </div>
        <div>
          <p className="mod-l">
            <span>{resumenModalidades || "Ninguna modalidad elegida"}</span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              className="lnk"
              aria-label="Cambiar modalidades"
              aria-expanded={verModalidades}
              aria-controls="modalidades"
              onClick={() => setVerModalidades(!verModalidades)}
            >
              Cambiar
            </button>
          </p>
          <div
            className="fld"
            id="modalidades"
            hidden={!verModalidades}
            role="group"
            aria-labelledby="modalidades-l"
            aria-invalid={errores.modalidades ? true : undefined}
            aria-describedby={
              errores.modalidades
                ? "modalidades-h err-modalidades"
                : "modalidades-h"
            }
            tabIndex={-1}
          >
            <p className="fl" id="modalidades-l">
              Modalidades incluidas
            </p>
            <p className="hint" id="modalidades-h">
              Son las modalidades en las que todavía se puede ofertar.
            </p>
            <div>
              {MODALIDADES.map(({ patron, nombre }) => (
                <label className="check" key={patron}>
                  <input
                    type="checkbox"
                    checked={modalidades.includes(patron)}
                    onChange={() => cambiarModalidad(patron)}
                  />
                  {nombre}
                </label>
              ))}
            </div>
            <Falla campo="modalidades" errores={errores} />
          </div>
        </div>
        <details
          className="mods mas-op"
          open={mas}
          onToggle={(e) => {
            // «Rubros» es otro details adentro.
            if (e.target === e.currentTarget) {
              setMas(e.currentTarget.open);
            }
          }}
        >
          <summary>
            <span>
              <b className="strong">Más opciones</b>
              <span className="t-sm mut">{resumen}</span>
            </span>
            <Icono nombre="down" />
          </summary>
          <div className="body">
            <div
              className="fld"
              role="group"
              aria-labelledby="excluir-l"
              aria-invalid={errores.excluir ? true : undefined}
              aria-describedby={errores.excluir ? "err-excluir" : undefined}
              tabIndex={-1}
            >
              <p className="fl xl" id="excluir-l">
                <span className="mk" aria-hidden="true">
                  <svg className="i" viewBox="0 0 24 24">
                    <path d="M5 12h14" />
                  </svg>
                </span>
                No me avises de <span className="opt">(opcional)</span>
              </p>
              <Fichas
                palabras={excluir}
                onQuitar={(p) => setExcluir(excluir.filter((e) => e !== p))}
                onAgregar={(p) => setExcluir(sinRepetidas([...excluir, p]))}
                agregar="Agregar"
                etiqueta="Qué no quieres recibir"
                ejemplo="Por ejemplo: mantenimiento"
              />
              <Falla campo="excluir" errores={errores} />
            </div>
            <div className="fld">
              {" "}
              <p className="fl">¿Dónde puedes entregar?</p>
              <p className="hint">
                Por el departamento de la entidad que compra. Elige al menos
                uno.
              </p>
              <label className="check todo">
                <input
                  type="checkbox"
                  checked={todo}
                  onChange={() => setTodo(!todo)}
                />
                Todo el país
              </label>
              <p className="t-lbl or" id="deps-l">
                O elige departamentos
              </p>
              <div
                className="deps"
                role="group"
                aria-labelledby="deps-l"
                aria-invalid={errores.departamentos ? true : undefined}
                aria-describedby={
                  errores.departamentos ? "err-departamentos" : undefined
                }
                tabIndex={-1}
              >
                {fichas.map((d) => (
                  <label className={todo ? "check dim" : "check"} key={d}>
                    <input
                      type="checkbox"
                      checked={todo || deps.includes(d)}
                      disabled={todo}
                      onChange={() => setDeps(alternar(deps, d))}
                    />
                    {d}
                  </label>
                ))}
              </div>
              <label className="other">
                <span className="t-sm mut">Otro departamento</span>
                <select
                  className="in"
                  value=""
                  disabled={todo}
                  onChange={(e) => setDeps([...deps, e.target.value])}
                >
                  <option value="">Elige para agregarlo</option>
                  {DEPARTAMENTOS.filter((d) => !fichas.includes(d)).map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
              <Falla campo="departamentos" errores={errores} />
            </div>{" "}
            <div
              className="fld"
              role="group"
              aria-labelledby="rubros-l"
              aria-describedby={
                errores.rubros ? "rubros-h err-rubros" : "rubros-h"
              }
              aria-invalid={errores.rubros ? true : undefined}
              tabIndex={-1}
            >
              <p className="fl" id="rubros-l">
                Rubro <span className="opt">(opcional)</span>
              </p>
              <p className="hint" id="rubros-h">
                Rubro aproximado, deducido de los productos; no es la categoría
                oficial. Si eliges alguno, las compras sin rubro quedan fuera.
              </p>
              <details className="mods" open={inicial.rubros.length > 0}>
                <summary>
                  <span>
                    Rubros:{" "}
                    <b className="strong">
                      {rubros.length === 0
                        ? "cualquiera"
                        : rubros.length === 1
                          ? "1 elegido"
                          : `${rubros.length} elegidos`}
                    </b>
                  </span>
                  <Icono nombre="down" />
                </summary>
                <div className="body">
                  {opciones.map((r) => (
                    <label className="check" key={r}>
                      <input
                        type="checkbox"
                        checked={rubros.includes(r)}
                        disabled={
                          !rubros.includes(r) && rubros.length >= MAX_RUBROS
                        }
                        onChange={() => setRubros(alternar(rubros, r))}
                      />
                      {r}
                    </label>
                  ))}
                </div>
              </details>
              <Falla campo="rubros" errores={errores} />
            </div>
            <SelectorUnidades
              id="unidades"
              elegidas={unidades}
              onCambio={setUnidades}
              error={errores.unidades}
            />
            <div
              className="fld"
              role="radiogroup"
              aria-labelledby="frecuencia-l"
              aria-invalid={errores.frecuencia ? true : undefined}
              aria-describedby={
                [
                  conDirecta && "frecuencia-h",
                  errores.frecuencia && "err-frecuencia",
                ]
                  .filter(Boolean)
                  .join(" ") || undefined
              }
              tabIndex={-1}
            >
              <p className="fl" id="frecuencia-l">
                ¿Cada cuánto te avisamos?
              </p>
              {conDirecta && (
                <p className="hint" id="frecuencia-h">
                  Las compras directas suelen cerrar en 2 o 3 días.{" "}
                  {frecuencia === "diaria"
                    ? "Por eso este aviso es diario."
                    : "Elige el resumen de cada mañana o quita la compra directa."}
                </p>
              )}
              <label className="radio">
                <input
                  type="radio"
                  name="frecuencia"
                  checked={frecuencia === "diaria"}
                  onChange={() => setFrecuencia("diaria")}
                />
                <span>
                  Un resumen cada mañana
                  <small>{PROMESAS.diaria}</small>
                </span>
              </label>
              {/* Una guardada como semanal con compra directa la sigue viendo:
                  la persona elige qué cambiar, no se cambia sola. */}
              {(!conDirecta || frecuencia === "semanal") && (
                <label className="radio">
                  <input
                    type="radio"
                    name="frecuencia"
                    checked={frecuencia === "semanal"}
                    onChange={() => setFrecuencia("semanal")}
                  />
                  <span>
                    Un resumen semanal, los lunes
                    <small>{PROMESAS.semanal}</small>
                  </span>
                </label>
              )}
              <Falla campo="frecuencia" errores={errores} />
            </div>
            {(caben.length > 1 || correos.length < cupo) && (
              <div className="fld">
                <p className="fl">Más correos</p>
                {caben.slice(1).map((v, i) => campoCorreo(v, i + 1))}
                {falloEnOtroCorreo && (
                  <Falla campo="correos" errores={errores} />
                )}
                {correos.length < cupo && (
                  <div>
                    <button
                      type="button"
                      className="lnk"
                      onClick={() => setCorreos([...correos, ""])}
                    >
                      <Icono nombre="plus" />
                      Agregar otro correo
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </details>

        {/* Trampa para robots: fuera de la vista y del foco. */}
        <input
          className="trampa"
          name="sitio_web"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          value={trampa}
          onChange={(e) => setTrampa(e.target.value)}
        />

        {tarda && (
          <p className="err" role="alert">
            {SIN_RESPUESTA_FORMULARIO}
          </p>
        )}
        {aviso && (
          <p className="err" role="alert">
            {aviso}
          </p>
        )}

        <div className="acts">
          <button type="submit" className="btn btn-pri" disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar alerta"}
          </button>
          {editando && (
            <Link className="btn btn-gh" href="/oportunidades">
              Cancelar
            </Link>
          )}
        </div>
      </form>

      <Vista formulario={formulario} />
    </div>
  );
}

function Falla({ campo, errores }: { campo: Campo; errores: Errores }) {
  return errores[campo] ? (
    <p className="err" id={`err-${campo}`} role="alert">
      {errores[campo]}.
    </p>
  ) : null;
}

/** Fichas con ×, y «Agregar» que abre un campo. */
function Fichas({
  palabras,
  onQuitar,
  onAgregar,
  agregar,
  etiqueta,
  ejemplo,
}: {
  palabras: string[];
  onQuitar: (palabra: string) => void;
  onAgregar: (palabra: string) => void;
  agregar: string;
  etiqueta: string;
  ejemplo: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const [borrador, setBorrador] = useState("");
  const cerrar = () => {
    setAbierto(false);
    setBorrador("");
  };
  const sumar = () => {
    const palabra = borrador.trim();
    if (palabra !== "") {
      onAgregar(palabra);
    }
    cerrar();
  };
  return (
    <>
      <div className="toks">
        {palabras.map((p) => (
          <span className="tok" key={p}>
            {p}
            <button
              type="button"
              aria-label={`Quitar ${p}`}
              onClick={() => onQuitar(p)}
            >
              <Icono nombre="x" />
            </button>
          </span>
        ))}
      </div>
      {abierto ? (
        <div className="add">
          <input
            className="in"
            autoFocus
            maxLength={MAX_LARGO_PALABRA}
            aria-label={etiqueta}
            placeholder={ejemplo}
            value={borrador}
            onChange={(e) => setBorrador(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                sumar();
              } else if (e.key === "Escape") {
                cerrar();
              }
            }}
          />
          <button type="button" className="btn btn-sec" onClick={sumar}>
            Agregar
          </button>
          <button type="button" className="btn btn-gh" onClick={cerrar}>
            Cancelar
          </button>
        </div>
      ) : (
        <div>
          <button
            type="button"
            className="lnk"
            onClick={() => setAbierto(true)}
          >
            <Icono nombre="plus" />
            {agregar}
          </button>
        </div>
      )}
    </>
  );
}

/** Los filtros que la vista previa necesita; `null` si todavía no alcanzan. */
function cuerpoDeVista(f: Formulario): string | null {
  if (
    f.palabras.length === 0 ||
    (!f.todoElPais && f.departamentos.length === 0) ||
    f.modalidades.length === 0
  ) {
    return null;
  }
  const { palabras, excluir, todoElPais, departamentos } = f;
  return JSON.stringify({
    palabras,
    excluir,
    todoElPais,
    departamentos,
    rubros: f.rubros,
    unidades: f.unidades,
    modalidades: f.modalidades,
  });
}

/** Por qué no valen las palabras; `null` si valen o si aún no hay. */
function motivoDe(f: Formulario): string | null {
  if (f.palabras.length === 0) {
    return null;
  }
  const leido = esquemaFiltros.safeParse(f);
  const { palabras, excluir }: Errores = leido.success
    ? {}
    : erroresDe(leido.error);
  return (
    palabras ?? (excluir === undefined ? null : `«No me avises de»: ${excluir}`)
  );
}

/** Una consulta por cambio, con pausa. */
function useVista(cuerpo: string | null) {
  const [dato, setDato] = useState<{
    cuerpo: string;
    vista: VistaPrevia | null;
  }>();
  useEffect(() => {
    if (cuerpo === null) {
      return;
    }
    const corte = new AbortController();
    const espera = setTimeout(() => {
      fetch("/oportunidades/alerta/vista", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: cuerpo,
        signal: corte.signal,
      })
        .then((r) => (r.ok ? (r.json() as Promise<VistaPrevia>) : null))
        .then((vista) => setDato({ cuerpo, vista }))
        .catch(() => {
          if (!corte.signal.aborted) {
            setDato({ cuerpo, vista: null });
          }
        });
    }, 400);
    return () => {
      clearTimeout(espera);
      corte.abort();
    };
  }, [cuerpo]);
  return dato;
}

function Vista({ formulario }: { formulario: Formulario }) {
  const [abierta, setAbierta] = useState(false);
  const motivo = motivoDe(formulario);
  const cuerpo = motivo === null ? cuerpoDeVista(formulario) : null;
  const dato = useVista(cuerpo);
  const donde = formulario.todoElPais
    ? "todo el país"
    : LISTA.format(formulario.departamentos);

  let contenido;
  if (cuerpo === null || !dato?.vista) {
    contenido = (
      <>
        <p className="t-lbl">Vista previa</p>
        <p className="t-sm mut">
          {formulario.palabras.length === 0
            ? "Agrega una palabra de lo que vendes para ver cuántas compras te habrían llegado."
            : motivo !== null
              ? `${motivo}.`
              : cuerpo === null
                ? "Elige al menos un departamento y una modalidad para ver cuántas compras te habrían llegado."
                : dato?.cuerpo === cuerpo
                  ? "No pudimos calcular la vista previa. Puedes guardar la alerta igual."
                  : "Calculando…"}
        </p>
      </>
    );
  } else {
    const { total, porSemana, ejemplos, rubro } = dato.vista;
    const compras = total === 1 ? "compra" : "compras";
    const semana = Math.round(porSemana);
    contenido = (
      <>
        <p className="pv-s">
          <span>
            Te habrían llegado <b className="num">{total}</b> {compras} en 30
            días
          </span>
          <button
            type="button"
            className="lnk"
            aria-expanded={abierta}
            aria-controls="pv-full"
            onClick={() => setAbierta(!abierta)}
          >
            {abierta ? "Ocultar ejemplos" : "Ver ejemplos"}
          </button>
        </p>
        <div className="pv-full" id="pv-full">
          <p className="t-lbl">Vista previa, con {donde}</p>
          <p className="pv-n">
            En los últimos 30 días te habrían llegado{" "}
            <span className="num">{total}</span> {compras}
          </p>
          {total > 0 && (
            <p className="t-sm mut">
              {porSemana < 1
                ? "Menos de una por semana."
                : semana === 1
                  ? "Una por semana."
                  : `Unas ${semana} por semana.`}{" "}
              {rubro && `Rubro más frecuente (aproximado): ${rubro}. `}
              Ejemplos, primero los que traen tu palabra en el título:
            </p>
          )}
          <ul>
            {ejemplos.map((e) => (
              <li key={e.nog}>
                <b>{aTitulo(e.titulo) || "Título no publicado"}</b>
                <span className="mut">
                  {[
                    aTitulo(e.entidad),
                    e.departamento && aDepartamento(e.departamento),
                    aTitulo(e.modalidad?.replace(/\s*\(.*$/su, "")),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </li>
            ))}
          </ul>
          {total <= DEMASIADAS && (
            <p className="t-sm mut3">
              ¿Muchas? Usa palabras más específicas. ¿Pocas? Agrega productos o
              departamentos.
            </p>
          )}
        </div>
        {total > DEMASIADAS && (
          <p className="warn">
            Son muchas: {formatoEntero(total)} compras en 30 días. Prueba con
            palabras más específicas, como «cloro para piscina» en vez de
            «cloro», o acota en «Más opciones». Puedes guardarla así.
          </p>
        )}
      </>
    );
  }
  return (
    <aside
      className={abierta ? "pv open" : "pv"}
      aria-label="Vista previa"
      aria-live="polite"
    >
      <p className="t-sm strong">
        {formulario.frecuencia === "diaria"
          ? "Normalmente te avisamos dos días después de que se publica, con el plazo habitual de esa unidad para ofertar."
          : PROMESAS.semanal}
      </p>
      {contenido}
    </aside>
  );
}
