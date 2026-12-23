/** Textos de las páginas que abre el correo; los usan página y acción. */
import type { Vista } from "@/components/v4/alerta/AccionDeCorreo";
import { diaEnGuatemala, formatoDia } from "@radar-guatecompras/core/formato";

export const NO_SIRVE = "Este enlace ya no sirve.";
export const FALLO = "No pudimos guardarlo. Inténtalo de nuevo.";

export const RESPONDIDA: Vista = {
  titulo: "Gracias.",
  cuerpo: "Nos ayuda a mejorar tus avisos. No oculta ninguna compra.",
  enlace: { texto: "Ver concursos abiertos", href: "/oportunidades" },
};

export const DE_BAJA: Vista = {
  estado: { texto: "Desactivada" },
  titulo: "Ya no te escribiremos sobre esta alerta.",
  cuerpo: "No tienes que hacer nada más.",
  enlace: { texto: "Ver concursos abiertos", href: "/oportunidades" },
};

/** «5 de diciembre»: el último día sin correo, contando desde `fin`. */
export const hastaCuando = (fin: Date) =>
  formatoDia(`${diaEnGuatemala(new Date(fin.getTime() - 1))}T12:00:00-06:00`);
