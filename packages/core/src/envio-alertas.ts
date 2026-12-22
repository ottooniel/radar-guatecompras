/**
 * El envío de cada mañana. Lo corre `pnpm alertas` con el rol del ETL: elige
 * las compras abiertas que cada alerta todavía no recibió y manda un lote de
 * Resend por alerta. Repetir la corrida no repite correos.
 */
import { createHash } from "node:crypto";
import type { Pool } from "pg";
import {
  consultaDeAlerta,
  CUENTA,
  darDeBajaEn,
  iniciarPrueba,
  transaccion,
  type Alerta,
  type Destinatario,
} from "./alertas";
import { SIN_CERRAR } from "./cierre";
import { incluyeCompraDirecta } from "./modalidades";
import type { Correo, Enviado, EnviarCorreos } from "./correo";
import {
  correoDeAlerta,
  MAX_COMPRAS_EN_CORREO,
  type CompraDeCorreo,
} from "./correo-alerta";
import { ocultarEnTitulo } from "./datos-personales";
import { describirFallo } from "./fallos";
import { diaEnGuatemala } from "./formato";
import {
  baseDeCompras,
  CLAVE_CASI_IGUALES,
  JOIN_PLAZO,
  parametrosDeBase,
} from "./oportunidades";

export { MAX_COMPRAS_EN_CORREO };

/** Hacia atrás desde «ahora»: una carga tardía no pierde compras. */
export const DIAS_CANDIDATAS = { diaria: 3, semanal: 8 } as const;
/** Resend limita los pedidos por segundo. */
const PAUSA_ENTRE_LOTES_MS = 600;
const TIEMPO_DE_CORRIDA_MS = 10 * 60 * 1000;
/** Si Resend cambia sus errores, que no se lleve a todos en una corrida. */
const MAX_BAJAS_POR_CORRIDA = 3;

export interface ContextoDeAlertas {
  enviar: EnviarCorreos;
  secreto: string;
  /** Origen del sitio. */
  sitio: string;
  topeDiario: number;
  ahora: Date;
  /** Compone y entrega a `enviar`, sin leer cupo ni escribir en la base. */
  enSeco?: boolean;
  soloCorreo?: string;
  esperar?: (ms: number) => Promise<unknown>;
}

export interface ResumenDeEnvio {
  revisadas: number;
  /** Aceptados por Resend (o escritos, en seco). */
  correos: number;
  /** Compras distintas por alerta que salieron en esos correos. */
  compras: number;
  fallidos: number;
  /** Direcciones que Resend rechazó: quedan de baja y no cuentan como fallo. */
  rechazadas: number;
  /** Hubo más rechazos que el máximo: el resto quedó como fallido. */
  bajasDetenidas: boolean;
  /** Alertas que no se pudieron procesar. */
  errores: number;
  /** Se paró por el tope diario o por el tiempo de la corrida. */
  tope: boolean;
  /** Alertas con compras que el tope dejó sin correo. */
  sinMandar: number;
  sinTiempo: boolean;
}

type AlertaActiva = Pick<
  Alerta,
  | "id"
  | "nombre"
  | "palabras"
  | "excluir"
  | "departamentos"
  | "rubros"
  | "unidades"
  | "modalidades"
  | "frecuencia"
  | "enlacesVersion"
> & {
  creadorId: string | null;
  /** Los confirmados; `yaHoy` si su correo de hoy ya salió. */
  destinatarios: (Destinatario & { yaHoy: boolean })[];
};

/**
 * $1 ahora, $2 si hoy es lunes, martes o miércoles, $3 el lunes de esta semana
 * a las 00:00 de Guatemala, $4 si hoy es lunes. Primero las que más
 * llevan sin recibir.
 */
