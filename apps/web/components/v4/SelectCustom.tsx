"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";

/** Lo que se queda con el foco si el clic que cierra la lista cae ahí. */
const ENFOCABLE =
  "a, button, input, select, textarea, summary, label, [tabindex]:not([tabindex='-1'])";

const suscribirNada = () => () => {};

const plano = (texto: string) =>
  texto.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");

/**
 * Salto por letra, como el select nativo: la siguiente opción que empieza
 * con `letras`, sin tildes ni mayúsculas. Una sola letra busca después de
 * `desde` (repetirla recorre las opciones); varias, desde `desde` mismo.
 */
export function opcionPorLetras(
  options: OpcionSelect[],
  letras: string,
  desde: number,
): number {
  const buscado = plano(letras);
  const inicio = buscado.length === 1 ? desde + 1 : desde;
  for (let k = 0; k < options.length; k += 1) {
    const i = (inicio + k) % options.length;
    if (plano(options[i]!.nombre).startsWith(buscado)) {
      return i;
    }
  }
  return -1;
}

export interface OpcionSelect {
  valor: string;
  nombre: string;
}

/**
 * Lista desplegable con los tokens de Radar. El valor viaja en un
 * `<input type="hidden">` para formularios GET. Sin JavaScript queda el
 * `<select>` nativo del `<noscript>`.
 */
export function SelectCustom({
  id,
  name,
  options,
  value,
  defaultValue = "",
  labelledBy,
  describedBy,
  invalid,
  required,
  disabled,
  className,
  onChange,
}: {
  id: string;
  name?: string;
  options: OpcionSelect[];
  value?: string;
  defaultValue?: string;
  labelledBy?: string;
  describedBy?: string;
  invalid?: boolean;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  onChange?: (valor: string) => void;
}) {
  const listaId = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const oculto = useRef<HTMLInputElement>(null);
  const [abierto, setAbierto] = useState(false);
  const [interno, setInterno] = useState(defaultValue);
  /** Sin JS el valor viaja en el `<select>` del noscript; el oculto no se nombra. */
  const conJs = useSyncExternalStore(
    suscribirNada,
    () => true,
    () => false,
  );
  const actual = value ?? interno;
  const indice = Math.max(
    0,
    options.findIndex((o) => o.valor === actual),
  );
  const [activo, setActivo] = useState(indice);
  const tecleo = useRef({ letras: "", hora: 0 });
  const elegida = options.find((o) => o.valor === actual) ?? options[0];

  useEffect(() => {
    if (!abierto) {
      return;
    }
    const cerrar = (evento: MouseEvent) => {
      const destino = evento.target as Element;
      if (raiz.current?.contains(destino)) {
        return;
      }
      setAbierto(false);
      if (destino.closest(ENFOCABLE) === null) {
        // Sin esto el navegador le pasa el foco a la página.
        evento.preventDefault();
        boton.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("mousedown", cerrar);
    return () => document.removeEventListener("mousedown", cerrar);
  }, [abierto]);

  const elegir = (valor: string) => {
    if (oculto.current !== null) {
      oculto.current.value = valor;
    }
    if (value === undefined) {
      setInterno(valor);
    }
    onChange?.(valor);
    setAbierto(false);
    boton.current?.focus();
  };

  const mover = (siguiente: number) => {
    const n = options.length;
    if (n === 0) {
      return;
    }
    setActivo(((siguiente % n) + n) % n);
  };

  const tecla = (evento: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) {
      return;
    }
    switch (evento.key) {
      case "ArrowDown":
        evento.preventDefault();
        if (!abierto) {
          setAbierto(true);
          setActivo(indice);
        } else {
          mover(activo + 1);
        }
        break;
      case "ArrowUp":
        evento.preventDefault();
        if (!abierto) {
          setAbierto(true);
          setActivo(indice);
        } else {
          mover(activo - 1);
        }
        break;
      case "Home":
        if (abierto) {
          evento.preventDefault();
          setActivo(0);
        }
        break;
      case "End":
        if (abierto) {
          evento.preventDefault();
          setActivo(options.length - 1);
        }
        break;
      case "Enter":
      case " ":
        evento.preventDefault();
        if (!abierto) {
          setAbierto(true);
          setActivo(indice);
        } else if (options[activo] !== undefined) {
          elegir(options[activo]!.valor);
        }
        break;
      case "Escape":
        if (abierto) {
          evento.preventDefault();
          setAbierto(false);
        }
        break;
      case "Tab":
        setAbierto(false);
        break;
      default:
        if (
          evento.key.length === 1 &&
          !evento.ctrlKey &&
          !evento.metaKey &&
          !evento.altKey
        ) {
          // Letras a menos de 500 ms se juntan («es» lleva a Escuintla).
          const ahora = evento.timeStamp;
          const t = tecleo.current;
          t.letras = ahora - t.hora < 500 ? t.letras + evento.key : evento.key;
          t.hora = ahora;
          const i = opcionPorLetras(
            options,
            t.letras,
            abierto ? activo : indice,
          );
          if (i !== -1) {
            evento.preventDefault();
            setAbierto(true);
            setActivo(i);
          }
        }
        break;
    }
  };

  return (
    <div
      className={className === undefined ? "sel" : `sel ${className}`}
      ref={raiz}
    >
      {name !== undefined && (
        <input
          ref={oculto}
          className="sel-h"
          type="hidden"
          name={conJs ? name : undefined}
          value={actual}
        />
      )}
      <noscript>
        <style>{`.sel-h,.sel-b,.sel-l{display:none!important}`}</style>
        <select
          className="in"
          id={`${id}-nativo`}
          name={name}
          defaultValue={actual}
          required={required}
          disabled={disabled}
          aria-labelledby={labelledBy}
        >
          {options.map((o) => (
            <option
              key={o.valor === "" ? `${o.nombre}-vacio` : o.valor}
              value={o.valor}
            >
              {o.nombre}
            </option>
          ))}
        </select>
      </noscript>
      <button
        ref={boton}
        type="button"
        className="in sel-b"
        id={id}
        role="combobox"
        aria-expanded={abierto}
        aria-controls={listaId}
        aria-haspopup="listbox"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        aria-invalid={invalid === true ? true : undefined}
        aria-activedescendant={
          abierto && options[activo] !== undefined
            ? `${listaId}-${activo}`
            : undefined
        }
        aria-required={required === true ? true : undefined}
        disabled={disabled}
        onClick={() => {
          setAbierto(!abierto);
          setActivo(indice);
        }}
        onKeyDown={tecla}
      >
        <span className="sel-v">{elegida?.nombre ?? ""}</span>
        <svg
          className={abierto ? "i sel-f abierta" : "i sel-f"}
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {abierto && (
        <ul
          className="sel-l"
          id={listaId}
          role="listbox"
          aria-labelledby={labelledBy}
          aria-label={labelledBy === undefined ? "Opciones" : undefined}
        >
          {options.map((o, i) => (
            <li
              key={o.valor === "" ? `${o.nombre}-vacio` : o.valor}
              id={`${listaId}-${i}`}
              role="option"
              aria-selected={o.valor === actual}
              className={i === activo ? "activa" : undefined}
              onMouseEnter={() => setActivo(i)}
              onMouseDown={(evento) => {
                evento.preventDefault();
                elegir(o.valor);
              }}
            >
              {o.nombre}
              {o.valor === actual && (
                <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 12l5 5L20 7" />
                </svg>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
