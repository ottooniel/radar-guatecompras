"use client";

// aria-invalid va en el fieldset o role="group" del filtro que falla.
/* eslint-disable jsx-a11y/role-supports-aria-props */

import {
  correoValido,
  erroresDe,
  esquemaBorrador,
  esquemaCambios,
  MAX_DESTINATARIOS,
  PROMESAS,
  type Campo,
  type Errores,
  type Frecuencia,
} from "@radar-guatecompras/core/alerta-borrador";
import { DEPARTAMENTOS } from "@radar-guatecompras/core/lugares";
import {
  incluyeCompraDirecta,
  MODALIDADES,
} from "@radar-guatecompras/core/modalidades";
import { MAX_RUBROS } from "@radar-guatecompras/core/parametros";
import Link from "next/link";
import {
  useActionState,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from "react";
import {
  crear,
  editar,
  enviarSinJavaScript,
} from "@/app/(v4)/oportunidades/alerta/acciones";
import {
  esFallo,
  SIN_RESPUESTA_FORMULARIO,
  sinCaerse,
} from "@/lib/sin-conexion";
import { useTardanza } from "@/lib/use-tardanza";
import { Icono } from "../iconos";
import { CampoPalabras } from "./CampoPalabras";
import { Enviado, Listo } from "./Enviado";
import { guardarAlerta, idDeToken } from "./misAlertas";
import { SelectorUnidades, type Unidad } from "./SelectorUnidades";
import {
  aFormulario,
  aTexto,
  leerValores,
  palabrasDe,
  type Valores,
} from "./valores";
import { ResumenDeVista, useVista, VistaPrevia } from "./VistaPrevia";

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

const sinCambios = () => () => {};

/** Las palabras guardadas pasan a etiquetas; lo que se escribió sigue escrito. */
function conEtiquetas(v: Valores, inicial: Inicial): Valores {
  return {
    ...v,
    ...(inicial.texto === undefined &&
      v.texto === aTexto(inicial.palabras) && {
        palabras: inicial.palabras,
        texto: "",
      }),
    ...(v.textoExcluir === aTexto(inicial.excluir) && {
      excluir: inicial.excluir,
      textoExcluir: "",
    }),
  };
}

/**
 * Lo escrito o marcado antes de que cargue el JavaScript. Se lee al calcular
 * el primer estado: después React pone sus valores y ya no está.
 */
function escritoAntes(): Valores | null {
  const form =
    typeof document === "undefined"
      ? null
      : document.querySelector<HTMLFormElement>("form.frm");
  return form === null ? null : leerValores(new FormData(form));
}

const LISTA = new Intl.ListFormat("es", { type: "conjunction" });
const alternar = (lista: string[], valor: string) =>
  lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor];

