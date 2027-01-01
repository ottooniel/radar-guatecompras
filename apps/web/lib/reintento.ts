/** Cuánto vale la marca del reintento automático de una URL. */
export const VIGENCIA_MARCA_MS = 30_000;

type Almacen = Pick<Storage, "getItem" | "setItem">;

const clave = (url: string) => `radar:reintento:${url}`;

/**
 * Tras una falla: «auto» si esta URL no se reintentó sola hace poco, si no
 * «boton». Sin almacenamiento, «boton»: nunca un bucle.
 */
export function planReintento(
  almacen: Almacen | null,
  url: string,
  ahora: number,
): "auto" | "boton" {
  try {
    if (almacen === null) {
      return "boton";
    }
    const marca = almacen.getItem(clave(url));
    return marca !== null && ahora - Number(marca) < VIGENCIA_MARCA_MS
      ? "boton"
      : "auto";
  } catch {
    return "boton";
  }
}

/** Se marca al reintentar, no al decidir: el doble efecto de desarrollo no lo gasta. */
export function marcarReintento(
  almacen: Almacen | null,
  url: string,
  ahora: number,
): void {
  try {
    almacen?.setItem(clave(url), String(ahora));
  } catch {
    // Sin almacenamiento, planReintento ya dice «boton».
  }
}

/** sessionStorage, o null si el navegador lo bloquea. */
export function almacenSesion(): Almacen | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** La URL donde se pulsó «Reintentar» y nada más ha tenido el foco desde ahí. */
let pulsado: string | null = null;
const olvidar = () => {
  pulsado = null;
};

/** El botón se va al pulsarlo y el foco cae en <body>. */
export function anotarPulsado(url: string): void {
  pulsado = url;
  document.addEventListener("focusin", olvidar, { once: true });
  // Salir con Atrás no mueve el foco.
  window.addEventListener("popstate", olvidar, { once: true });
}

/** Falla de nuevo la misma página y la persona no pasó a otro control. */
export function sigueEnElBoton(url: string): boolean {
  return pulsado === url && document.activeElement === document.body;
}