const SQL_ALERTAS = `
SELECT a.id, a.nombre, a.palabras, a.excluir, a.departamentos, a.rubros,
  a.unidades, a.modalidades, a.frecuencia,
  a.enlaces_version AS "enlacesVersion", a.creador_id AS "creadorId",
  (SELECT json_agg(
      json_build_object('id', d.id, 'email', d.email, 'estado', d.estado,
        'yaHoy', EXISTS (
          SELECT 1 FROM correo_registro r
          WHERE r.destinatario_id = d.id AND r.tipo = 'alerta'
            AND r.estado IN ('enviado', 'archivo')
            AND (r.en AT TIME ZONE 'America/Guatemala')::date
              = ($1::timestamptz AT TIME ZONE 'America/Guatemala')::date
        ))
      ORDER BY d.creado_en, d.email)
    FROM alerta_destinatarios d
    WHERE d.alerta_id = a.id AND d.estado = 'confirmado') AS destinatarios
FROM alertas a
WHERE (a.estado = 'activa'
    OR (a.estado = 'pausada' AND a.pausada_hasta <= $1::timestamptz))
  -- La semanal sale el lunes; si no salió, martes o miércoles. Una pausa que
  -- cubrió el lunes no se recupera (por eso pausada_hasta no se borra).
  AND (a.frecuencia = 'diaria' OR ($2::boolean
    -- Martes y miércoles solo recuperan: una alerta nueva espera al lunes.
    AND ($4::boolean OR a.creada_en < $3::timestamptz)
    AND (a.ultimo_envio_en IS NULL OR a.ultimo_envio_en < $3::timestamptz)
    AND (a.pausada_hasta IS NULL OR a.pausada_hasta <= $3::timestamptz)))
  -- Un correo por alerta y por día.
  AND (a.ultimo_envio_en IS NULL
    OR (a.ultimo_envio_en AT TIME ZONE 'America/Guatemala')::date
      < ($1::timestamptz AT TIME ZONE 'America/Guatemala')::date)
  AND EXISTS (SELECT 1 FROM alerta_destinatarios d
    WHERE d.alerta_id = a.id AND d.estado = 'confirmado')
ORDER BY coalesce(a.ultimo_envio_en, '-infinity'), a.creada_en, a.id
`;

/** $1 a $8 de baseDeCompras; $9 alerta, $10 días hacia atrás. */
const SQL_CANDIDATAS = `
${baseDeCompras(`t.status_detail = 'Vigente'
    AND t.date_published >= $6::timestamptz - make_interval(days => $10)
    AND t.date_published <= $6::timestamptz
    AND ${SIN_CERRAR}
    AND NOT EXISTS (
      SELECT 1 FROM alerta_envios AS e
      WHERE e.alerta_id = $9::uuid AND e.nog = t.nog
    )`)}
SELECT t.nog::text AS nog, t.title AS titulo, t.buyer_name AS entidad,
  t.unit_name AS unidad, t.method_detail AS modalidad,
  t.date_published AS publicada, t.cierre_publicado AS cierre,
  CASE WHEN ph.n IS NOT NULL THEN json_build_object(
    'n', ph.n, 'mediana', ph.mediana, 'p25', ph.p25, 'p75', ph.p75,
    'minimo', ph.minimo, 'maximo', ph.maximo) END AS plazo
FROM abiertas AS t
${JOIN_PLAZO}ORDER BY t.cierre_publicado ASC NULLS LAST,
  t.date_published DESC, t.nog DESC
`;

/** La misma clave con la que agrupa la bandeja; el correo arma los bloques. */
const SQL_CLAVES = `
SELECT a.nog::text AS nog, ${CLAVE_CASI_IGUALES} AS clave
FROM tenders AS a WHERE a.nog = ANY ($1::bigint[])
`;

export async function candidatasDeAlerta(
  db: Pool,
  alerta: AlertaActiva,
  ahora: Date,
): Promise<CompraDeCorreo[]> {
  const { rows } = await db.query<CompraDeCorreo>(SQL_CANDIDATAS, [
    ...parametrosDeBase({ ...consultaDeAlerta(alerta), ahora }),
    alerta.id,
    DIAS_CANDIDATAS[alerta.frecuencia],
  ]);
  const claves = await db.query<{ nog: string; clave: string }>(SQL_CLAVES, [
    rows.map((c) => c.nog),
  ]);
  const clave = new Map(claves.rows.map((f) => [f.nog, f.clave]));
  return rows.map((c) => ({
    ...c,
    titulo: ocultarEnTitulo(c.titulo),
    clave: clave.get(c.nog),
  }));
}

