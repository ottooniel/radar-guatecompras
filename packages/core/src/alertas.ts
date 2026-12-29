/**
 * Una alerta es una búsqueda guardada sobre compras abiertas: filtra con el
 * mismo motor que la bandeja (oportunidades.ts).
 */
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import {
  enmascarar,
  MAX_DESTINATARIOS,
  type BorradorValido,
  type CambiosValidos,
  type Filtros,
  type Frecuencia,
} from "./alerta-borrador";
import {
  correoDeConfirmacion,
  type Enviado,
  type EnviarCorreos,
} from "./correo";
import { ocultarEnTitulo } from "./datos-personales";
import { diaEnGuatemala, recortar as abreviar } from "./formato";
import { MODALIDADES_ABIERTAS } from "./modalidades";
import {
  baseDeCompras,
  EN_TITULO,
  parametrosDeBase,
  type OpcionesAbiertas,
} from "./oportunidades";
import { firmar, verificar } from "./tokens";

export const MAX_PENDIENTES_POR_CORREO = 3;
export const MAX_CREACIONES_POR_HORA = 5;
export const MAX_POR_IP_POR_HORA = 3;
export const MAX_POR_IP_AL_DIA = 10;
/** Correos de confirmación: que una IP no agote el cupo diario de todos. */
export const MAX_CONFIRMACIONES_POR_IP_AL_DIA = 10;
/** Lo que se quedó pendiente más de esto ya no cuenta ni recibe reenvíos. */
export const HORAS_PENDIENTE = 48;
export const MAX_CONFIRMACIONES_AL_DIA = 5;
export const ESPERA_REENVIO_S = 60;
export const DIAS_PRUEBA = 14;
export const DIAS_VISTA_PREVIA = 30;

export interface Destinatario {
  id: string;
  email: string;
  estado: "pendiente" | "confirmado" | "baja";
}

export interface Alerta {
  id: string;
  nombre: string;
  palabras: string[];
  excluir: string[];
  departamentos: string[];
  rubros: string[];
  unidades: string[];
  modalidades: string[];
  frecuencia: Frecuencia;
  estado: "pendiente" | "activa" | "pausada" | "baja";
  plan: "prueba" | "gratis" | "pago";
  pruebaHasta: Date | null;
  enlacesVersion: number;
  /** Sin los dados de baja. */
  destinatarios: Destinatario[];
}

type FiltrosGuardados = Pick<
  Alerta,
  | "palabras"
  | "excluir"
  | "departamentos"
  | "rubros"
  | "unidades"
  | "modalidades"
>;

/** Las palabras van con OR; cada una puede ser una frase. */
export function consultaDeAlerta(
  alerta: FiltrosGuardados,
): Omit<OpcionesAbiertas, "pagina" | "limit" | "ahora"> {
  return {
    palabras: alerta.palabras,
    excluidas: alerta.excluir,
    departamentos: alerta.departamentos,
    rubros: alerta.rubros,
    unidades: alerta.unidades,
    modalidades: alerta.modalidades.filter((m) =>
      (MODALIDADES_ABIERTAS as readonly string[]).includes(m),
    ),
  };
}

/** Del formulario a columnas: «todo el país» y «todas» se guardan vacíos. */
export function filtrosGuardados(filtros: Filtros): FiltrosGuardados {
  return {
    palabras: filtros.palabras,
    excluir: filtros.excluir,
    departamentos: filtros.todoElPais ? [] : filtros.departamentos,
    rubros: filtros.rubros,
    unidades: filtros.unidades,
    modalidades:
      new Set(filtros.modalidades).size === MODALIDADES_ABIERTAS.length
        ? []
        : filtros.modalidades,
  };
}

export interface EjemploDeAlerta {
  nog: string;
  titulo: string | null;
  entidad: string | null;
  departamento: string | null;
  modalidad: string | null;
}

export interface VistaPrevia {
  total: number;
  porSemana: number;
  /** Tres: primero las que traen la palabra en el título; luego, por fecha. */
  ejemplos: EjemploDeAlerta[];
  /** El rubro aproximado más frecuente entre ellas. */
  rubro: string | null;
}