export function FormularioAlerta({
  inicial,
  rubros: opciones,
  token,
  destinatarios = [],
  volver = "/oportunidades",
  porOmision = false,
}: {
  inicial: Inicial;
  /** Rubros que hay en la base. */
  rubros: string[];
  /** Token de editar; sin él se crea una alerta. */
  token?: string;
  destinatarios?: DestinatarioVisible[];
  /** A dónde lleva «Cancelar». */
  volver?: string;
  /** Las modalidades marcadas las puso Radar, no la búsqueda. */
  porOmision?: boolean;
}) {
  const editando = token !== undefined;
  /** Sin JavaScript, el formulario llega aquí y la página vuelve con esto. */
  const [nativo, enviarNativo] = useActionState(enviarSinJavaScript, null);
  const devuelto = nativo?.resultado;
  const hidratando = useSyncExternalStore(
    sinCambios,
    () => false,
    () => true,
  );
  const [antes] = useState(() => (hidratando ? escritoAntes() : null));
  const [valores, setValores] = useState<Valores>(() => {
    const base = nativo?.valores ?? {
      palabras: [],
      texto: inicial.texto ?? aTexto(inicial.palabras),
      excluir: [],
      textoExcluir: aTexto(inicial.excluir),
      todoElPais: inicial.todoElPais,
      departamentos: inicial.departamentos,
      rubros: inicial.rubros,
      unidades: [],
      modalidades: inicial.modalidades,
      frecuencia: inicial.frecuencia,
      correos: [""],
    };
    return hidratando ? base : conEtiquetas(base, inicial);
  });
  const cambiar = (parte: Partial<Valores>) =>
    setValores((v) => ({ ...v, ...parte }));
  const { departamentos, rubros, modalidades, frecuencia, correos } = valores;
  const [unidades, setUnidades] = useState(inicial.unidades);
  const [quitar, setQuitar] = useState<string[]>([]);
  const [trampa, setTrampa] = useState("");
  // Una unidad o un rubro que la persona no eligió aquí se ven al llegar.
  const [mas, setMas] = useState(
    inicial.rubros.length > 0 || inicial.unidades.length > 0,
  );
  const [errores, setErrores] = useState<Errores>(
    devuelto?.estado === "errores" ? devuelto.errores : {},
  );
  /** Los correos que rechazó el servidor: aquí no hay cómo volver a revisarlos. */
  const [rechazados, setRechazados] = useState<string | null>(
    devuelto?.estado === "errores" ? JSON.stringify([correos, []]) : null,
  );
  /** Las palabras que el servidor no puede buscar: el aviso sigue hasta cambiarlas. */
  const [sinBuscar, setSinBuscar] = useState<string | null>(() =>
    devuelto?.estado === "errores" && devuelto.errores.palabras
      ? JSON.stringify(aFormulario(valores, inicial).palabras)
      : null,
  );
  const [aEnfocar, setAEnfocar] = useState(0);
  const [aviso, setAviso] = useState(
    devuelto?.estado === "aviso" ? devuelto.mensaje : "",
  );
  const [hecho, setHecho] = useState(
    devuelto?.estado === "ok" ? devuelto : null,
  );
  const [guardando, iniciar] = useTransition();
  const tarda = useTardanza(guardando);
  const form = useRef<HTMLFormElement>(null);

  const quitados = destinatarios.filter((d) => quitar.includes(d.id)).length;
  const cupo = MAX_DESTINATARIOS - (destinatarios.length - quitados);

  const formulario = aFormulario(
    { ...valores, unidades: unidades.map((u) => u.valor) },
    inicial,
    quitar,
  );

  const vista = useVista(formulario);

  // Sin ninguna marcada todavía no hay nada que explicar: falta elegir.
  const conDirecta =
    modalidades.length > 0 && incluyeCompraDirecta(modalidades);

  /** Al agregar la compra directa, el aviso pasa a diario y el paso 5 lo dice. */
  function cambiarModalidad(patron: string) {
    const nuevas = alternar(modalidades, patron);
    cambiar({
      modalidades: nuevas,
      ...(nuevas.includes(patron) &&
        incluyeCompraDirecta([patron]) && { frecuencia: "diaria" }),
    });
  }

  // En un efecto y no como primer estado: ese tiene que ser igual al del
  // servidor. Antes de pintar, para que el campo no parpadee.
  useLayoutEffect(() => {
    if (antes !== null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setValores(conEtiquetas(antes, inicial));
    }
    // `inicial` es nuevo en cada carga; esto va solo al hidratar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  // Un error corregido se quita al momento. Solo se quitan: los nuevos salen al
  // guardar, no mientras la persona escribe.
  const claveCorreos = JSON.stringify([correos, quitar]);
  const clavePalabras = JSON.stringify(formulario.palabras);
  const vistos = Object.entries(errores);
  if (vistos.length > 0) {
    const ahora = validar();
    const siguen = vistos.filter(
      ([campo, mensaje]) =>
        ahora[campo as Campo] === mensaje ||
        (campo === "correos" && rechazados === claveCorreos) ||
        (campo === "palabras" && sinBuscar === clavePalabras),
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
    if (nuevos.rubros || nuevos.unidades) {
      setMas(true);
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
        setSinBuscar(r.errores.palabras ? clavePalabras : null);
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
            zona: valores.todoElPais
              ? "Todo el país"
              : LISTA.format(departamentos),
          });
        }
        setHecho(r);
      }
    });
  }

  if (hecho !== null) {
    if (editando && hecho.envios.length === 0) {
      return (
        <Listo titulo="Guardamos los cambios">
          <p>Valen desde el próximo aviso.</p>
          <div className="acts">
            <Link
              className="btn btn-pri"
              href={`/oportunidades?alerta=${hecho.ver}`}
            >
              Ir a tu bandeja
            </Link>
          </div>
        </Listo>
      );
    }
    return <Enviado ver={hecho.ver} envios={hecho.envios} />;
  }

  const caben = correos.slice(0, Math.max(cupo, 0));
  const otros = DEPARTAMENTOS.filter((d) => !PRINCIPALES.includes(d));
  const opcionDepartamento = (d: string) => (
    <label className="opcion" key={d}>
      <input
        type="checkbox"
        name="departamento"
        value={d}
        checked={departamentos.includes(d)}
        onChange={() => cambiar({ departamentos: alternar(departamentos, d) })}
      />
      {d}
    </label>
  );
  const activos = rubros.length + unidades.length;

  return (
    <div className="lay">
      <form
        className="frm"
        ref={form}
        noValidate
        action={enviarNativo}
        aria-busy={guardando || undefined}
        onSubmit={(e) => {
          e.preventDefault();
          guardar();
        }}
      >
        {editando && <input type="hidden" name="t" value={token} />}
        <Paso n={1} titulo="Qué vendes">
          <p className="hint" id="vendo-h">
            Te avisamos si alguna de estas palabras aparece en el título o en
            los productos del concurso.
          </p>
          <CampoPalabras
            id="vendo"
            name="vendo"
            etiqueta="¿Qué vendes?"
            lista="Palabras de lo que vendes"
            agregar="Agregar palabra"
            ejemplo={
              valores.palabras.length > 0
                ? "Otra palabra"
                : "Por ejemplo: cloro, escobas"
            }
            palabras={valores.palabras}
            texto={valores.texto}
            separar={(t) => palabrasDe("palabras", t, inicial.palabras)}
            onCambio={(palabras, texto) => cambiar({ palabras, texto })}
            describe="vendo-h"
            error={errores.palabras && "err-palabras"}
          />
          <Falla campo="palabras" errores={errores} />
          <ResumenDeVista {...vista} />
        </Paso>

        <Paso n={2} titulo="No te avisamos de" opcional>
          <p className="hint" id="excluir-h">
            Si el concurso tiene una de estas palabras, no te lo mandamos.
          </p>
          <CampoPalabras
            id="excluir"
            name="excluir"
            etiqueta="Qué no quieres recibir"
            lista="Palabras que no quieres recibir"
            agregar="Agregar palabra que no quieres"
            ejemplo={
              valores.excluir.length > 0
                ? "Otra palabra"
                : "Por ejemplo: mantenimiento"
            }
            palabras={valores.excluir}
            texto={valores.textoExcluir}
            separar={(t) => palabrasDe("excluir", t, inicial.excluir)}
            onCambio={(excluir, textoExcluir) =>
              cambiar({ excluir, textoExcluir })
            }
            describe="excluir-h"
            error={errores.excluir && "err-excluir"}
          />
          <Falla campo="excluir" errores={errores} />
        </Paso>

        <Paso
          n={3}
          titulo="Departamento del comprador"
          describe="departamentos-h"
          error={errores.departamentos && "err-departamentos"}
        >
          <p className="hint" id="departamentos-h">
            Es el de la entidad que compra. El lugar de entrega puede ser otro:
            confírmalo en las bases.
          </p>
          <div className="tarjetas">
            <label className="radio">
              <input
                type="radio"
                name="donde"
                value="pais"
                checked={valores.todoElPais}
                onChange={() => cambiar({ todoElPais: true })}
              />
              <b>Todo el país</b>
            </label>
            <label className="radio">
              <input
                type="radio"
                name="donde"
                value="departamentos"
                checked={!valores.todoElPais}
                onChange={() => cambiar({ todoElPais: false })}
              />
              <b>Elegir departamentos</b>
            </label>
          </div>
          {/* Se ve con «Elegir departamentos» marcado (CSS): también sin
              JavaScript. */}
          <div className="deps" role="group" aria-label="Departamentos">
            <div className="opciones">
              {PRINCIPALES.map(opcionDepartamento)}
            </div>
            <details
              open={inicial.departamentos.some((d) => !PRINCIPALES.includes(d))}
            >
              <summary className="lnk">
                Ver los otros {otros.length} departamentos
              </summary>
              <div className="opciones">{otros.map(opcionDepartamento)}</div>
            </details>
          </div>
          <Falla campo="departamentos" errores={errores} />
        </Paso>

        <Paso
          n={4}
          titulo="Qué concursos"
          describe="modalidades-h"
          error={errores.modalidades && "err-modalidades"}
        >
          <p className="hint" id="modalidades-h">
            Son las modalidades en las que todavía se puede ofertar.
            {porOmision &&
              " Marcamos las dos de montos menores; agrega las demás si te interesan."}
          </p>
          <div className="opciones">
            {MODALIDADES.map(({ patron, nombre }) => (
              <label className="opcion" key={patron}>
                <input
                  type="checkbox"
                  name="modalidad"
                  value={patron}
                  checked={modalidades.includes(patron)}
                  onChange={() => cambiarModalidad(patron)}
                />
                {nombre}
              </label>
            ))}
          </div>
          <Falla campo="modalidades" errores={errores} />
          <details
            className="mas-op"
            open={mas}
            onToggle={(e) => setMas(e.currentTarget.open)}
          >
            <summary>
              <span>Rubro y unidad compradora</span>
              <Etiqueta>
                {activos === 0
                  ? "Opcional"
                  : `${activos} ${activos === 1 ? "elegido" : "elegidos"}`}
              </Etiqueta>
              <Icono nombre="down" />
            </summary>
            <div className="body">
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
                  Rubro aproximado
                </p>
                <p className="hint" id="rubros-h">
                  Deducido de los productos; no es la categoría oficial. Si
                  eliges alguno, las compras sin rubro quedan fuera. Hasta{" "}
                  {MAX_RUBROS}.
                </p>
                <div className="rubros">
                  {/* Uno guardado que ya no está en la base sigue a la vista. */}
                  {[...new Set([...opciones, ...inicial.rubros])].map((r) => (
                    <label className="check" key={r}>
                      <input
                        type="checkbox"
                        name="rubro"
                        value={r}
                        checked={rubros.includes(r)}
                        disabled={
                          !rubros.includes(r) && rubros.length >= MAX_RUBROS
                        }
                        onChange={() =>
                          cambiar({ rubros: alternar(rubros, r) })
                        }
                      />
                      {r}
                    </label>
                  ))}
                </div>
                <Falla campo="rubros" errores={errores} />
              </div>
              <div className={unidades.length > 0 ? undefined : "solo-js"}>
                <SelectorUnidades
                  id="unidades"
                  name="unidad"
                  elegidas={unidades}
                  onCambio={setUnidades}
                  error={errores.unidades}
                />
              </div>
            </div>
          </details>
        </Paso>

        <Paso
          n={5}
          titulo="Cada cuánto te avisamos"
          describe={conDirecta ? "frecuencia-h" : undefined}
          error={errores.frecuencia && "err-frecuencia"}
        >
          {conDirecta && (
            <p className="hint" id="frecuencia-h">
              Las compras directas suelen cerrar en 2 o 3 días.{" "}
              {frecuencia === "diaria"
                ? "Por eso este aviso es diario: revísalo el mismo día, porque puede quedar solo uno para ofertar."
                : "Elige el aviso diario o quita la compra directa."}
            </p>
          )}
          <div className="tarjetas dos">
            <label className="radio">
              <input
                type="radio"
                name="frecuencia"
                value="diaria"
                checked={frecuencia === "diaria"}
                onChange={() => cambiar({ frecuencia: "diaria" })}
              />
              <span>
                <b>Diario</b>
                <small>{PROMESAS.diaria}</small>
              </span>
            </label>
            {/* Una guardada como semanal con compra directa la sigue teniendo:
                la persona elige qué cambiar, no se cambia sola. */}
            <label className="radio">
              <input
                type="radio"
                name="frecuencia"
                value="semanal"
                checked={frecuencia === "semanal"}
                disabled={!hidratando && conDirecta && frecuencia === "diaria"}
                onChange={() => cambiar({ frecuencia: "semanal" })}
              />
              <span>
                <b>Semanal, los lunes</b>
                <small>{PROMESAS.semanal}</small>
              </span>
            </label>
          </div>
          <Falla campo="frecuencia" errores={errores} />
        </Paso>

        <Paso
          n={6}
          titulo={editando ? "A qué correos" : "Tu correo"}
          opcional={editando}
        >
          <p className="hint" id="mail-h">
            Te mandamos un enlace para confirmar. No necesitas contraseña y
            puedes pausar la alerta o darte de baja en cualquier momento.
          </p>
          {destinatarios.length > 0 && (
            <ul className="dest">
              {destinatarios.map((d) => (
                <li key={d.id}>
                  <span>
                    {d.correo}{" "}
                    <span className="mut">
                      {quitar.includes(d.id)
                        ? "se quitará al guardar"
                        : d.confirmado
                          ? "confirmado"
                          : "sin confirmar"}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="lnk solo-js"
                    aria-label={`${quitar.includes(d.id) ? "Conservar" : "Quitar"} ${d.correo}`}
                    onClick={() => setQuitar(alternar(quitar, d.id))}
                  >
                    {quitar.includes(d.id) ? "Conservar" : "Quitar"}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {caben.map((valor, i) => (
            <div className="fld correo" key={i}>
              <label
                className={i === 0 && !editando ? "sr" : "fl"}
                htmlFor={`mail-${i}`}
              >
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
                  name="correo"
                  type="email"
                  autoComplete={i === 0 ? "email" : "off"}
                  placeholder="nombre@empresa.com"
                  value={valor}
                  onChange={(e) =>
                    cambiar({ correos: correos.with(i, e.target.value) })
                  }
                  aria-invalid={malos[i] ? true : undefined}
                  aria-describedby={malos[i] ? "mail-h err-correos" : "mail-h"}
                />
                {i > 0 && (
                  <button
                    type="button"
                    className="btn btn-gh"
                    aria-label={`Quitar correo ${i + 1}`}
                    onClick={() =>
                      cambiar({ correos: correos.filter((_, j) => j !== i) })
                    }
                  >
                    <Icono nombre="x" />
                  </button>
                )}
              </div>
            </div>
          ))}
          <Falla campo="correos" errores={errores} />
          {correos.length < cupo && (
            <button
              type="button"
              className="lnk solo-js"
              onClick={() => cambiar({ correos: [...correos, ""] })}
            >
              <Icono nombre="plus" />
              Agregar otro correo
            </button>
          )}
        </Paso>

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

        <div className="fin">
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
              {guardando
                ? "Guardando…"
                : editando
                  ? "Guardar cambios"
                  : "Crear alerta"}
            </button>
            <Link className="lnk" href={volver}>
              Cancelar
            </Link>
          </div>
          <p className="t-sm mut">
            Usamos cada correo solo para mandarle esta alerta.{" "}
            <Link className="lnk" href="/privacidad">
              Privacidad
            </Link>
          </p>
        </div>
      </form>

      <VistaPrevia {...vista} formulario={formulario} editando={editando} />
    </div>
  );
}

function Etiqueta({ children }: { children: ReactNode }) {
  return <span className="etq">{children}</span>;
}

/** Un paso numerado. Con `error`, el foco cae en el grupo entero. */
function Paso({
  n,
  titulo,
  opcional = false,
  describe,
  error,
  children,
}: {
  n: number;
  titulo: string;
  opcional?: boolean;
  describe?: string;
  /** El id del aviso, cuando lo que falla es el grupo. */
  error?: string;
  children: ReactNode;
}) {
  return (
    <fieldset
      className="paso"
      aria-invalid={error ? true : undefined}
      aria-describedby={
        [describe, error].filter(Boolean).join(" ") || undefined
      }
      tabIndex={-1}
    >
      <legend>
        <span className="n" aria-hidden="true">
          {n}
        </span>
        {titulo} {opcional && <Etiqueta>Opcional</Etiqueta>}
      </legend>
      {children}
    </fieldset>
  );
}

function Falla({ campo, errores }: { campo: Campo; errores: Errores }) {
  return errores[campo] ? (
    <p className="err" id={`err-${campo}`} role="alert">
      {errores[campo]}.
    </p>
  ) : null;
}
