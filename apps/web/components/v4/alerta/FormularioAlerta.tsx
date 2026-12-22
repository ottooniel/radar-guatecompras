"use client";

// aria-invalid va en el role="group" del paso o filtro que falla.
/* eslint-disable jsx-a11y/role-supports-aria-props */

import {
  DEMASIADAS,
  erroresDe,
  esquemaBorrador,
  esquemaCambios,
  MAX_DESTINATARIOS,
  MAX_LARGO_PALABRA,
  palabrasDeTexto,
  PROMESAS,
  sinRepetidas,
  type Campo,
  type Errores,
  type Formulario,
  type Frecuencia,
} from "@radar-guatecompras/core/alerta-borrador";
import type { VistaPrevia } from "@radar-guatecompras/core/alertas";
import { DEPARTAMENTOS } from "@radar-guatecompras/core/lugares";
import {
  incluyeCompraDirecta,
  MODALIDADES,
} from "@radar-guatecompras/core/modalidades";
import { MAX_RUBROS } from "@radar-guatecompras/core/parametros";
import { aDepartamento, aTitulo } from "@radar-guatecompras/core/titulo";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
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

const PASO: Record<Campo, number> = {
  palabras: 1,
  excluir: 1,
  rubros: 1,
  departamentos: 2,
  unidades: 2,
  modalidades: 2,
  correos: 3,
  frecuencia: 3,
};

const SIGUIENTE = [
  "Siguiente: dónde entregas",
  "Siguiente: a quién avisamos",
  "Guardar alerta",
];

