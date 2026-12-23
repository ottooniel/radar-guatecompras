import Link from "next/link";
export function Migas({
  vista,
  actual,
}: {
  vista: "concurso" | "proceso";
  actual: string;
}) {
  const concurso = vista === "concurso";
  return (
    <nav aria-label="Ruta de navegación">
      <ol className="migas">
        <li>
          <Link href="/">Inicio</Link>
        </li>
        <li>
          <Link href={concurso ? "/oportunidades" : "/analisis"}>
            {concurso ? "Oportunidades" : "Análisis"}
          </Link>
        </li>
        <li aria-current="page">{actual}</li>
      </ol>
    </nav>
  );
}