export async function enviarAlertas(
  db: Pool,
  contexto: ContextoDeAlertas,
): Promise<ResumenDeEnvio> {
  const { ahora, enSeco = false } = contexto;
  const esperar =
    contexto.esperar ??
    ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const hoy = diaEnGuatemala(ahora);
  if (!enSeco) {
    await db.query(
      `UPDATE alertas SET estado = 'activa'
       WHERE estado = 'pausada' AND pausada_hasta <= $1`,
      [ahora],
    );
  }
  // 0 = lunes.
  const dia = (new Date(`${hoy}T12:00:00Z`).getUTCDay() + 6) % 7;
  const lunes = new Date(
    Date.parse(`${hoy}T00:00:00-06:00`) - dia * 24 * 60 * 60 * 1000,
  );
  const { rows: alertas } = await db.query<AlertaActiva>(SQL_ALERTAS, [
    ahora,
    dia <= 2,
    lunes,
    dia === 0,
  ]);
  const resumen: ResumenDeEnvio = {
    revisadas: 0,
    correos: 0,
    compras: 0,
    fallidos: 0,
    rechazadas: 0,
    bajasDetenidas: false,
    errores: 0,
    tope: false,
    sinMandar: 0,
    sinTiempo: false,
  };
  const inicio = Date.now();
  const fin = inicio + TIEMPO_DE_CORRIDA_MS;
  let bajas = 0;
  for (const alerta of alertas) {
    const destinatarios = alerta.destinatarios.filter(
      (d) =>
        !d.yaHoy &&
        (contexto.soloCorreo === undefined || d.email === contexto.soloCorreo),
    );
    if (destinatarios.length === 0) {
      continue;
    }
    if (Date.now() > fin) {
      resumen.sinTiempo = true;
      break;
    }
    resumen.revisadas += 1;
    if (
      alerta.frecuencia === "semanal" &&
      incluyeCompraDirecta(alerta.modalidades)
    ) {
      // El formulario ya no lo permite. No se le cambia la frecuencia a nadie.
      console.warn(
        `Alerta ${alerta.id}: es semanal e incluye compra directa; se manda como semanal`,
      );
    }
    try {
      // La corrida dura hasta 10 minutos: lo que cerró mientras tanto no va.
      const compras = await candidatasDeAlerta(
        db,
        alerta,
        new Date(ahora.getTime() + Date.now() - inicio),
      );
      if (compras.length === 0) {
        continue;
      }
      // Con el tope alcanzado solo se cuentan las que quedan.
      if (resumen.tope) {
        resumen.sinMandar += 1;
        continue;
      }
      // Los enlaces se firman al empezar el día: reintentar hoy manda el
      // mismo cuerpo con la misma Idempotency-Key.
      const firmadoEn = new Date(`${hoy}T00:00:00-06:00`);
      const correos: Correo[] = destinatarios.map((d) => ({
        ...correoDeAlerta({
          secreto: contexto.secreto,
          sitio: contexto.sitio,
          alerta,
          compras,
          destinatarioId: d.id,
          creador: d.id === alerta.creadorId,
          ahora: firmadoEn,
        }),
        para: d.email,
        referencia: `alerta-${d.id}-${hoy}`,
      }));
      if (enSeco) {
        await contexto.enviar(correos);
        resumen.correos += correos.length;
        resumen.compras += compras.length;
        continue;
      }
      const reservas = await reservarLote(db, destinatarios, contexto);
      if (reservas === "tope") {
        resumen.tope = true;
        resumen.sinMandar += 1;
        continue;
      }
      // Un reintento a parte de los destinatarios no choca con el lote entero.
      const clave =
        destinatarios.length === alerta.destinatarios.length
          ? `alerta-${alerta.id}-${hoy}`
          : `alerta-${alerta.id}-${hoy}-${huellaDe(destinatarios)}`;
      const respuestas: Enviado[] = await contexto
        .enviar(correos, clave)
        .catch(() =>
          correos.map(() => ({
            estado: "fallido" as const,
            detalle: "No se pudo enviar",
          })),
        );
      const enviados = respuestas.map((e) => {
        if (!esRechazo(e) || ++bajas <= MAX_BAJAS_POR_CORRIDA) {
          return e;
        }
        resumen.bajasDetenidas = true;
        return { ...e, definitivo: false };
      });
      const aceptados = enviados.filter((e) => e.estado !== "fallido");
      const rechazadas = enviados.filter(esRechazo).length;
      // La alerta se da por enviada cuando nadie queda pendiente de su correo
      // de hoy (una dirección rechazada ya no espera nada): si a alguien le
      // falló, la próxima corrida le escribe solo a él.
      const completa =
        aceptados.length + rechazadas === enviados.length &&
        alerta.destinatarios.every((d) => d.yaHoy || destinatarios.includes(d));
      await registrarLote(db, {
        alertaId: alerta.id,
        reservas,
        destinatarios,
        confirmados: alerta.destinatarios.length,
        enviados,
        nogs: compras.map((c) => c.nog),
        completa,
        // Una prueba a una sola persona no arranca la prueba de 14 días.
        iniciaPrueba:
          contexto.soloCorreo === undefined ||
          alerta.destinatarios.length === 1,
        ahora,
      });
      resumen.correos += aceptados.length;
      resumen.fallidos += enviados.length - aceptados.length - rechazadas;
      resumen.rechazadas += rechazadas;
      resumen.compras += aceptados.length > 0 ? compras.length : 0;
      await esperar(PAUSA_ENTRE_LOTES_MS);
    } catch (error) {
      // Una alerta con problemas no deja sin correo a las demás.
      console.error(`Alerta ${alerta.id}: ${describirFallo(error)}`);
      resumen.errores += 1;
    }
  }
  return resumen;
}