const LISTA = new Intl.ListFormat("es", { type: "conjunction" });
const esCorreo = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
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
  const [texto, setTexto] = useState("");
  const [agregadas, setAgregadas] = useState(inicial.palabras);
  const [quitadas, setQuitadas] = useState<string[]>([]);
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
  const [paso, setPaso] = useState(1);
  const [errores, setErrores] = useState<Errores>({});
  const [aEnfocar, setAEnfocar] = useState(0);
  const [aviso, setAviso] = useState("");
  const [hecho, setHecho] = useState<Extract<
    Resultado,
    { estado: "ok" }
  > | null>(null);
  const [guardando, iniciar] = useTransition();
  const tarda = useTardanza(guardando);
  const form = useRef<HTMLFormElement>(null);

  const palabras = sinRepetidas([
    ...palabrasDeTexto(texto),
    ...agregadas,
  ]).filter((p) => !quitadas.includes(p.toLocaleLowerCase("es-GT")));

  const quitados = destinatarios.filter((d) => quitar.includes(d.id)).length;
  const quedan = destinatarios.length - quitados;
  const cupo = MAX_DESTINATARIOS - quedan;

  const formulario: Formulario = {
    palabras,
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

  /** Al agregar la compra directa, el aviso pasa a diario y el paso 3 lo dice. */
  function cambiarModalidad(patron: string) {
    const nuevas = alternar(modalidades, patron);
    setModalidades(nuevas);
    if (nuevas.includes(patron) && incluyeCompraDirecta([patron])) {
      setFrecuencia("diaria");
    }
  }

  useEffect(() => {
    if (aEnfocar > 0) {
      form.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus();
    }
  }, [aEnfocar]);

  function mostrar(nuevos: Errores, hasta = 3): boolean {
    const visibles = Object.fromEntries(
      Object.entries(nuevos).filter(([c]) => PASO[c as Campo] <= hasta),
    ) as Errores;
    setErrores(visibles);
    const primero = Math.min(
      ...Object.keys(visibles).map((c) => PASO[c as Campo]),
    );
    if (primero === Infinity) {
      return false;
    }
    setPaso(primero);
    setAEnfocar((n) => n + 1);
    return true;
  }

  /** Avanzar o retroceder: el foco va al título del paso nuevo. */
  function irAlPaso(n: number) {
    flushSync(() => setPaso(n));
    form.current?.querySelector<HTMLElement>(`#st${n}`)?.focus();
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
  const clase = (n: number) => (paso === n ? "step on" : "step");
  const quitarPalabra = (p: string) => {
    setQuitadas([...quitadas, p.toLocaleLowerCase("es-GT")]);
    setAgregadas(agregadas.filter((a) => a !== p));
  };
  const agregarPalabra = (p: string) => {
    setQuitadas(quitadas.filter((q) => q !== p.toLocaleLowerCase("es-GT")));
    setAgregadas([...agregadas, p]);
  };

  return (
    <>
      <div className="prog" aria-live="polite">
        <span className="t-lbl">Paso {paso} de 3</span>
        <div className="prog-bar" aria-hidden="true">
          {[1, 2, 3].map((n) => (
            <i key={n} className={paso >= n ? "on" : ""} />
          ))}
        </div>
      </div>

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
          <section className={clase(1)} role="group" aria-labelledby="st1">
            <h2 className="t-sec" id="st1" tabIndex={-1}>
              <span className="num">1 de 3</span>¿Qué vendes?
            </h2>
            <div className="fld">
              <label className="fl" htmlFor="vendo">
                Descríbelo en tus palabras
              </label>
              <p className="hint" id="vendo-h">
                Separa lo que vendes con comas. Buscamos esas palabras en el
                título y en los productos de cada compra.
              </p>
              <textarea
                className="in"
                id="vendo"
                rows={3}
                maxLength={600}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                aria-describedby={
                  errores.palabras ? "vendo-h err-palabras" : "vendo-h"
                }
                aria-invalid={errores.palabras ? true : undefined}
              />
            </div>
            <div className="fld">
              <p className="fl">Lo que entendimos</p>
              <Entendido formulario={formulario} />
              <Fichas
                palabras={palabras}
                onQuitar={quitarPalabra}
                onAgregar={agregarPalabra}
                agregar="Agregar palabra"
                etiqueta="Palabra nueva"
                ejemplo="Por ejemplo: jabón líquido"
              />
              <Falla campo="palabras" errores={errores} />
            </div>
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
          </section>

          <section className={clase(2)} role="group" aria-labelledby="st2">
            <h2 className="t-sec" id="st2" tabIndex={-1}>
              <span className="num">2 de 3</span>¿Dónde puedes entregar?
            </h2>
            <div className="fld">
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
            </div>
            <SelectorUnidades
              id="unidades"
              elegidas={unidades}
              onCambio={setUnidades}
              error={errores.unidades}
            />
            <div
              className="fld"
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
          </section>

          <section className={clase(3)} role="group" aria-labelledby="st3">
            <h2 className="t-sec" id="st3" tabIndex={-1}>
              <span className="num">3 de 3</span>¿A quién le avisamos?
            </h2>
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
              {correos.slice(0, Math.max(cupo, 0)).map((valor, i) => {
                const malo =
                  errores.correos !== undefined &&
                  (valor.trim() === ""
                    ? i === 0 && !editando
                    : !esCorreo(valor) ||
                      correos.every((c) => c.trim() === "" || esCorreo(c)));
                return (
                  <div className="fld" key={i}>
                    <label className="fl" htmlFor={`mail-${i}`}>
                      {i === 0
                        ? editando
                          ? "Agregar un correo"
                          : "Tu correo"
                        : `Correo ${i + 1}`}
                    </label>
                    <div className="add">
                      <input
                        className="in"
                        id={`mail-${i}`}
                        type="email"
                        autoComplete={i === 0 ? "email" : "off"}
                        value={valor}
                        onChange={(e) =>
                          setCorreos(correos.with(i, e.target.value))
                        }
                        aria-invalid={malo ? true : undefined}
                        aria-describedby={
                          errores.correos ? "mail-h err-correos" : "mail-h"
                        }
                      />
                      {i > 0 && (
                        <button
                          type="button"
                          className="btn btn-gh"
                          aria-label={`Quitar correo ${i + 1}`}
                          onClick={() =>
                            setCorreos(correos.filter((_, j) => j !== i))
                          }
                        >
                          <Icono nombre="x" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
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
              <p className="hint" id="mail-h">
                Usamos cada correo solo para mandarte esta alerta. Cada uno
                confirma por su cuenta y puede darse de baja en cualquier
                momento. No necesitas contraseña.
              </p>
              <Falla campo="correos" errores={errores} />
            </div>
            <div
              className="fld"
              role="radiogroup"
              aria-label="Frecuencia"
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
          </section>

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

          <div className="nav-s">
            {paso === 1 ? (
              <Link className="btn btn-gh" href="/oportunidades">
                Cancelar
              </Link>
            ) : (
              <button
                type="button"
                className="btn btn-gh"
                onClick={() => irAlPaso(paso - 1)}
              >
                <Icono nombre="back" />
                Atrás
              </button>
            )}
            <button
              key={paso === 3 ? "guardar" : "seguir"}
              type={paso === 3 ? "submit" : "button"}
              className="btn btn-pri"
              disabled={guardando}
              onClick={
                paso === 3
                  ? undefined
                  : () => {
                      if (!mostrar(validar(), paso)) {
                        irAlPaso(paso + 1);
                      }
                    }
              }
            >
              {paso === 3 && guardando ? "Guardando…" : SIGUIENTE[paso - 1]}
            </button>
          </div>
          <div className="acts">
            <button type="submit" className="btn btn-pri" disabled={guardando}>
              {guardando ? "Guardando…" : "Guardar alerta"}
            </button>
            <Link className="btn btn-gh" href="/oportunidades">
              Cancelar
            </Link>
          </div>
        </form>

        <Vista formulario={formulario} />
      </div>
    </>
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

/** Una consulta por cambio, con pausa: la comparten el paso 1 y el costado. */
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

function Entendido({ formulario }: { formulario: Formulario }) {
  const dato = useVista(cuerpoDeVista(formulario));
  const rubro = dato?.vista?.rubro;
  return (
    <p className="rubro">
      {rubro && (
        <>
          Rubro más frecuente (aproximado): <b>{rubro}</b>.{" "}
        </>
      )}
      Quita una palabra con su ×.
    </p>
  );
}

function Vista({ formulario }: { formulario: Formulario }) {
  const [abierta, setAbierta] = useState(false);
  const cuerpo = cuerpoDeVista(formulario);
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
            : cuerpo === null
              ? "Elige al menos un departamento y una modalidad para ver cuántas compras te habrían llegado."
              : dato?.cuerpo === cuerpo
                ? "No pudimos calcular la vista previa. Puedes guardar la alerta igual."
                : "Calculando…"}
        </p>
      </>
    );
  } else {
    const { total, porSemana, ejemplos } = dato.vista;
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
              Las más recientes:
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
              ¿Muchas? Quita un departamento o agrega algo a «No me avises de».
              ¿Pocas? Agrega productos o departamentos.
            </p>
          )}
        </div>
        {total > DEMASIADAS && (
          <p className="warn">
            Esta alerta habría traído {total} compras al mes. Prueba quitar
            «Todo el país», acotar por rubro o por unidad, o agregar algo a «No
            me avises de».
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
          ? "Te avisamos al día siguiente de publicada, con el plazo habitual de esa unidad para ofertar."
          : PROMESAS.semanal}
      </p>
      {contenido}
    </aside>
  );
}
