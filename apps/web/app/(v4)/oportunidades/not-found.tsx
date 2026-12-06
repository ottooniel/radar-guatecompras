import { NoEncontrado } from "@/components/v4/NoEncontrado";
import { leerCifrasInicio } from "@/lib/inicio";

/** Los meses cargados salen de la caché de Inicio (10 minutos). */
export default async function NoEncontradoVista() {
  const cifras = await leerCifrasInicio();
  return <NoEncontrado meses={cifras?.meses.length ?? null} />;
}