/** Compras de los últimos 30 días que cumplen la alerta, cerradas o no. */
export const SQL_VISTA_PREVIA = `
${baseDeCompras(`t.date_published >= $6::timestamptz - interval '${DIAS_VISTA_PREVIA} days'
    AND t.date_published <= $6::timestamptz`)}
SELECT
  (SELECT count(*)::int FROM abiertas) AS total,
  (
    SELECT categoria_aprox FROM abiertas
    WHERE categoria_aprox IS NOT NULL
    GROUP BY 1 ORDER BY count(*) DESC, 1 LIMIT 1
  ) AS rubro,
  coalesce((
    SELECT json_agg(e)
    FROM (
      SELECT nog::text AS nog, title AS titulo, buyer_name AS entidad,
        department AS departamento, method_detail AS modalidad
      FROM abiertas AS a
      ORDER BY ${EN_TITULO} DESC, a.date_published DESC, a.nog DESC
      LIMIT 3
    ) AS e
  ), '[]'::json) AS ejemplos
`;

export async function vistaPrevia(
  db: Pool,
  filtros: Filtros,
  ahora: Date,
): Promise<VistaPrevia> {
  const { rows } = await db.query<Omit<VistaPrevia, "porSemana">>(
    SQL_VISTA_PREVIA,
    parametrosDeBase({
      ...consultaDeAlerta(filtrosGuardados(filtros)),
      ahora,
    }),
  );
  const fila = rows[0]!;
  return {
    ...fila,
    ejemplos: fila.ejemplos.map((e) => ({
      ...e,
      titulo: ocultarEnTitulo(e.titulo),
    })),
    porSemana: (fila.total * 7) / DIAS_VISTA_PREVIA,
  };
}

export function enPrueba(
  alerta: Pick<Alerta, "plan" | "pruebaHasta">,
  ahora: Date,
): boolean {
  return (
    alerta.plan === "prueba" &&
    alerta.pruebaHasta !== null &&
    ahora < alerta.pruebaHasta
  );
}

/** Un id que no es UUID no llega a la consulta. */
const esUuid = (id: string) => z.uuid().safeParse(id).success;

export async function leerAlerta(db: Pool, id: string): Promise<Alerta | null> {
  if (!esUuid(id)) {
    return null;
  }
  const { rows } = await db.query<Alerta>(
    `SELECT a.id, a.nombre, a.palabras, a.excluir, a.departamentos, a.rubros,
       a.unidades, a.modalidades, a.frecuencia, a.estado, a.plan,
       a.prueba_hasta AS "pruebaHasta",
       a.enlaces_version AS "enlacesVersion",
       coalesce((
         SELECT json_agg(
           json_build_object('id', d.id, 'email', d.email, 'estado', d.estado)
           ORDER BY d.creado_en, d.email)
         FROM alerta_destinatarios d
         WHERE d.alerta_id = a.id AND d.estado <> 'baja'
       ), '[]'::json) AS destinatarios
     FROM alertas a
     WHERE a.id = $1::uuid AND a.estado <> 'baja'`,
    [id],
  );
  return rows[0] ?? null;
}

/** El enlace de ver, editar o pausar una alerta, con su versión de hoy. */
export function enlaceDeAlerta(
  secreto: string,
  proposito: "ver" | "editar" | "pausar",
  alerta: Pick<Alerta, "id" | "enlacesVersion">,
  ahora: Date,
): string {
  return firmar(secreto, proposito, alerta.id, ahora, alerta.enlacesVersion);
}

/** La alerta del enlace, o `null` si venció, cambió de versión o ya no está. */
export async function alertaDeEnlace(
  db: Pool,
  secreto: string,
  token: string,
  proposito: "ver" | "editar" | "pausar",
  ahora: Date,
): Promise<Alerta | null> {
  const leido = verificar(secreto, token, proposito, ahora);
  if (leido === null) {
    return null;
  }
  const alerta = await leerAlerta(db, leido.id);
  return alerta?.enlacesVersion === leido.version ? alerta : null;
}

