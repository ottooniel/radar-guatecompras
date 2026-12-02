/** Íconos de 1.8 px del diseño v4.1 (fuente/build.py). */
const TRAZOS = {
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  external: (
    <path d="M14 5h5v5M19 5l-8 8M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4" />
  ),
  copy: (
    <>
      <rect x="8" y="8" width="11" height="11" rx="2" />
      <path d="M5 15V6a1 1 0 0 1 1-1h9" />
    </>
  ),
  chat: <path d="M4.5 19.5l1.2-3.6A7.5 7.5 0 1 1 8.6 18.6z" />,
};

export function Icono({ nombre }: { nombre: keyof typeof TRAZOS }) {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      {TRAZOS[nombre]}
    </svg>
  );
}
