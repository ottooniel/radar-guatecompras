/** Un día después del último record del fixture, al mediodía en Guatemala. */
export const AHORA = "2026-11-24T12:00:00-06:00";

export const BASE = "radar_e2e";

/** Cadena del Postgres de docker compose; e2e no corre contra otro servidor. */
export function urlServidor(): string {
  const cadena =
    process.env.DATABASE_URL ?? "postgres://radar:radar@localhost:5432/radar";
  if (!["localhost", "127.0.0.1"].includes(new URL(cadena).hostname)) {
    throw new Error(
      "e2e borra y siembra su base: DATABASE_URL debe ser un Postgres local",
    );
  }
  return cadena;
}

export function urlBase(): string {
  const url = new URL(urlServidor());
  url.pathname = `/${BASE}`;
  return url.toString();
}

/** El de e2e: firma los enlaces de correo que las pruebas abren. */
export const SECRETO = "secreto-solo-de-e2e-de-mas-de-32-caracteres";