/** «Cambiar mis enlaces»: los de ver, editar y pausar ya enviados mueren. */
export async function cambiarEnlaces(db: Pool, id: string): Promise<void> {
  await db.query(
    "UPDATE alertas SET enlaces_version = enlaces_version + 1 WHERE id = $1",
    [id],
  );
}

/**
 * Una transacción con candado: dos solicitudes a la vez no se saltan los
 * límites.
 */
export async function transaccion<T>(
  db: Pool,
  candados: readonly string[],
  accion: (client: PoolClient) => Promise<T>,
): Promise<T> {
  // La web comprueba su rol de Postgres en `query`, no en `connect`.
  await db.query("SELECT 1");
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    for (const candado of [...candados].sort()) {
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtextextended($1, 14))",
        [candado],
      );
    }
    const resultado = await accion(client);
    await client.query("COMMIT");
    return resultado;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

const AVISO_POR_CORREOS =
  "No podemos crear más alertas con esos correos por ahora. Inténtalo más tarde.";
const AVISO_POR_IP =
  "Hay demasiadas solicitudes desde tu conexión. Inténtalo más tarde.";

/** Demasiadas solicitudes: el mensaje no dice qué correo ni por qué. */
export class LimiteDeAbuso extends Error {
  constructor(mensaje = AVISO_POR_CORREOS) {
    super(mensaje);
    this.name = "LimiteDeAbuso";
  }
}

export class ErrorDeCorreos extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = "ErrorDeCorreos";
  }
}

async function exigirCupo(
  client: PoolClient,
  correos: readonly string[],
  ahora: Date,
): Promise<void> {
  const { rows } = await client.query(
    `SELECT d.email
     FROM alerta_destinatarios d
     JOIN alertas a ON a.id = d.alerta_id
     WHERE d.email = ANY ($1::text[])
     GROUP BY d.email
     HAVING count(*) FILTER (
         WHERE a.estado = 'pendiente' AND d.estado = 'pendiente'
           AND d.creado_en > $4::timestamptz - make_interval(hours => $5)
       ) >= $2
       OR count(*) FILTER (WHERE d.creado_en > $4::timestamptz - interval '1 hour') >= $3`,
    [
      correos,
      MAX_PENDIENTES_POR_CORREO,
      MAX_CREACIONES_POR_HORA,
      ahora,
      HORAS_PENDIENTE,
    ],
  );
  if (rows.length > 0) {
    throw new LimiteDeAbuso();
  }
}

async function exigirCupoDeIp(
  client: PoolClient,
  ipHash: string,
  nuevos: number,
  ahora: Date,
): Promise<void> {
  const { rows } = await client.query<{ hora: number; dia: number }>(
    `SELECT
       count(*) FILTER (WHERE creada_en > $2::timestamptz - interval '1 hour')::int AS hora,
       count(*)::int AS dia
     FROM alertas
     WHERE ip_hash = $1 AND creada_en > $2::timestamptz - interval '1 day'`,
    [ipHash, ahora],
  );
  const { hora, dia } = rows[0]!;
  if (
    hora >= MAX_POR_IP_POR_HORA ||
    dia >= MAX_POR_IP_AL_DIA ||
    (await confirmacionesDeIp(client, ipHash, ahora)) + nuevos >
      MAX_CONFIRMACIONES_POR_IP_AL_DIA
  ) {
    throw new LimiteDeAbuso(AVISO_POR_IP);
  }
}

