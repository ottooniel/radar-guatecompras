import type { Metadata } from "next";
import Link from "next/link";
import { CONTACTO, PaginaLegal } from "../PaginaLegal";

export const metadata: Metadata = {
  title: "Privacidad",
  description:
    "Qué datos guarda Radar Guatecompras, para qué los usa y cómo pedir que los borremos.",
};

export default function PaginaPrivacidad() {
  return (
    <PaginaLegal titulo="Privacidad">
      <p>
        Radar Guatecompras es un sitio independiente y no oficial que ordena los
        datos abiertos de Guatecompras. No necesitas cuenta para usarlo. Aquí
        contamos qué datos guardamos, para qué y cómo pedir que los borremos.
      </p>

      <h2 className="t-sec">Si solo navegas</h2>
      <ul>
        <li>
          No usamos cookies de publicidad ni herramientas para medir visitas.
        </li>
        <li>
          Las compras y búsquedas que guardas, y los enlaces de tus alertas, se
          guardan solo en este navegador (almacenamiento local). No llegan a
          Radar y no pasan a otro navegador ni a otro dispositivo. Si borras los
          datos del sitio en tu navegador, se borran.
        </li>
        <li>
          Como cualquier sitio, el servicio de alojamiento registra datos
          técnicos de cada visita (dirección IP, página pedida, navegador) para
          que el sitio funcione y para frenar abusos.
        </li>
      </ul>

      <h2 className="t-sec">Si creas una alerta</h2>
      <p>Guardamos:</p>
      <ul>
        <li>Los correos que pones para recibirla y si ya los confirmaste.</li>
        <li>
          El nombre de la alerta y lo que busca: palabras, departamentos,
          rubros, unidades, modalidades y frecuencia.
        </li>
        <li>
          Tus respuestas a «¿Te sirve?» de cada compra y la fecha en que
          respondiste.
        </li>
        <li>
          Un registro de los correos que mandamos (cuándo y si se entregaron).
        </li>
        <li>
          Una huella cifrada de la dirección IP desde la que se creó la alerta,
          no la dirección en sí. Solo sirve para limitar cuántas alertas se
          crean desde un mismo lugar.
        </li>
      </ul>
      <p>
        Los usamos para mandarte la alerta, confirmar que el correo es tuyo,
        evitar abusos y mejorar los avisos. No vendemos tus datos ni los usamos
        para publicidad. Sin confirmar el correo no te escribimos.
      </p>

      <h2 className="t-sec">Quién nos ayuda a operar</h2>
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

      <h2 className="t-sec">Dejar de recibir y borrar tus datos</h2>
      <ul>
        <li>
          Cada correo trae «Dejar de recibir»: deja de llegar en ese momento. La
          alerta queda marcada como dada de baja; no la borramos sola.
        </li>
        <li>
          Para que borremos tu correo y todo lo de tus alertas, escríbenos desde
          ese correo a <a href={`mailto:${CONTACTO}`}>{CONTACTO}</a>.
        </li>
      </ul>

      <h2 className="t-sec">Los datos de las compras</h2>
      <p>
        Las compras vienen de los datos abiertos OCDS de Guatecompras, que son
        públicos. Mostramos nombres de proveedores, pero no de funcionarios.
        Cuando un título trae el nombre de un paciente o beneficiario,
        intentamos ocultarlo; solo detectamos algunos casos, así que no es una
        protección total.
      </p>

      <h2 className="t-sec">Cambios</h2>
      <p>
        Si cambiamos esta página, actualizamos la fecha de arriba. Lee también
        los <Link href="/terminos">Términos de uso</Link>.
      </p>
    </PaginaLegal>
  );
}
