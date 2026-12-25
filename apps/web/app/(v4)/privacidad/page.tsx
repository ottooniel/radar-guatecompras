import type { Metadata } from "next";
import Link from "next/link";
import { correoDeContacto } from "@/lib/env";
import { PaginaLegal, RESPONSABLE, type SeccionLegal } from "../PaginaLegal";

export const metadata: Metadata = {
  title: "Privacidad",
  description:
    "Qué datos guarda Radar Guatecompras, para qué los usa y cómo pedir que los borremos.",
  alternates: { canonical: "/privacidad" },
};

const SECCIONES: readonly SeccionLegal[] = [
  { id: "pv-navegas", titulo: "Si solo navegas" },
  { id: "pv-alerta", titulo: "Si creas una alerta" },
  { id: "pv-tiempo", titulo: "Cuánto tiempo los guardamos" },
  { id: "pv-terceros", titulo: "Quién nos ayuda a operar" },
  { id: "pv-baja", titulo: "Dejar de recibir y borrar tus datos" },
  { id: "pv-datos", titulo: "Los datos de las compras" },
  { id: "pv-cambios", titulo: "Cambios" },
];

export default function PaginaPrivacidad() {
  const contacto = correoDeContacto();
  return (
    <PaginaLegal
      titulo="Privacidad"
      documento="privacidad"
      secciones={SECCIONES}
    >
      <p>
        Radar Guatecompras es un sitio independiente y no oficial que ordena los
        datos abiertos de Guatecompras. No necesitas cuenta para usarlo. Aquí
        contamos qué datos guardamos, para qué, por cuánto tiempo y cómo pedir
        que los borremos.
      </p>
      <p>
        Responsable: {RESPONSABLE}. Contacto:{" "}
        <a href={`mailto:${contacto}`}>{contacto}</a>.
      </p>

      <section id="pv-navegas" aria-labelledby="pv-navegas-h">
        <h2 className="t-sec" id="pv-navegas-h">
          Si solo navegas
        </h2>
        <ul>
          <li>
            No usamos cookies de publicidad ni herramientas para medir visitas.
          </li>
          <li>
            Las compras y búsquedas que guardas, y los enlaces de tus alertas,
            se guardan solo en este navegador (almacenamiento local). Radar no
            las guarda y no pasan a otro navegador ni a otro dispositivo. Al
            abrirlas, viajan en la dirección de la página, como cualquier
            enlace. Si borras los datos del sitio en tu navegador, se borran.
          </li>
          <li>
            Como cualquier sitio, el servicio de alojamiento registra datos
            técnicos de cada visita (dirección IP, página pedida, navegador)
            para que el sitio funcione y para frenar abusos.
          </li>
        </ul>
      </section>

      <section id="pv-alerta" aria-labelledby="pv-alerta-h">
        <h2 className="t-sec" id="pv-alerta-h">
          Si creas una alerta
        </h2>
        <p>Guardamos:</p>
        <ul>
          <li>Los correos que pones para recibirla y si ya los confirmaste.</li>
          <li>
            El nombre de la alerta y lo que busca: palabras, palabras para
            excluir, departamentos, rubros, unidades, modalidades y frecuencia.
          </li>
          <li>
            Tus respuestas a «¿Te sirve?» de cada compra y la fecha en que
            respondiste.
          </li>
          <li>
            Un registro de los correos que mandamos: cuándo y si el servicio de
            correo los aceptó. No sabemos si llegaron a tu bandeja.
          </li>
          <li>
            Una huella irreversible de la dirección IP desde la que se creó la
            alerta, no la dirección en sí. Solo sirve para limitar cuántas
            alertas se crean desde un mismo lugar.
          </li>
        </ul>
        <p>
          Los usamos para mandarte la alerta, confirmar que el correo es tuyo,
          evitar abusos y mejorar los avisos. No vendemos tus datos ni los
          usamos para publicidad. Al crear la alerta te mandamos un correo para
          confirmar; si no confirmas, no te escribimos más.
        </p>
      </section>

      <section id="pv-tiempo" aria-labelledby="pv-tiempo-h">
        <h2 className="t-sec" id="pv-tiempo-h">
          Cuánto tiempo los guardamos
        </h2>
        {/* Plazos de packages/etl/src/poda.ts y packages/core/src/tokens.ts. */}
        <ul>
          <li>
            Las alertas que nadie confirma se borran a los 7 días, con sus
            correos.
          </li>
          <li>El registro de correos mandados se borra a los 90 días.</li>
          <li>
            Lo demás de una alerta confirmada se guarda mientras exista, también
            después de dejar de recibirla, hasta que pidas borrarlo.
          </li>
          <li>
            Los enlaces de los correos son personales: no los compartas. El de
            confirmar vence a las 48 horas y los de editar y pausar, a los 30
            días. Los de «ver la bandeja» y «¿Te sirve?» tampoco vencen, igual
            que el de dejar de recibir.
          </li>
          <li>
            Si usas «Cambiar mis enlaces», los de ver la bandeja, editar y
            pausar que ya te mandamos dejan de servir. Los de «¿Te sirve?» y
            dejar de recibir siguen sirviendo.
          </li>
        </ul>
      </section>

      <section id="pv-terceros" aria-labelledby="pv-terceros-h">
        <h2 className="t-sec" id="pv-terceros-h">
          Quién nos ayuda a operar
        </h2>
        <p>
          Usamos estos servicios, que procesan los datos solo para que Radar
          funcione. Pueden guardarlos fuera de Guatemala, por ejemplo en Estados
          Unidos.
        </p>
        <ul>
          <li>Vercel: aloja el sitio.</li>
          <li>Supabase: guarda la base de datos.</li>
          <li>Resend: manda los correos.</li>
        </ul>
      </section>

      <section id="pv-baja" aria-labelledby="pv-baja-h">
        <h2 className="t-sec" id="pv-baja-h">
          Dejar de recibir y borrar tus datos
        </h2>
        <ul>
          <li>
            Cada correo de la alerta trae «Dejar de recibir»: deja de llegar en
            ese momento. La alerta queda marcada como dada de baja; no la
            borramos sola. El correo para confirmar no lo trae: si no confirmas,
            no te llega nada más.
          </li>
          <li>
            Para que borremos tu correo y todo lo de tus alertas, escríbenos
            desde ese correo a <a href={`mailto:${contacto}`}>{contacto}</a>.
          </li>
        </ul>
      </section>

      <section id="pv-datos" aria-labelledby="pv-datos-h">
        <h2 className="t-sec" id="pv-datos-h">
          Los datos de las compras
        </h2>
        <p>
          Las compras vienen de los datos abiertos OCDS de Guatecompras, que son
          públicos. Mostramos nombres de proveedores, pero no de funcionarios.
          Cuando un título trae el nombre de un paciente o beneficiario,
          intentamos ocultarlo; solo detectamos algunos casos, así que no es una
          protección total.
        </p>
      </section>

      <section id="pv-cambios" aria-labelledby="pv-cambios-h">
        <h2 className="t-sec" id="pv-cambios-h">
          Cambios
        </h2>
        <p>
          Si cambiamos esta página, actualizamos la fecha de arriba. Lee también
          los <Link href="/terminos">Términos de uso</Link>.
        </p>
      </section>
    </PaginaLegal>
  );
}