/** Confirmaciones del último día de las alertas creadas desde esa IP. */
async function confirmacionesDeIp(
  client: PoolClient,
  ipHash: string,
  ahora: Date,
): Promise<number> {
  const { rows } = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n
     FROM correo_registro r
     JOIN alerta_destinatarios d ON d.id = r.destinatario_id
     JOIN alertas a ON a.id = d.alerta_id
     WHERE a.ip_hash = $1 AND r.tipo = 'confirmar'
       AND r.en > $2::timestamptz - interval '1 day'
       AND ${CUENTA.replace("$3", "$2")}`,
    [ipHash, ahora],
  );
  return rows[0]!.n;
}

function nombreDe(palabras: readonly string[]): string {
  // Va en el asunto del correo: una frase puede tener 200 caracteres.
  const nombre = palabras
    .slice(0, 3)
    .map((palabra) => abreviar(palabra))
    .join(", ");
  return palabras.length > 3 ? `${nombre} y más` : nombre;
}

function columnas(filtros: Filtros): unknown[] {
  const f = filtrosGuardados(filtros);
  return [
    nombreDe(f.palabras),
    f.palabras,
    f.excluir,
    f.departamentos,
    f.rubros,
    f.unidades,
    f.modalidades,
  ];
}

/** Guarda la alerta y sus destinatarios, todos pendientes. No manda nada. */
export async function crearAlerta(
  db: Pool,
  borrador: BorradorValido,
  ahora: Date,
  /** `null` si no se conoce la IP (en local). */
  ipHash: string | null = null,
): Promise<{ id: string; destinatarios: Destinatario[] }> {
  const candados = ipHash === null ? [] : [`ip:${ipHash}`];
  return transaccion(db, [...borrador.correos, ...candados], async (client) => {
    await exigirCupo(client, borrador.correos, ahora);
    if (ipHash !== null) {
      await exigirCupoDeIp(client, ipHash, borrador.correos.length, ahora);
    }
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO alertas (nombre, palabras, excluir, departamentos, rubros,
         unidades, modalidades, frecuencia, creada_en, actualizada_en, ip_hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9, $10)
       RETURNING id`,
      [...columnas(borrador), borrador.frecuencia, ahora, ipHash],
    );
    const id = rows[0]!.id;
    const destinatarios = await client.query<Destinatario>(
      `INSERT INTO alerta_destinatarios (alerta_id, email, creado_en)
       SELECT $1, e, $3 FROM unnest($2::text[]) AS e
       RETURNING id, email, estado`,
      [id, borrador.correos, ahora],
    );
    await client.query("UPDATE alertas SET creador_id = $2 WHERE id = $1", [
      id,
      destinatarios.rows.find((d) => d.email === borrador.correos[0])!.id,
    ]);
    return { id, destinatarios: destinatarios.rows };
  });
}

/** Devuelve los destinatarios nuevos: les toca su correo de confirmación. */
export async function editarAlerta(
  db: Pool,
  id: string,
  cambios: CambiosValidos,
  ahora: Date,
): Promise<Destinatario[]> {
  return transaccion(db, [id, ...cambios.correos], async (client) => {
    const actuales = await client.query<Destinatario>(
      `SELECT id, email, estado FROM alerta_destinatarios
       WHERE alerta_id = $1 AND estado <> 'baja'`,
      [id],
    );
    const quedan = actuales.rows.filter((d) => !cambios.quitar.includes(d.id));
    const nuevos = cambios.correos.filter(
      (email) => !quedan.some((d) => d.email === email),
    );
    const total = quedan.length + nuevos.length;
    if (total === 0 || total > MAX_DESTINATARIOS) {
      throw new ErrorDeCorreos(
        total === 0
          ? "La alerta necesita al menos un correo"
          : `Se admiten hasta ${MAX_DESTINATARIOS} correos`,
      );
    }
    await exigirCupo(client, nuevos, ahora);
    // Quien se dio de baja (o fue quitado) no vuelve; no se dice por qué.
    const vetados = await client.query(
      `SELECT 1 FROM alerta_destinatarios
       WHERE alerta_id = $1 AND email = ANY ($2::text[])`,
      [id, nuevos],
    );
    if (vetados.rows.length > 0) {
      throw new ErrorDeCorreos("Uno de los correos no se puede agregar");
    }
    await client.query(
      `UPDATE alerta_destinatarios SET estado = 'baja'
       WHERE alerta_id = $1 AND id = ANY ($2::uuid[])`,
      [id, cambios.quitar],
    );
    const agregados = await client.query<Destinatario>(
      `INSERT INTO alerta_destinatarios (alerta_id, email, creado_en)
       SELECT $1, e, $3 FROM unnest($2::text[]) AS e
       RETURNING id, email, estado`,
      [id, nuevos, ahora],
    );
    // Sin nadie confirmado, la alerta vuelve a pendiente.
    await client.query(
      `UPDATE alertas SET nombre = $2, palabras = $3, excluir = $4,
         departamentos = $5, rubros = $6, unidades = $7, modalidades = $8,
         frecuencia = $9, actualizada_en = $10,
         -- Quitar a alguien mata los enlaces que ya tenía.
         enlaces_version = enlaces_version + $11,
         estado = CASE
           WHEN estado <> 'activa' OR EXISTS (
             SELECT 1 FROM alerta_destinatarios
             WHERE alerta_id = $1 AND estado = 'confirmado'
           ) THEN estado
           ELSE 'pendiente'
         END
       WHERE id = $1`,
      [
        id,
        ...columnas(cambios),
        cambios.frecuencia,
        ahora,
        quedan.length < actuales.rows.length ? 1 : 0,
      ],
    );
    return agregados.rows;
  });
}

