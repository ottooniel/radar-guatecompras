import { CA_SUPABASE_2021 } from "@radar-guatecompras/core/ca-supabase";
import net from "node:net";
import tls from "node:tls";

/** Código de SSLRequest del protocolo de Postgres. */
const SSL_REQUEST = 80877103;

export interface ResultadoTls {
  autorizado: boolean;
  error?: string;
  sujeto?: string;
  emisor?: string;
  vence?: string;
  /** CN de cada certificado, del servidor a la raíz. */
  cadena?: string[];
}

/**
 * Pide TLS a un Postgres (SSLRequest) y verifica el certificado contra `ca`
 * y el nombre del host. No manda usuario ni contraseña: cierra apenas termina
 * el handshake, así que no cuenta como intento de login en el pooler.
 * Con `ca` null, usa las CA del sistema (lo que hace `pg` por defecto).
 */
export function probarTls(
  host: string,
  puerto: number,
  ca: string | null = CA_SUPABASE_2021,
  esperaMs = 10_000,
): Promise<ResultadoTls> {
  return new Promise((resolver) => {
    const socket = net.connect({ host, port: puerto });
    let terminado = false;
    const terminar = (resultado: ResultadoTls) => {
      if (terminado) return;
      terminado = true;
      clearTimeout(reloj);
      socket.destroy();
      resolver(resultado);
    };
    const reloj = setTimeout(
      () => terminar({ autorizado: false, error: "Tiempo de espera agotado" }),
      esperaMs,
    );
    socket.once("error", (error) =>
      terminar({ autorizado: false, error: error.message }),
    );
    socket.once("connect", () => {
      const pedido = Buffer.alloc(8);
      pedido.writeInt32BE(8, 0);
      pedido.writeInt32BE(SSL_REQUEST, 4);
      socket.write(pedido);
    });
    socket.once("data", (respuesta) => {
      if (respuesta[0] !== 0x53) {
        terminar({ autorizado: false, error: "El servidor no ofrece TLS" });
        return;
      }
      const seguro = tls.connect({
        socket,
        servername: host,
        ...(ca === null ? {} : { ca }),
        rejectUnauthorized: true,
      });
      seguro.once("error", (error) =>
        terminar({ autorizado: false, error: error.message }),
      );
      seguro.once("secureConnect", () => {
        const cert = seguro.getPeerCertificate(true);
        const cadena: string[] = [];
        let actual: tls.DetailedPeerCertificate | undefined = cert;
        while (actual?.subject !== undefined && cadena.length < 6) {
          cadena.push(String(actual.subject.CN ?? ""));
          if (actual.issuerCertificate === actual) break;
          actual = actual.issuerCertificate;
        }
        const resultado: ResultadoTls = {
          autorizado: seguro.authorized,
          sujeto: String(cert.subject?.CN ?? ""),
          emisor: String(cert.issuer?.CN ?? ""),
          vence: cert.valid_to,
          cadena,
        };
        seguro.destroy();
        terminar(resultado);
      });
    });
  });
}