function esRechazo(enviado: Enviado): boolean {
  return enviado.estado === "fallido" && enviado.definitivo === true;
}

function huellaDe(destinatarios: readonly Destinatario[]): string {
  return createHash("sha256")
    .update(destinatarios.map((d) => d.id).join("|"))
    .digest("hex")
    .slice(0, 16);
}

/** Aparta el cupo del lote entero, con la misma cuenta que usa la web. */
async function reservarLote(
  db: Pool,
  destinatarios: readonly Destinatario[],
  { topeDiario, ahora }: ContextoDeAlertas,
): Promise<string[] | "tope"> {
  return transaccion(db, ["correo"], async (client) => {
    const { rows } = await client.query<{ hoy: number }>(
      `SELECT count(*)::int AS hoy FROM correo_registro r
       WHERE r.en > $1::timestamptz - interval '1 day'
         AND ${CUENTA.replace("$3", "$1")}`,
      [ahora],
    );
    const tope = rows[0]!.hoy + destinatarios.length > topeDiario;
    const filas = await client.query<{ id: string }>(
      `INSERT INTO correo_registro (tipo, destinatario_id, estado, detalle, en)
       SELECT 'alerta', d, $2, $3, $4 FROM unnest($1::uuid[]) AS d
       RETURNING id`,
      [
        destinatarios.map((d) => d.id),
        tope ? "tope" : "fallido",
        tope ? null : "enviando",
        ahora,
      ],
    );
    return tope ? "tope" : filas.rows.map((f) => f.id);
  });
}

async function registrarLote(
  db: Pool,
  lote: {
    alertaId: string;
    reservas: readonly string[];
    destinatarios: AlertaActiva["destinatarios"];
    /** Cuántos confirmados tenía la alerta al empezar. */
    confirmados: number;
    enviados: readonly Enviado[];
    nogs: readonly string[];
    completa: boolean;
    iniciaPrueba: boolean;
    ahora: Date;
  },
): Promise<void> {
  await transaccion(db, [lote.alertaId], async (client) => {
    for (const [i, enviado] of lote.enviados.entries()) {
      const rechazo = esRechazo(enviado);
      await client.query(
        "UPDATE correo_registro SET estado = $2, proveedor_id = $3, detalle = $4 WHERE id = $1",
        enviado.estado === "fallido"
          ? [
              lote.reservas[i],
              "fallido",
              null,
              rechazo
                ? `Resend rechazó la dirección (${enviado.codigo})`
                : enviado.detalle,
            ]
          : [lote.reservas[i], enviado.estado, enviado.id, null],
      );
      if (rechazo) {
        await darDeBajaEn(
          client,
          lote.alertaId,
          lote.destinatarios[i]!.id,
          lote.ahora,
        );
      }
    }
    const primero = lote.enviados.find((e) => e.estado !== "fallido");
    if (primero !== undefined && lote.iniciaPrueba) {
      await iniciarPrueba(client, lote.alertaId, lote.ahora);
    }
    // Alguien tiene que haberlo recibido, ahora o antes hoy.
    const recibido =
      primero !== undefined || lote.destinatarios.length < lote.confirmados;
    if (!lote.completa || !recibido) {
      return;
    }
    await client.query(
      `INSERT INTO alerta_envios (alerta_id, nog, enviado_en, correo_id)
       SELECT $1, n, $3, $4 FROM unnest($2::bigint[]) AS n
       ON CONFLICT (alerta_id, nog) DO NOTHING`,
      [lote.alertaId, lote.nogs, lote.ahora, primero?.id ?? null],
    );
    await client.query(
      "UPDATE alertas SET ultimo_envio_en = $2 WHERE id = $1",
      [lote.alertaId, lote.ahora],
    );
  });
}
