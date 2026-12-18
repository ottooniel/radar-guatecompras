import type { Metadata } from "next";
import Link from "next/link";
import { correoDeContacto } from "@/lib/env";
import { PaginaLegal, RESPONSABLE } from "../PaginaLegal";

export const metadata: Metadata = {
  title: "Términos de uso",
  description:
    "Las reglas para usar Radar Guatecompras: qué es, de dónde salen los datos y qué no garantiza.",
};

export default function PaginaTerminos() {
  const contacto = correoDeContacto();
  return (
    <PaginaLegal titulo="Términos de uso">
      <p>
        Estas son las reglas para usar Radar Guatecompras. Son cortas a
        propósito.
      </p>

      <h2 className="t-sec">Qué es Radar</h2>
      <p>
        Un sitio independiente que ordena los datos abiertos de Guatecompras
        para encontrar compras abiertas y analizar compras pasadas. No es un
        sitio del Estado ni de Guatecompras, y no habla en su nombre. Hoy es
        gratis. Lo hace y responde por él {RESPONSABLE}.
      </p>

      <h2 className="t-sec">Los datos pueden tener errores</h2>
      <ul>
        <li>
          Los datos vienen de los archivos OCDS que publica Guatecompras y se
          cargan una vez al día: pueden llegar tarde, faltar o traer errores de
          origen.
        </li>
        <li>
          El plazo habitual, las compras parecidas y el rubro son estimaciones
          nuestras, no datos oficiales.
        </li>
        <li>
          Antes de ofertar o de decidir algo, revisa la compra en Guatecompras:
          ahí están la fecha límite y las bases oficiales.
        </li>
        <li>
          Los indicadores describen lo que está publicado. No acusan a nadie ni
          prueban que algo esté mal.
        </li>
      </ul>

      <h2 className="t-sec">Usarlo bien</h2>
      <ul>
        <li>
          Crea alertas solo para correos que son tuyos o que te autorizaron.
        </li>
        <li>
          No uses robots para recorrer el sitio ni hagas consultas masivas que
          lo saturen. Respeta el archivo robots.txt.
        </li>
        <li>Podemos limitar o cortar el acceso a quien abuse del servicio.</li>
      </ul>

      <h2 className="t-sec">Sin garantías</h2>
      <p>
        Radar se ofrece tal como está, sin garantía de que esté siempre
        disponible o de que los datos estén completos. Antes de decidir,
        confirma en Guatecompras lo que te importe. Nada de lo que muestra es
        asesoría legal.
      </p>

      <h2 className="t-sec">Licencias</h2>
      <p>
        Los datos de compras son de Guatecompras, con licencia{" "}
        <a href="https://creativecommons.org/licenses/by/4.0/deed.es">
          CC BY 4.0
        </a>
        . El código de Radar es abierto, con licencia MIT.
      </p>

      <h2 className="t-sec">Cambios y contacto</h2>
      <p>
        Si cambiamos estos términos, actualizamos la fecha de arriba. Para
        preguntas, escríbenos a <a href={`mailto:${contacto}`}>{contacto}</a>.
        Lo que hacemos con tus datos está en{" "}
        <Link href="/privacidad">Privacidad</Link>.
      </p>
    </PaginaLegal>
  );
}