/** `espera`: hace menos de 60 s. `tope`: no hay cupo en las últimas 24 h. */
export type ResultadoEnvio = "enviado" | "fallido" | "tope" | "espera";

export interface ContextoDeEnvio {
  enviar: EnviarCorreos;
  /** Enlace absoluto de confirmación del destinatario. */
  enlace: (destinatarioId: string) => string;
  topeDiario: number;
  /** De ese tope, cuánto pueden usar las confirmaciones. */
  topeConfirmaciones: number;
  ahora: Date;
}

type AlertaPorCorreo = Pick<
  Alerta,
  "palabras" | "departamentos" | "frecuencia"
>;

/** Lo que va en el correo de lo que escribió otra persona: poco. */
function recortar(resumen: string): string {
  return resumen.length > 120 ? `${resumen.slice(0, 119)}…` : resumen;
}

/**
 * Cuentan los que salieron y los que van saliendo; los fallidos no gastan
 * cupo, ni una reserva que lleva más de 5 minutos colgada. $3 es «ahora».
 */
export const CUENTA = `(r.estado IN ('enviado', 'archivo') OR
  (r.detalle = 'enviando' AND r.en > $3::timestamptz - interval '5 minutes'))`;

/** Aparta cupo para un correo; dentro de la transacción con candado. */
async function reservar(
  client: PoolClient,
  destinatario: Pick<Destinatario, "id" | "email">,
  { topeDiario, topeConfirmaciones, ahora }: ContextoDeEnvio,
): Promise<"espera" | "tope" | { fila: string; n: number }> {
  const { rows } = await client.query<{
    hoy: number;
    confirmaciones: number;
    suyos: number;
    reciente: boolean;
    n: number;
    ip_hash: string | null;
  }>(
    `SELECT
       (SELECT count(*)::int FROM correo_registro r
        WHERE r.en > $3::timestamptz - interval '1 day' AND ${CUENTA}) AS hoy,
       (SELECT count(*)::int FROM correo_registro r
        WHERE r.tipo = 'confirmar'
          AND r.en > $3::timestamptz - interval '1 day' AND ${CUENTA}) AS confirmaciones,
       (SELECT count(*)::int FROM correo_registro r
        JOIN alerta_destinatarios d ON d.id = r.destinatario_id
        WHERE d.email = $2 AND r.tipo = 'confirmar'
          AND r.en > $3::timestamptz - interval '1 day' AND ${CUENTA}) AS suyos,
       EXISTS (SELECT 1 FROM correo_registro
        WHERE destinatario_id = $1 AND tipo = 'confirmar' AND estado <> 'tope'
          AND en > $3::timestamptz - make_interval(secs => $4)) AS reciente,
       (SELECT count(*)::int FROM correo_registro
        WHERE destinatario_id = $1 AND tipo = 'confirmar') AS n,
       (SELECT a.ip_hash FROM alerta_destinatarios d
        JOIN alertas a ON a.id = d.alerta_id WHERE d.id = $1) AS ip_hash`,
    [destinatario.id, destinatario.email, ahora, ESPERA_REENVIO_S],
  );
  const { hoy, confirmaciones, suyos, reciente, n, ip_hash } = rows[0]!;
  if (reciente) {
    return "espera";
  }
  const tope =
    hoy >= topeDiario ||
    confirmaciones >= topeConfirmaciones ||
    suyos >= MAX_CONFIRMACIONES_AL_DIA ||
    // Cubre también editar y reenviar, no solo crear.
    (ip_hash !== null &&
      (await confirmacionesDeIp(client, ip_hash, ahora)) >=
        MAX_CONFIRMACIONES_POR_IP_AL_DIA);
  const nueva = await client.query<{ id: string }>(
    `INSERT INTO correo_registro (tipo, destinatario_id, estado, detalle, en)
     VALUES ('confirmar', $1, $2, $3, $4) RETURNING id`,
    [
      destinatario.id,
      tope ? "tope" : "fallido",
      tope ? null : "enviando",
      ahora,
    ],
  );
  return tope ? "tope" : { fila: nueva.rows[0]!.id, n: n + 1 };
}

