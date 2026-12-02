"use client";

import { useRouter } from "next/navigation";
import { startTransition } from "react";

export default function ErrorConsulta({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();
  void error.digest;
  return (
    <main className="pagina contenedor error-pagina" role="alert">
      <h1>No se pudo conectar</h1>
      <p>
        No pudimos consultar los datos. Revisa la conexión e inténtalo de nuevo.
      </p>
      <button
        type="button"
        onClick={() =>
          // reset() solo vuelve a pintar; refresh() repite la consulta.
          startTransition(() => {
            router.refresh();
            reset();
          })
        }
      >
        Reintentar
      </button>
    </main>
  );
}
