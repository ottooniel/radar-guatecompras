/**
 * Regla v6.2: banda de la mitad (percentiles 25 a 75), la mediana como raya
 * y, en montos, la línea punteada del límite de compra directa. Solo se usa
 * con MINIMO_PARA_MEDIANA o más compras: con menos se dice en palabras.
 */

/** Límite de compra directa (Ley de Contrataciones del Estado, art. 43 b). */
export const LIMITE_COMPRA_DIRECTA = 90_000;

export interface DatosRegla {
  mediana: number;
  p25: number;
  p75: number;
  maximo: number | null;
}

/**
 * Hasta dónde llega la regla. En montos, el límite de compra directa entra si
 * la mitad central no lo deja pegado al cero; en conteos y días, el máximo
 * observado sin pasar del doble del percentil 75 (un caso raro no aplasta la
 * banda).
 */
export function escalaRegla(
  datos: DatosRegla,
  limite: number | null,
): { tope: number; limite: number | null } {
  if (limite !== null) {
    const conLimite = datos.p75 <= limite * 3;
    const base = conLimite ? Math.max(datos.p75, limite) : datos.p75;
    return { tope: redondo(base * 1.05), limite: conLimite ? limite : null };
  }
  const maximo = datos.maximo ?? datos.p75;
  const tope = Math.max(
    Math.min(maximo, datos.p75 * 2),
    datos.p75 * 1.1,
    datos.mediana + 1,
  );
  return { tope: Math.ceil(tope), limite: null };
}

/** 94,500 queda; 1,234,567 → 1,240,000: escala legible, no exacta. */
function redondo(valor: number): number {
  if (valor < 10_000) {
    return Math.ceil(valor);
  }
  const paso = 10 ** (Math.floor(Math.log10(valor)) - 2);
  return Math.ceil(valor / paso) * paso;
}

function porcentaje(valor: number, tope: number): string {
  const p = Math.min(100, Math.max(0, (valor / tope) * 100));
  return `${Math.round(p * 100) / 100}%`;
}

export function Regla({
  etiqueta,
  valor,
  datos,
  limite = null,
  formato,
  lectura,
  descripcion,
  chico = false,
}: {
  etiqueta: string;
  /** La mediana ya escrita: «Q72,000», «1 oferta». */
  valor: string;
  datos: DatosRegla;
  /** Línea punteada (solo montos). */
  limite?: number | null;
  /** Para los extremos de la escala: «Q94,500», «45». */
  formato: (valor: number) => string;
  /** Debajo: «La mitad: Q72,000 a Q86,843.» */
  lectura: string;
  /** Texto del role="img" para lectores de pantalla. */
  descripcion: string;
  chico?: boolean;
}) {
  const escala = escalaRegla(datos, limite);
  const { tope } = escala;
  const desde = Math.min(datos.p25, datos.p75);
  return (
    <div className={chico ? "regla chico" : "regla"}>
      <div className="cab">
        <span className="et">{etiqueta}</span>
        <span className="val num">{valor}</span>
      </div>
      <div className="tr" role="img" aria-label={descripcion}>
        <span className="ln" />
        <span className="tk" style={{ left: "25%" }} />
        <span className="tk" style={{ left: "50%" }} />
        <span className="tk" style={{ left: "75%" }} />
        <span
          className="bd"
          style={{
            left: porcentaje(desde, tope),
            width: porcentaje(Math.abs(datos.p75 - datos.p25), tope),
          }}
        />
        <span
          className="md"
          style={{ left: porcentaje(datos.mediana, tope) }}
        />
        {escala.limite !== null && (
          <span
            className="lim"
            style={{ left: porcentaje(escala.limite, tope) }}
          />
        )}
      </div>
      {!chico && (
        <div className="esc" aria-hidden="true">
          <span>{formato(0)}</span>
          <span>{formato(tope)}</span>
        </div>
      )}
      <p className="lee">{lectura}</p>
    </div>
  );
}