export interface Envio {
  /** Correo enmascarado. */
  correo: string;
  resultado: ResultadoEnvio;
}

/** Todos en un solo lote a Resend. */
export async function enviarConfirmaciones(
  db: Pool,
  alerta: AlertaPorCorreo,
  destinatarios: readonly Destinatario[],
  contexto: ContextoDeEnvio,
): Promise<Envio[]> {
  // Se aparta el cupo antes de enviar: dos a la vez no pasan del tope.
  const reservas = await transaccion(db, ["correo"], async (client) => {
    const salida = [];
    for (const destinatario of destinatarios) {
      salida.push({
        destinatario,
        reserva: await reservar(client, destinatario, contexto),
      });
    }
    return salida;
  });
  const lugar =
    alerta.departamentos.length === 0
      ? "Todo el país"
      : alerta.departamentos.join(", ");
  const resumen = recortar(
    `${alerta.palabras.slice(0, 3).join(", ")} · ${lugar}`,
  );
  const porEnviar = reservas.flatMap(({ destinatario, reserva }) =>
    typeof reserva === "string" ? [] : [{ destinatario, ...reserva }],
  );
  const enviados: Enviado[] =
    porEnviar.length === 0
      ? []
      : await contexto
          .enviar(
            porEnviar.map(({ destinatario, n }) => ({
              ...correoDeConfirmacion({
                enlace: contexto.enlace(destinatario.id),
                resumen,
                frecuencia: alerta.frecuencia,
              }),
              para: destinatario.email,
              referencia: `confirmar-${destinatario.id}-${n}`,
            })),
          )
          .catch(() =>
            porEnviar.map(() => ({
              estado: "fallido" as const,
              detalle: "No se pudo enviar",
            })),
          );
  const resultados = new Map<string, ResultadoEnvio>();
  for (const [i, { destinatario, fila }] of porEnviar.entries()) {
    const enviado = enviados[i]!;
    await db.query(
      "UPDATE correo_registro SET estado = $2, proveedor_id = $3, detalle = $4 WHERE id = $1",
      enviado.estado === "fallido"
        ? [fila, "fallido", null, enviado.detalle]
        : [fila, enviado.estado, enviado.id, null],
    );
    resultados.set(
      destinatario.id,
      enviado.estado === "fallido" ? "fallido" : "enviado",
    );
  }
  return reservas.map(({ destinatario, reserva }) => ({
    correo: enmascarar(destinatario.email),
    resultado:
      typeof reserva === "string" ? reserva : resultados.get(destinatario.id)!,
  }));
}

/** Los que siguen sin confirmar y todavía pueden pedir otro enlace. */
export async function pendientesVigentes(
  db: Pool,
  alertaId: string,
  ahora: Date,
): Promise<Destinatario[]> {
  const { rows } = await db.query<Destinatario>(
    `SELECT id, email, estado FROM alerta_destinatarios
     WHERE alerta_id = $1 AND estado = 'pendiente'
       AND creado_en > $2::timestamptz - make_interval(hours => $3)
     ORDER BY creado_en, email`,
    [alertaId, ahora, HORAS_PENDIENTE],
  );
  return rows;
}

