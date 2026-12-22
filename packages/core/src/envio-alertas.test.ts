import { Pool } from "pg";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture";
import { envioResend, type Correo, type EnviarCorreos } from "./correo";
import {
  enviarAlertas,
  type ContextoDeAlertas,
  type ResumenDeEnvio,
} from "./envio-alertas";

const databaseUrl = process.env.DATABASE_URL;
const SECRETO = "secreto-de-prueba-de-mas-de-32-caracteres";
/** Martes, un día después del último record del fixture. */
const MARTES = new Date("2026-11-24T06:17:00-06:00");
const en = (horas: number) => new Date(MARTES.getTime() + horas * 3_600_000);

describe.skipIf(databaseUrl === undefined)("enviarAlertas", () => {
  let db: Pool;
  let lotes: { correos: readonly Correo[]; clave: string | undefined }[] = [];
  let falla = false;

  const enviar: EnviarCorreos = (correos, clave) => {
    lotes.push({ correos, clave });
    return Promise.resolve(
      correos.map((_, i) =>
        falla
          ? { estado: "fallido", detalle: "Resend respondió 500" }
          : { estado: "enviado", id: `id-${lotes.length}-${i}` },
      ),
    );
  };
  const correr = (
    cambios: Partial<ContextoDeAlertas> = {},
  ): Promise<ResumenDeEnvio> =>
    enviarAlertas(db, {
      enviar,
      secreto: SECRETO,
      sitio: "https://radar.example",
      topeDiario: 90,
      ahora: MARTES,
      esperar: () => Promise.resolve(),
      ...cambios,
    });

  const uno = async <T>(sql: string, valores: unknown[] = []) =>
    (await db.query(sql, valores)).rows[0] as T;

  /** Sin palabras: entran todas las abiertas del periodo. */
  async function alerta(
    correos: Record<string, "confirmado" | "pendiente" | "baja">,
    columnas: { frecuencia?: string; estado?: string; creada?: Date } = {},
  ): Promise<string> {
    const { id } = await uno<{ id: string }>(
      `INSERT INTO alertas (nombre, palabras, frecuencia, estado, creada_en)
       VALUES ('prueba', '{}', $1, $2, $3) RETURNING id`,
      [
        columnas.frecuencia ?? "diaria",
        columnas.estado ?? "activa",
        columnas.creada ?? en(-100),
      ],
    );
    for (const [email, estado] of Object.entries(correos)) {
      await db.query(
        `INSERT INTO alerta_destinatarios (alerta_id, email, estado)
         VALUES ($1, $2, $3)`,
        [id, email, estado],
      );
    }
    return id;
  }

  const enviadas = async (id: string) =>
    (
      await db.query<{ nog: string }>(
        "SELECT nog::text AS nog FROM alerta_envios WHERE alerta_id = $1 ORDER BY nog",
        [id],
      )
    ).rows.map((f) => f.nog);

  let recientes: string[] = [];

  beforeAll(async () => {
    db = new Pool({
      connectionString: await crearBaseConFixture(
        databaseUrl!,
        "radar_envio_test",
      ),
    });
    // Una de las reales, publicada a las 2:00 a. m. del día anterior: queda
    // fuera de la ventana de «nueva» de la bandeja y tiene que entrar igual.
    await db.query(
      `UPDATE tenders SET date_published = '2026-11-23T02:00:00-06:00'
       WHERE nog = (SELECT max(nog) FROM tenders
         WHERE status_detail = 'Vigente' AND tipo_numero = 'NOG'
           AND (date_published AT TIME ZONE 'America/Guatemala')::date = '2026-11-23'
           AND method_detail ILIKE '%oferta electr%')`,
    );
    recientes = (
      await db.query<{ nog: string }>(
        `SELECT nog::text AS nog FROM tenders
         WHERE status_detail = 'Vigente' AND tipo_numero = 'NOG'
           AND method_detail ILIKE ANY (ARRAY['%oferta electr%', '%cotizaci%',
             '%licitaci%p%blica%', '%subasta%'])
           AND date_published > '2026-11-21T06:17:00-06:00' ORDER BY nog`,
      )
    ).rows.map((f) => f.nog);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    vi.restoreAllMocks();
  });

  beforeEach(async () => {
    await db.query("TRUNCATE alertas, correo_registro CASCADE");
    lotes = [];
    falla = false;
  });

  it("un correo por destinatario confirmado, con las compras nuevas", async () => {
    const id = await alerta({
      "a@example.com": "confirmado",
      "b@example.com": "confirmado",
      "p@example.com": "pendiente",
      "x@example.com": "baja",
    });
    expect(recientes.length).toBeGreaterThan(1);
    await expect(correr()).resolves.toMatchObject({
      revisadas: 1,
      correos: 2,
      compras: recientes.length,
      fallidos: 0,
      tope: false,
    });
    expect(lotes).toHaveLength(1);
    expect(lotes[0]!.clave).toBe(`alerta-${id}-2026-11-24`);
    expect(lotes[0]!.correos.map((c) => c.para).sort()).toEqual([
      "a@example.com",
      "b@example.com",
    ]);
    for (const nog of recientes) {
      expect(lotes[0]!.correos[0]!.html).toContain(`/oportunidades/${nog}"`);
    }
    expect(await enviadas(id)).toEqual(recientes);
    const registro = await db.query(
      "SELECT tipo, estado FROM correo_registro ORDER BY en",
    );
    expect(registro.rows).toEqual([
      { tipo: "alerta", estado: "enviado" },
      { tipo: "alerta", estado: "enviado" },
    ]);
  });

  it("repetir la corrida no repite ni llama a Resend; al día siguiente tampoco", async () => {
    await alerta({ "a@example.com": "confirmado" });
    await correr();
    await correr({ ahora: en(1) });
    await correr({ ahora: en(24) });
    expect(lotes).toHaveLength(1);
  });

  it("si Resend falla no registra envíos y reintenta con la misma clave y cuerpo", async () => {
    const id = await alerta({ "a@example.com": "confirmado" });
    falla = true;
    await expect(correr()).resolves.toMatchObject({ correos: 0, fallidos: 1 });
    expect(await enviadas(id)).toEqual([]);
    expect(await uno("SELECT estado, detalle FROM correo_registro")).toEqual({
      estado: "fallido",
      detalle: "Resend respondió 500",
    });
    falla = false;
    await correr({ ahora: en(2) });
    expect(lotes[1]).toEqual(lotes[0]);
    expect(await enviadas(id)).toEqual(recientes);
  });

  it.each([500, 429])(
    "si a uno le da %i, el reintento solo le escribe a él",
    async (codigo) => {
      const id = await alerta({
        "a@example.com": "confirmado",
        "b@example.com": "confirmado",
      });
      let roto = true;
      const pedidos: string[][] = [];
      const pedir = vi.fn<typeof fetch>((_url, init) => {
        const lote = JSON.parse(init!.body as string) as { to: string[] }[];
        const para = lote.map((c) => c.to[0]!);
        pedidos.push(para);
        // El lote entero se rechaza y entonces van uno por uno.
        const estado =
          roto && para.includes("b@example.com")
            ? para.length > 1
              ? 422
              : codigo
            : 200;
        return Promise.resolve(
          estado === 200
            ? Response.json({ data: para.map(() => ({ id: "r" })) })
            : new Response("{}", { status: estado }),
        );
      });
      const resend = envioResend({
        llave: "k",
        remitente: "r",
        pedir,
        esperar: () => Promise.resolve(),
      });
      await expect(correr({ enviar: resend })).resolves.toMatchObject({
        correos: 1,
        fallidos: 1,
      });
      expect(await enviadas(id)).toEqual([]);
      expect(
        await uno("SELECT ultimo_envio_en FROM alertas WHERE id = $1", [id]),
      ).toEqual({ ultimo_envio_en: null });

      roto = false;
      pedidos.length = 0;
      await expect(
        correr({ enviar: resend, ahora: en(1) }),
      ).resolves.toMatchObject({ correos: 1, fallidos: 0 });
      expect(pedidos).toEqual([["b@example.com"]]);
      expect(await enviadas(id)).toEqual(recientes);
      pedidos.length = 0;
      await correr({ enviar: resend, ahora: en(2) });
      expect(pedidos).toEqual([]);
    },
  );

  /** Resend responde `codigoDe(para)` a cada pedido; `null` es un timeout. */
  function resendQue(codigoDe: (para: string[]) => number | null) {
    const pedidos: string[][] = [];
    const enviar = envioResend({
      llave: "k",
      remitente: "r",
      esperar: () => Promise.resolve(),
      pedir: vi.fn<typeof fetch>((_url, init) => {
        const lote = JSON.parse(init!.body as string) as { to: string[] }[];
        const para = lote.map((c) => c.to[0]!);
        pedidos.push(para);
        const codigo = codigoDe(para);
        if (codigo === null) {
          return Promise.reject(new DOMException("t", "TimeoutError"));
        }
        return Promise.resolve(
          codigo === 200
            ? Response.json({ data: para.map(() => ({ id: "r" })) })
            : Response.json(
                { name: "validation_error", message: "Invalid `to` field." },
                { status: codigo },
              ),
        );
      }),
    });
    return { enviar, pedidos };
  }

  const estados = async () =>
    (
      await db.query<{ email: string; estado: string }>(
        "SELECT email, estado FROM alerta_destinatarios ORDER BY email",
      )
    ).rows.map((d) => d.estado);

  it("una dirección rechazada queda de baja y la alerta se cierra", async () => {
    const id = await alerta({
      "a@example.com": "confirmado",
      "malo@example.com": "confirmado",
    });
    const { enviar, pedidos } = resendQue((para) =>
      para.includes("malo@example.com") ? 422 : 200,
    );
    await expect(correr({ enviar })).resolves.toMatchObject({
      correos: 1,
      fallidos: 0,
      rechazadas: 1,
    });
    expect(await estados()).toEqual(["confirmado", "baja"]);
    expect(await enviadas(id)).toEqual(recientes);
    expect(
      await uno("SELECT detalle FROM correo_registro WHERE estado = 'fallido'"),
    ).toEqual({ detalle: "Resend rechazó la dirección (422)" });
    pedidos.length = 0;
    await correr({ enviar, ahora: en(1) });
    await correr({ enviar, ahora: en(24) });
    expect(pedidos).toEqual([]);
  });

  it.each([401, 403, 409, 429])(
    "con un %i para todos nadie se da de baja ni queda enviado",
    async (codigo) => {
      const id = await alerta({
        "a@example.com": "confirmado",
        "b@example.com": "confirmado",
      });
      const { enviar } = resendQue(() => codigo);
      await expect(correr({ enviar })).resolves.toMatchObject({
        correos: 0,
        fallidos: 2,
        rechazadas: 0,
      });
      expect(await estados()).toEqual(["confirmado", "confirmado"]);
      expect(await enviadas(id)).toEqual([]);
    },
  );

  it.each([500, null])("con %s a uno solo no se da de baja", async (fallo) => {
    await alerta({
      "a@example.com": "confirmado",
      "b@example.com": "confirmado",
    });
    const { enviar } = resendQue((para) =>
      para.length > 1 ? 422 : para[0] === "b@example.com" ? fallo : 200,
    );
    await expect(correr({ enviar })).resolves.toMatchObject({
      fallidos: 1,
      rechazadas: 0,
    });
    expect(await estados()).toEqual(["confirmado", "confirmado"]);
  });

  it("si la rechazada era la última que faltaba, la alerta se cierra", async () => {
    const id = await alerta({
      "a@example.com": "confirmado",
      "b@example.com": "confirmado",
    });
    let codigo = 500;
    const { enviar } = resendQue((para) =>
      para.length > 1 ? 422 : para[0] === "b@example.com" ? codigo : 200,
    );
    await correr({ enviar });
    codigo = 422;
    await correr({ enviar, ahora: en(1) });
    expect(await estados()).toEqual(["confirmado", "baja"]);
    expect(await enviadas(id)).toEqual(recientes);
  });

  it("la única persona rechazada deja la alerta de baja", async () => {
    const id = await alerta({ "malo@example.com": "confirmado" });
    const { enviar } = resendQue(() => 422);
    await expect(correr({ enviar })).resolves.toMatchObject({
      rechazadas: 1,
      fallidos: 0,
    });
    expect(await estados()).toEqual(["baja"]);
    expect(await enviadas(id)).toEqual([]);
    expect(
      await uno(
        "SELECT estado, ultimo_envio_en, prueba_hasta FROM alertas WHERE id = $1",
        [id],
      ),
    ).toEqual({ estado: "baja", ultimo_envio_en: null, prueba_hasta: null });
  });

  it("con cuatro rechazos solo da de baja a tres", async () => {
    await alerta(
      Object.fromEntries(
        ["a", "b", "c", "d"].map((n) => [`${n}@example.com`, "confirmado"]),
      ) as Record<string, "confirmado">,
    );
    const { enviar } = resendQue(() => 422);
    await expect(correr({ enviar })).resolves.toMatchObject({
      rechazadas: 3,
      fallidos: 1,
      bajasDetenidas: true,
    });
    expect((await estados()).sort()).toEqual([
      "baja",
      "baja",
      "baja",
      "confirmado",
    ]);
  });

  it("junta las casi iguales en un bloque y registra todos los NOG", async () => {
    // Del fixture: cuatro pedidos de una misma consulta y cinco compras de
    // otras unidades, como únicas abiertas.
    const { rows: iguales } = await db.query<{ nog: string }>(
      `SELECT nog::text AS nog FROM tenders
       WHERE title LIKE 'DERMATOLOGIA, PROCEDIMIENTO%' ORDER BY nog LIMIT 4`,
    );
    const { rows: distintas } = await db.query<{ nog: string }>(
      `SELECT DISTINCT ON (unit_gcuc) nog::text AS nog FROM tenders
       WHERE tipo_numero = 'NOG' AND method_detail ILIKE '%oferta electr%'
         AND title NOT LIKE 'DERMATOLOGIA%' ORDER BY unit_gcuc, nog LIMIT 5`,
    );
    const todas = [...iguales, ...distintas].map((f) => f.nog);
    const antes = await db.query<{
      nog: string;
      status_detail: string;
      date_published: Date;
      tender_end: Date | null;
    }>(
      "SELECT nog::text AS nog, status_detail, date_published, tender_end FROM tenders",
    );
    await db.query("UPDATE tenders SET status_detail = 'Evaluación'");
    await db.query(
      `UPDATE tenders SET status_detail = 'Vigente', tender_end = NULL,
         date_published = '2026-11-23T10:00:00-06:00'
       WHERE nog = ANY ($1::bigint[])`,
      [todas],
    );
    try {
      const id = await alerta({ "a@example.com": "confirmado" });
      await correr();
      const { asunto, html, texto } = lotes[0]!.correos[0]!;
      expect(asunto).toContain("9 compras abiertas");
      expect(html.match(/<h2/g)).toHaveLength(6);
      for (const parte of [html, texto]) {
        expect(parte).toContain(
          "4 compras casi iguales · publicadas el 23 nov",
        );
        for (const nog of todas) {
          expect(parte).toContain(`/oportunidades/${nog}`);
        }
        expect(parte.match(/r=si/g)).toHaveLength(6);
        expect(parte).toMatch(/Pedido 16\d\d\/2026/);
      }
      expect(await enviadas(id)).toEqual([...todas].sort());
    } finally {
      await db.query(
        `UPDATE tenders AS t
         SET status_detail = v.s, date_published = v.d, tender_end = v.e
         FROM unnest($1::bigint[], $2::text[], $3::timestamptz[],
           $4::timestamptz[]) AS v(n, s, d, e)
         WHERE t.nog = v.n`,
        [
          antes.rows.map((f) => f.nog),
          antes.rows.map((f) => f.status_detail),
          antes.rows.map((f) => f.date_published),
          antes.rows.map((f) => f.tender_end),
        ],
      );
    }
  });

  it("no manda las que ya cerraron y ordena por la que cierra primero", async () => {
    const id = await alerta({ "a@example.com": "confirmado" });
    const [cerrada, tarde, pronto, ...sinFecha] = recientes as [
      string,
      string,
      string,
      ...string[],
    ];
    const cierres = (valores: (Date | null)[]) =>
      db.query(
        `UPDATE tenders AS t SET tender_end = v.f
         FROM unnest($1::bigint[], $2::timestamptz[]) AS v(n, f)
         WHERE t.nog = v.n`,
        [[cerrada, tarde, pronto], valores],
      );
    // La primera cierra justo a la hora del envío.
    await cierres([MARTES, en(50), en(2)]);
    try {
      await expect(correr()).resolves.toMatchObject({
        compras: recientes.length - 1,
      });
      const { asunto, texto } = lotes[0]!.correos[0]!;
      expect(asunto).toContain(`${recientes.length - 1} compras abiertas`);
      const nogs = [
        ...new Set(
          [...texto.matchAll(/\/oportunidades\/(\d+)/g)].map((m) => m[1]),
        ),
      ];
      expect(nogs.slice(0, 2)).toEqual([pronto, tarde]);
      expect(nogs.slice(2).sort()).toEqual([...sinFecha].sort());
      expect(texto).toMatch(/Cierra el 24 nov, 8:17/);
      expect(await enviadas(id)).toEqual(
        recientes.filter((n) => n !== cerrada),
      );
    } finally {
      await cierres([null, null, null]);
    }
  });

  it("la prueba empieza con el primer lote aceptado y no se corre", async () => {
    const id = await alerta({ "a@example.com": "confirmado" });
    const prueba = () =>
      uno<{ prueba_hasta: Date | null }>(
        "SELECT prueba_hasta FROM alertas WHERE id = $1",
        [id],
      );
    falla = true;
    await correr();
    expect((await prueba()).prueba_hasta).toBeNull();
    falla = false;
    await correr();
    expect((await prueba()).prueba_hasta).toEqual(en(14 * 24));
    await db.query("DELETE FROM alerta_envios");
    await correr({ ahora: en(24) });
    expect((await prueba()).prueba_hasta).toEqual(en(14 * 24));
  });

  it("pausada no recibe nada hasta que vence; entonces vuelve a activa", async () => {
    const id = await alerta(
      { "a@example.com": "confirmado" },
      { estado: "pausada" },
    );
    await db.query("UPDATE alertas SET pausada_hasta = $1", [en(1)]);
    await correr();
    expect(lotes).toHaveLength(0);
    await correr({ ahora: en(2) });
    expect(lotes).toHaveLength(1);
    expect(
      await uno("SELECT estado, pausada_hasta FROM alertas WHERE id = $1", [
        id,
      ]),
    ).toEqual({ estado: "activa", pausada_hasta: en(1) });
  });

  const dia = (fecha: string) => new Date(`${fecha}T06:17:00-06:00`);
  const semanal = () =>
    alerta({ "a@example.com": "confirmado" }, { frecuencia: "semanal" });

  it("la semanal sale el lunes y ya no el resto de la semana", async () => {
    await semanal();
    await correr({ ahora: dia("2026-11-23") });
    expect(lotes).toHaveLength(1);
    // Con compras sin mandar, para ver que no es por falta de candidatas.
    await db.query("DELETE FROM alerta_envios");
    await correr({ ahora: dia("2026-11-24") });
    expect(lotes).toHaveLength(1);
  });

  it("una semanal con compra directa sigue semanal y deja una advertencia sin datos personales", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const todas = await semanal();
    const sinDirecta = await semanal();
    await db.query(
      "UPDATE alertas SET modalidades = '{Cotización%}' WHERE id = $1",
      [sinDirecta],
    );
    await correr({ ahora: dia("2026-11-23") });
    expect(lotes).toHaveLength(2);
    expect(aviso.mock.calls).toEqual([
      [
        `Alerta ${todas}: es semanal e incluye compra directa; se manda como semanal`,
      ],
    ]);
    expect(
      await uno("SELECT frecuencia FROM alertas WHERE id = $1", [todas]),
    ).toEqual({ frecuencia: "semanal" });
    aviso.mockRestore();
  });

  it.each(["2026-11-24", "2026-11-25"])(
    "si el lunes no salió, sale el %s",
    async (fecha) => {
      await semanal();
      falla = true;
      await correr({ ahora: dia("2026-11-23") });
      falla = false;
      await correr({ ahora: dia(fecha) });
      expect(lotes).toHaveLength(2);
      expect(await uno("SELECT ultimo_envio_en FROM alertas")).toEqual({
        ultimo_envio_en: dia(fecha),
      });
    },
  );

  it("una semanal creada el martes espera al lunes siguiente", async () => {
    await alerta(
      { "a@example.com": "confirmado" },
      { frecuencia: "semanal", creada: dia("2026-11-24") },
    );
    await correr({ ahora: dia("2026-11-24") });
    await correr({ ahora: dia("2026-11-25") });
    expect(lotes).toHaveLength(0);
    await correr({ ahora: dia("2026-11-30") });
    expect(lotes).toHaveLength(1);
  });

  it("la semanal no sale de jueves a domingo", async () => {
    await semanal();
    for (const fecha of ["2026-11-26", "2026-11-27", "2026-11-29"]) {
      await correr({ ahora: dia(fecha) });
    }
    expect(lotes).toHaveLength(0);
  });

  it("una semanal pausada ese lunes no se recupera el martes", async () => {
    await semanal();
    await db.query(
      "UPDATE alertas SET estado = 'pausada', pausada_hasta = $1",
      [new Date("2026-11-24T00:00:00-06:00")],
    );
    for (const fecha of ["2026-11-23", "2026-11-24", "2026-11-25"]) {
      await correr({ ahora: dia(fecha) });
    }
    expect(lotes).toHaveLength(0);
  });

  it("para en el tope, registra «tope» y atiende primero a las más antiguas", async () => {
    await alerta({ "nueva@example.com": "confirmado" }, { creada: en(-1) });
    await alerta({ "vieja@example.com": "confirmado" }, { creada: en(-50) });
    // 30 confirmaciones (su máximo) y 59 avisos: queda 1 de 90.
    await db.query(
      `INSERT INTO correo_registro (tipo, estado, en)
       SELECT CASE WHEN n <= 30 THEN 'confirmar' ELSE 'alerta' END, 'enviado', $1
       FROM generate_series(1, 89) AS n`,
      [en(-2)],
    );
    await expect(correr()).resolves.toMatchObject({ correos: 1, tope: true });
    expect(lotes.map((l) => l.correos[0]!.para)).toEqual(["vieja@example.com"]);
    expect(
      await uno(
        "SELECT count(*)::int AS n FROM correo_registro WHERE estado = 'tope'",
      ),
    ).toEqual({ n: 1 });
  });

  it("con tope para una, mañana le toca primero a la que se quedó", async () => {
    const primera = await alerta(
      { "a@example.com": "confirmado" },
      { creada: en(-50) },
    );
    await alerta({ "b@example.com": "confirmado" }, { creada: en(-1) });
    await expect(correr({ topeDiario: 1 })).resolves.toMatchObject({
      correos: 1,
      tope: true,
      sinMandar: 1,
    });
    // Como si al otro día hubiera compras nuevas también para la primera.
    await db.query("DELETE FROM alerta_envios WHERE alerta_id = $1", [primera]);
    await correr({ topeDiario: 1, ahora: en(24) });
    expect(lotes.map((l) => l.correos[0]!.para)).toEqual([
      "a@example.com",
      "b@example.com",
    ]);
  });

  it("en seco compone sin escribir nada", async () => {
    await alerta({ "a@example.com": "confirmado" });
    await expect(correr({ enSeco: true })).resolves.toMatchObject({
      correos: 1,
    });
    expect(
      await uno(
        `SELECT (SELECT count(*)::int FROM alerta_envios) AS envios,
           (SELECT count(*)::int FROM correo_registro) AS correos`,
      ),
    ).toEqual({ envios: 0, correos: 0 });
  });

  it("con soloCorreo manda solo a ese y no da la alerta por enviada", async () => {
    const id = await alerta({
      "a@example.com": "confirmado",
      "b@example.com": "confirmado",
    });
    await correr({ soloCorreo: "b@example.com" });
    expect(lotes[0]!.correos.map((c) => c.para)).toEqual(["b@example.com"]);
    expect(await enviadas(id)).toEqual([]);
    expect(
      await uno(
        "SELECT prueba_hasta, ultimo_envio_en FROM alertas WHERE id = $1",
        [id],
      ),
    ).toEqual({ prueba_hasta: null, ultimo_envio_en: null });
    // Ya tiene el de hoy: la corrida normal escribe al otro y la cierra.
    await correr();
    expect(lotes[1]!.correos.map((c) => c.para)).toEqual(["a@example.com"]);
    expect(await enviadas(id)).toEqual(recientes);
  });
});