export async function leerDestinatario(
  db: Pool,
  id: string,
): Promise<(Destinatario & { alertaId: string }) | null> {
  if (!esUuid(id)) {
    return null;
  }
  const { rows } = await db.query<Destinatario & { alertaId: string }>(
    `SELECT id, email, estado, alerta_id AS "alertaId"
     FROM alerta_destinatarios WHERE id = $1::uuid AND estado <> 'baja'`,
    [id],
  );
  return rows[0] ?? null;
}

/**
 * La prueba de 14 días empieza con el primer correo de alerta que sale de
 * verdad: lo llama el envío diario. Si ya empezó, no la corre.
 */
export async function iniciarPrueba(
  client: Pool | PoolClient,
  alertaId: string,
  ahora: Date,
): Promise<void> {
  await client.query(
    `UPDATE alertas
     SET prueba_hasta = $2::timestamptz + make_interval(days => $3)
     WHERE id = $1 AND prueba_hasta IS NULL`,
    [alertaId, ahora, DIAS_PRUEBA],
  );
}

export type Confirmacion =
  | { alertaId: string; creador: boolean }
  /** El enlace es de un solo uso: no vuelve a entregar nada. */
  | "ya-confirmado"
  /** No está, o se dio de baja: no se reactiva. */
  | null;

/** El destinatario dijo que sí. El primero activa la alerta. */
export async function confirmarDestinatario(
  db: Pool,
  destinatarioId: string,
  ahora: Date,
): Promise<Confirmacion> {
  if (!esUuid(destinatarioId)) {
    return null;
  }
  const { rows } = await db.query<{ alertaId: string; creador: boolean }>(
    `WITH d AS (
       UPDATE alerta_destinatarios
       SET estado = 'confirmado', confirmado_en = $2
       WHERE id = $1::uuid AND estado = 'pendiente'
       RETURNING id, alerta_id
     )
     UPDATE alertas a SET
       estado = CASE WHEN a.estado = 'pendiente' THEN 'activa' ELSE a.estado END,
       actualizada_en = $2
     FROM d
     WHERE a.id = d.alerta_id AND a.estado <> 'baja'
     RETURNING a.id AS "alertaId",
       coalesce(a.creador_id = d.id, false) AS creador`,
    [destinatarioId, ahora],
  );
  if (rows[0]) {
    return rows[0];
  }
  const ya = await db.query(
    `SELECT 1 FROM alerta_destinatarios
     WHERE id = $1::uuid AND estado = 'confirmado'`,
    [destinatarioId],
  );
  return ya.rows.length > 0 ? "ya-confirmado" : null;
}

export type Respuesta = "si" | "no";

/** «¿Te sirvió?»: una por alerta, NOG y destinatario; la última gana. */
export async function registrarRespuesta(
  db: Pool,
  alertaId: string,
  nog: string,
  respuesta: Respuesta,
  destinatarioId: string | null = null,
  ahora = new Date(),
): Promise<void> {
  await db.query(
    `INSERT INTO alerta_respuestas (alerta_id, nog, destinatario_id, respuesta, en)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (alerta_id, nog, destinatario_id) DO UPDATE
       SET respuesta = excluded.respuesta, en = excluded.en`,
    [alertaId, nog, destinatarioId, respuesta, ahora],
  );
}

export async function leerRespuestas(
  db: Pool,
  alertaId: string,
  nogs: readonly string[],
  /** `null`: las marcadas desde la bandeja. */
  destinatarioId: string | null = null,
): Promise<Record<string, Respuesta>> {
  const { rows } = await db.query<{ nog: string; respuesta: Respuesta }>(
    `SELECT nog::text AS nog, respuesta FROM alerta_respuestas
     WHERE alerta_id = $1 AND nog = ANY ($2::bigint[])
       AND destinatario_id IS NOT DISTINCT FROM $3`,
    [alertaId, nogs, destinatarioId],
  );
  return Object.fromEntries(rows.map((f) => [f.nog, f.respuesta]));
}

export interface DestinatarioDeCorreo extends Destinatario {
  alertaId: string;
  alerta: string;
  alertaEstado: Alerta["estado"];
}

/** El de un enlace de respuesta o de baja, aunque ya se haya dado de baja. */
export async function destinatarioDeCorreo(
  db: Pool,
  id: string,
): Promise<DestinatarioDeCorreo | null> {
  if (!esUuid(id)) {
    return null;
  }
  const { rows } = await db.query<DestinatarioDeCorreo>(
    `SELECT d.id, d.email, d.estado, a.id AS "alertaId", a.nombre AS alerta,
       a.estado AS "alertaEstado"
     FROM alerta_destinatarios d
     JOIN alertas a ON a.id = d.alerta_id
     WHERE d.id = $1::uuid`,
    [id],
  );
  return rows[0] ?? null;
}

/**
 * Quien puede decir si le sirve la compra `nog`: sigue en la alerta y la
 * alerta se la mandó (alerta_envios).
 */
export async function destinatarioQueResponde(
  db: Pool,
  id: string,
  nog: string,
): Promise<DestinatarioDeCorreo | null> {
  const destinatario = await destinatarioDeCorreo(db, id);
  if (destinatario === null || destinatario.estado === "baja") {
    return null;
  }
  const { rows } = await db.query(
    "SELECT 1 FROM alerta_envios WHERE alerta_id = $1 AND nog = $2::bigint",
    [destinatario.alertaId, nog],
  );
  return rows.length > 0 ? destinatario : null;
}

/**
 * Deja de escribirle. Sin nadie confirmado, la alerta queda de baja, o
 * pendiente si alguien todavía puede confirmar. Repetirlo no cambia nada.
 */
export async function darDeBaja(
  db: Pool,
  destinatarioId: string,
  ahora: Date,
): Promise<boolean> {
  const destinatario = await destinatarioDeCorreo(db, destinatarioId);
  if (destinatario === null) {
    return false;
  }
  const { alertaId } = destinatario;
  // Con candado: dos últimas bajas a la vez no dejan la alerta viva.
  await transaccion(db, [alertaId], (client) =>
    darDeBajaEn(client, alertaId, destinatarioId, ahora),
  );
  return true;
}

/** Lo mismo dentro de una transacción que ya tiene el candado de la alerta. */
export async function darDeBajaEn(
  client: PoolClient,
  alertaId: string,
  destinatarioId: string,
  ahora: Date,
): Promise<void> {
  await client.query(
    "UPDATE alerta_destinatarios SET estado = 'baja' WHERE id = $1",
    [destinatarioId],
  );
  await client.query(
    `UPDATE alertas SET actualizada_en = $2,
       estado = CASE WHEN EXISTS (
         SELECT 1 FROM alerta_destinatarios
         WHERE alerta_id = $1 AND estado = 'pendiente'
       ) THEN 'pendiente' ELSE 'baja' END
     WHERE id = $1 AND estado <> 'baja' AND NOT EXISTS (
       SELECT 1 FROM alerta_destinatarios
       WHERE alerta_id = $1 AND estado = 'confirmado'
     )`,
    [alertaId, ahora],
  );
}

/** Los días siguientes sin correo: el de hoy más 7. */
export function finDePausa(ahora: Date): Date {
  const hoy = Date.parse(`${diaEnGuatemala(ahora)}T00:00:00-06:00`);
  return new Date(hoy + 8 * 24 * 60 * 60 * 1000);
}

/** `false` si la alerta está pendiente o de baja. */
export async function pausarAlerta(
  db: Pool,
  id: string,
  ahora: Date,
): Promise<boolean> {
  const { rowCount } = await db.query(
    `UPDATE alertas
     SET estado = 'pausada', pausada_hasta = $2, actualizada_en = $3
     WHERE id = $1 AND estado IN ('activa', 'pausada')`,
    [id, finDePausa(ahora), ahora],
  );
  return rowCount === 1;
}

/** El título de la compra de un enlace; `null` si ya no está en la base. */
export async function tituloDeCompra(
  db: Pool,
  nog: string,
): Promise<string | null> {
  const { rows } = await db.query<{ title: string | null }>(
    "SELECT title FROM tenders WHERE nog = $1::bigint",
    [nog],
  );
  return ocultarEnTitulo(rows[0]?.title ?? null);
}
