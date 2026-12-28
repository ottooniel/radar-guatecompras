import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { crearBaseConFixture } from "../../../test/base-fixture";
import {
  erroresDe,
  esquemaBorrador,
  esquemaCambios,
  esquemaFiltros,
  palabrasDeBusqueda,
  palabrasDeTexto,
  type BorradorValido,
  type Filtros,
} from "./alerta-borrador";
import {
  alertaDeEnlace,
  cambiarEnlaces,
  confirmarDestinatario,
  crearAlerta,
  enlaceDeAlerta,
  editarAlerta,
  enPrueba,
  enviarConfirmaciones,
  iniciarPrueba,
  leerAlerta,
  leerDestinatario,
  leerRespuestas,
  LimiteDeAbuso,
  pendientesVigentes,
  registrarRespuesta,
  vistaPrevia,
  type ContextoDeEnvio,
} from "./alertas";
import { envioArchivo, envioResend } from "./correo";
import { firmar, verificar } from "./tokens";
import {
  MODALIDADES,
  MODALIDADES_ABIERTAS,
  modalidadCorta,
} from "./modalidades";
import { buscarAbiertas, type OpcionesAbiertas } from "./oportunidades";

const databaseUrl = process.env.DATABASE_URL;
const AHORA = new Date("2026-11-24T12:00:00-06:00");
const DIA = 24 * 60 * 60 * 1000;

const filtros = (cambios: Partial<Filtros> = {}): Filtros => ({
  palabras: ["escritorios"],
  excluir: [],
  todoElPais: false,
  departamentos: ["Guatemala"],
  rubros: [],
  unidades: [],
  modalidades: [...MODALIDADES_ABIERTAS],
  ...cambios,
});

const borrador = (correos: string[]): BorradorValido =>
  esquemaBorrador.parse({ ...filtros(), frecuencia: "diaria", correos });

describe("semanal solo sin compra directa", () => {
  const [directa, cotizacion, licitacion] = MODALIDADES_ABIERTAS;
  const errores = (modalidades: string[], frecuencia = "semanal") =>
    [
      esquemaBorrador.safeParse({
        ...filtros(),
        modalidades,
        frecuencia,
        correos: ["a@example.com"],
      }),
      esquemaCambios.safeParse({
        ...filtros(),
        modalidades,
        frecuencia,
        correos: [],
        quitar: [],
      }),
    ].map((r) => (r.success ? {} : erroresDe(r.error)));

  it.each([
    ["con compra directa", [directa, cotizacion]],
    ["con todas", [...MODALIDADES_ABIERTAS]],
    ["con la lista vacía, que es todas", []],
  ])("%s falla al crear y al editar", (_, modalidades) => {
    for (const e of errores(modalidades)) {
      expect(e.frecuencia).toMatch(/^Las compras directas suelen cerrar/);
    }
  });

  it("sin compra directa pasa, y diaria siempre", () => {
    expect(errores([cotizacion, licitacion])).toEqual([{}, {}]);
    expect(errores([directa], "diaria")).toEqual([{}, {}]);
  });
});

it("solo una búsqueda en blanco puede quitar el filtro de productos", () => {
  for (const q of ["vendo", "vendemos", "ofrecemos", ",", "Vendo:"]) {
    expect(palabrasDeBusqueda(q)).toEqual([q]);
  }
  expect(palabrasDeBusqueda(null)).toEqual([]);
  expect(palabrasDeBusqueda("  ")).toEqual([]);
  expect(palabrasDeBusqueda("Vendo: cloro y jabón")).toEqual([
    "cloro",
    "jabón",
  ]);
});

describe("palabrasDeTexto", () => {
  it("corta por comas, «y» y saltos de línea, sin repetir", () => {
    expect(
      palabrasDeTexto(
        "Vendo productos de limpieza: detergente, Cloro y bolsas para basura\ncloro",
      ),
    ).toEqual([
      "productos de limpieza",
      "detergente",
      "Cloro",
      "bolsas para basura",
    ]);
  });

  it("«o», «u» y «y/o» separan alternativas, como la coma", () => {
    for (const texto of [
      "cloro o escobas",
      "cloro y/o escobas",
      "cloro, o escobas",
    ]) {
      expect(palabrasDeTexto(texto)).toEqual(["cloro", "escobas"]);
    }
    expect(palabrasDeTexto("perfil u otro producto")).toEqual([
      "perfil",
      "otro producto",
    ]);
    expect(palabrasDeTexto("cemento u hormigón")).toEqual([
      "cemento",
      "hormigón",
    ]);
    expect(palabrasDeTexto("cloro u óxido de zinc")).toEqual([
      "cloro",
      "óxido de zinc",
    ]);
    expect(palabrasDeTexto("perfil U de acero")).toEqual(["perfil U de acero"]);
  });

  it.each([
    [
      "empaque O ring de nitrilo o retenes",
      ["empaque O ring de nitrilo", "retenes"],
    ],
    ["anillo O para bomba", ["anillo O para bomba"]],
    ["anillo O en caucho", ["anillo O en caucho"]],
    ["anillo o retenes", ["anillo", "retenes"]],
    ["ANILLO O RETENES", ["ANILLO", "RETENES"]],
    ["anillo O para bomba o retenes", ["anillo O para bomba", "retenes"]],
    ["anillos o en caucho y sellos", ["anillos o en caucho", "sellos"]],
    ["anillo O con refuerzo", ["anillo O con refuerzo"]],
    ["anillo O sin recubrimiento", ["anillo O sin recubrimiento"]],
    ["anillo O y retenes", ["anillo O", "retenes"]],
    ["anillo O de caucho o retenes", ["anillo O de caucho", "retenes"]],
    ["empaque tipo O de nitrilo", ["empaque tipo O de nitrilo"]],
    ["ANILLOS O DE CAUCHO", ["ANILLOS O DE CAUCHO"]],
    ["junta o de silicona", ["junta o de silicona"]],
    ["sello O de goma o de nitrilo", ["sello O de goma", "de nitrilo"]],
    ["anillo de acero o de aluminio", ["anillo de acero", "de aluminio"]],
    ["de otro tipo o de otra marca", ["de otro tipo", "de otra marca"]],
    ["O ring de nitrilo", ["O ring de nitrilo"]],
    ["retenes, o rings de caucho", ["retenes", "o rings de caucho"]],
    ["Vendo: O   RING y retenes", ["O RING", "retenes"]],
    ["retenes u O ring", ["retenes", "O ring"]],
    ["empaque O-ring o sellos", ["empaque O-ring", "sellos"]],
    ["filtro Y strainer o malla", ["filtro Y strainer", "malla"]],
    ["seguro E clip y arandela", ["seguro E clip", "arandela"]],
    ["conexión en Y de PVC o codo", ["conexión en Y de PVC", "codo"]],
    ["empaque o ringlera de sellos", ["empaque", "ringlera de sellos"]],
    ["O ring, o retenes", ["O ring", "retenes"]],
  ])(
    "distingue designaciones técnicas y conectores en «%s»",
    (texto, esperado) => {
      expect(palabrasDeTexto(texto)).toEqual(esperado);
    },
  );

  it.each([
    "anillo O 25 mm",
    "anillos o 25MM",
    "sello O 8 milímetros",
    "anillo O 2cm",
    "empaque O 2.5 cm",
    "junta O 3 centímetros",
    "aro O 1 pulgada",
    "anillo O 2 pulgadas",
    "anillo O 1/2 pulg",
    'anillo O 3/4"',
    "anillo O 1 1/2″",
    "anillo O 25 x 3 mm",
    "anillo O 25×3mm",
    "anillo O 25 x 3 x 2 mm",
  ])(
    "conserva la medida de «%s» y separa la alternativa posterior",
    (frase) => {
      expect(palabrasDeTexto(frase)).toEqual([frase]);
      expect(palabrasDeTexto(`${frase} o retenes`)).toEqual([frase, "retenes"]);
    },
  );

  it.each(["retenes", "25 retenes", "25 mmextra", "25 modelos"])(
    "mantiene la disyunción en «anillo o %s»",
    (otra) => {
      expect(palabrasDeTexto(`anillo o ${otra}`)).toEqual(["anillo", otra]);
    },
  );

  it.each([
    "empaque tipo O para bomba",
    "ANILLOS TIPO O CON RECUBRIMIENTO",
    "junta tipo o en silicona",
    "aro tipo O industrial",
    "sellos tipo O",
  ])("reconoce la pieza antes de tipo O en «%s»", (frase) => {
    expect(palabrasDeTexto(frase)).toEqual([frase]);
    expect(palabrasDeTexto(`${frase} o retenes`)).toEqual([frase, "retenes"]);
  });

  it.each([
    "perfil U horizontal",
    "perfil u horizontal",
    "perfil U oblicuo",
    "sangre tipo o",
    "PERFIL U HORIZONTAL",
    "sangre tipo o positivo",
    "sangre O negativo",
    "SANGRE O RH POSITIVO",
    "sangre o rh negativo",
    "grupo o negativo",
    "Grupo O Rh negativo",
    "tipo o RH positivo",
    "SANGRE TIPO O POSITIVO",
  ])("conserva la especificación «%s» antes de otra alternativa", (frase) => {
    expect(palabrasDeTexto(frase)).toEqual([frase]);
    expect(palabrasDeTexto(`${frase} o plasma`)).toEqual([frase, "plasma"]);
  });

  it.each([
    "grupo sanguíneo O negativo",
    "tipo sanguíneo O positivo",
    "GRUPO SANGUINEO O RH NEGATIVO",
    "tipo sanguineo o rh positivo",
    "grupo de sangre O negativo",
    "sangre de tipo O",
    "sangre tipo O para transfusión",
    "sangre de grupo sanguíneo O para transfusión",
    "sangre grupo sanguíneo O para transfusión",
    "sangre de tipo sanguineo o para transfusión",
    "SANGRE TIPO SANGUÍNEO O PARA TRANSFUSIÓN",
    "bolsas de sangre de grupo O para transfusión",
    "bolsas de sangre de grupo sanguíneo O para transfusión",
    "grupo sanguíneo O",
    "tipo sanguíneo O",
  ])("mantiene «%s» al añadir una segunda alternativa", (frase) => {
    expect(palabrasDeTexto(frase)).toEqual([frase]);
    for (const conector of ["o", "y", "y/o"]) {
      expect(palabrasDeTexto(`${frase} ${conector} plasma`)).toEqual([
        frase,
        "plasma",
      ]);
    }
  });

  it("conserva la O del tipo o grupo sanguíneo sin perder las alternativas", () => {
    expect(palabrasDeTexto("sangre tipo O positivo o plasma")).toEqual([
      "sangre tipo O positivo",
      "plasma",
    ]);
    for (const conector of ["y", "o"]) {
      expect(palabrasDeTexto(`sangre tipo O ${conector} plasma`)).toEqual([
        "sangre tipo O",
        "plasma",
      ]);
    }
    expect(palabrasDeTexto("GRUPO O NEGATIVO")).toEqual(["GRUPO O NEGATIVO"]);
    expect(palabrasDeTexto("cloro O escobas")).toEqual(["cloro", "escobas"]);
  });

  it.each([
    ["grupo sanguíneo o factor Rh", ["grupo sanguíneo", "factor Rh"]],
    ["tipo sanguíneo o edad", ["tipo sanguíneo", "edad"]],
    ["sangre o plasma", ["sangre", "plasma"]],
    ["empaque o retenes", ["empaque", "retenes"]],
    ["otro tipo o modelo", ["otro tipo", "modelo"]],
    ["tipo o modelo", ["tipo", "modelo"]],
    ["TIPO O MODELO", ["TIPO", "MODELO"]],
    ["Tipo O Modelo", ["Tipo", "Modelo"]],
    ["grupo o Rh", ["grupo", "Rh"]],
    ["grupo o categoría", ["grupo", "categoría"]],
    ["GRUPO O CATEGORÍA", ["GRUPO", "CATEGORÍA"]],
    ["tipo O positivo", ["tipo O positivo"]],
    ["TIPO O POSITIVO", ["TIPO O POSITIVO"]],
    ["sangre tipo o y plasma", ["sangre tipo o", "plasma"]],
    ["SANGRE TIPO O Y PLASMA", ["SANGRE TIPO O", "PLASMA"]],
  ])(
    "interpreta «%s» según el contexto sin depender de mayúsculas",
    (texto, esperado) => {
      expect(palabrasDeTexto(texto)).toEqual(esperado);
    },
  );

  // Una alternativa tiene que valer sola como producto.
  it.each([
    "sangre O para transfusión",
    "grupo sanguíneo O para transfusión",
    "conector Y de cobre",
    "vitamina E en cápsulas",
    "vitamina e inyectable",
    "jeringa con o sin aguja",
    "resultado positivo o negativo",
    "tubo de 3 o 4 pulgadas",
    "tubo de 20 mm o 25 mm",
    "guantes talla S o M",
    "hepatitis B o C",
    "papel 75 u 80 gramos",
    "cobas e 801",
    "SANGRE O PARA TRANSFUSIÓN",
  ])("«%s» va entera, y la alternativa siguiente se separa", (frase) => {
    expect(palabrasDeTexto(frase)).toEqual([frase]);
    expect(palabrasDeTexto(`${frase} o retenes`)).toEqual([frase, "retenes"]);
    expect(palabrasDeTexto(`cloro y ${frase}`)).toEqual(["cloro", frase]);
  });

  it.each([
    ["1 o 2 escritorios y sillas", ["1 o 2 escritorios", "sillas"]],
    ["agua e hidratantes", ["agua", "hidratantes"]],
    ["vitaminas e ibuprofeno", ["vitaminas", "ibuprofeno"]],
    ["mesas o 25 sillas", ["mesas", "25 sillas"]],
    ["cloro, y para jardín", ["cloro", "para jardín"]],
    [
      "servicio de limpieza y de jardinería",
      ["servicio de limpieza", "de jardinería"],
    ],
    [
      "guantes para cirugía o para examen",
      ["guantes para cirugía", "para examen"],
    ],
  ])("«%s» son dos alternativas", (texto, esperado) => {
    expect(palabrasDeTexto(texto)).toEqual(esperado);
  });

  it("una cadena de «y/o» no traba el servidor", () => {
    const inicio = performance.now();
    const frases = palabrasDeTexto("y/o ".repeat(1000) + "cloro");
    expect(performance.now() - inicio).toBeLessThan(1000);
    expect(frases.at(-1)).toBe("cloro");
  });

  it("conserva las frases de la bandeja al previsualizar, crear y editar", () => {
    for (const larga of [
      "mantenimiento correctivo de equipo de aire acondicionado",
      "x".repeat(200),
    ]) {
      const palabras = palabrasDeTexto(larga);
      const datos = {
        ...filtros({ palabras }),
        frecuencia: "diaria",
        correos: ["a@example.com"],
        quitar: [],
      };
      for (const esquema of [esquemaFiltros, esquemaBorrador, esquemaCambios]) {
        expect(esquema.parse(datos).palabras).toEqual([larga]);
      }
    }
  });

  it("el aviso de símbolos dice cuál producto falla", () => {
    const motivo = (texto: string) =>
      erroresDe(
        esquemaBorrador.safeParse({
          ...filtros({ palabras: palabrasDeTexto(texto) }),
          frecuencia: "diaria",
          correos: ["a@example.com"],
        }).error!,
      ).palabras;
    const regla =
      "usa solo letras, números, espacios, comas, apóstrofos y guiones";
    expect(motivo("cloro, escobas, papel (bond)")).toBe(
      `Revisa «papel (bond)»: ${regla}`,
    );
    expect(motivo("cloro, papel bond (tamaño carta) blanco")).toBe(
      `Revisa «papel bond (tamaño carta)…»: ${regla}`,
    );
    // Larga y con símbolos: basta con el primer aviso.
    expect(
      motivo(
        "mantenimiento correctivo de equipo (aire acondicionado)".repeat(4),
      ),
    ).toMatch(/^Acorta «mantenimiento correctivo de…»/);
  });

  it("un punto entre dos números no separa; los demás sí", () => {
    expect(palabrasDeTexto("tubo 2.5 pulgadas. Cloro.escobas")).toEqual([
      "tubo 2.5 pulgadas",
      "Cloro",
      "escobas",
    ]);
  });

  it("una frase guardada con «y» o coma sigue entera al editar", () => {
    const guardadas = ["cloro", "agua y jabón", "papel, bond"];
    const texto = guardadas.join(", ");
    expect(palabrasDeTexto(texto, guardadas)).toEqual(guardadas);
    expect(palabrasDeTexto(`${texto}, escobas y trapos`, guardadas)).toEqual([
      ...guardadas,
      "escobas",
      "trapos",
    ]);
    // Si se cambia, es texto nuevo.
    expect(palabrasDeTexto("agua y jabón líquido", guardadas)).toEqual([
      "agua",
      "jabón líquido",
    ]);
    expect(palabrasDeTexto("cloro", guardadas)).toEqual(["cloro"]);
  });
});

describe.skipIf(databaseUrl === undefined)("alertas", () => {
  let db: Pool;
  let correos = "";

  beforeAll(async () => {
    const url = await crearBaseConFixture(databaseUrl!, "radar_alertas_test");
    db = new Pool({ connectionString: url });
    correos = await mkdtemp(join(tmpdir(), "radar-correos-"));
    vi.spyOn(console, "info").mockImplementation(() => undefined);
  }, 120_000);

  afterAll(async () => {
    await db?.end();
    await rm(correos, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  const contexto = (
    cambios: Partial<ContextoDeEnvio> = {},
  ): ContextoDeEnvio => ({
    enviar: envioArchivo(correos),
    enlace: (id) => `https://radar.example/alertas/confirmar?t=${id}`,
    topeDiario: 1000,
    topeConfirmaciones: 1000,
    ahora: AHORA,
    ...cambios,
  });

  const enviarConfirmacion = async (
    base: Pool,
    alerta: Parameters<typeof enviarConfirmaciones>[1],
    destinatario: Parameters<typeof enviarConfirmaciones>[2][number],
    ctx: ContextoDeEnvio,
  ) =>
    (await enviarConfirmaciones(base, alerta, [destinatario], ctx))[0]!
      .resultado;

  const nogs = async (opciones: Partial<OpcionesAbiertas>) =>
    (
      await buscarAbiertas(db, {
        ahora: AHORA,
        pagina: 1,
        limit: 100,
        ...opciones,
      })
    ).compras
      .map((c) => c.nog)
      .sort();

  it("la bandeja filtra por rubro y por unidad; vacío no cambia nada", async () => {
    expect(
      await nogs({ rubros: ["Limpieza, fumigación y artículos afines"] }),
    ).toEqual(["25454005", "30640318"]);
    expect(await nogs({ unidades: ["212-4"] })).toEqual([
      "29948258",
      "29956382",
    ]);
    expect(await nogs({ rubros: [], unidades: [] })).toEqual(await nogs({}));
  });

  const vista = (cambios: Partial<Filtros>) =>
    vistaPrevia(db, filtros(cambios), AHORA);
  const ejemplos = async (cambios: Partial<Filtros>) =>
    (await vista(cambios)).ejemplos.map((e) => e.nog).sort();

  it("la vista previa usa los filtros de la alerta sobre 30 días", async () => {
    // El fixture no trae ninguna compra de «cloro».
    expect((await vista({ palabras: ["cloro"] })).total).toBe(0);
    expect((await vista({})).total).toBe(3);
    expect(await ejemplos({})).toEqual(["31835724", "31932517", "31932584"]);
    expect(await ejemplos({ palabras: ["limpieza"] })).toEqual(["30640318"]);

    const mantenimiento = { palabras: ["mantenimiento"] };
    expect((await vista(mantenimiento)).total).toBe(23);
    // 25454005 es «mantenimiento correctivo de techos».
    expect((await vista({ ...mantenimiento, excluir: ["techos"] })).total).toBe(
      22,
    );
    expect(
      await ejemplos({
        ...mantenimiento,
        rubros: ["Limpieza, fumigación y artículos afines"],
      }),
    ).toEqual(["25454005"]);
    const porUnidad = await vista({ ...mantenimiento, unidades: ["13-2"] });
    expect(porUnidad.total).toBe(20);
    expect(porUnidad.rubro).toBe("Otros tipos de bienes o servicios");
  });

  it("los ejemplos: primero los de la palabra en el título, luego por fecha", async () => {
    const { ejemplos: vistos, total } = await vista({
      palabras: ["mantenimiento"],
      todoElPais: true,
      departamentos: [],
    });
    const { rows } = await db.query<{ nog: string; en_titulo: boolean }>(
      `SELECT nog::text AS nog,
         to_tsvector('spanish', unaccent(coalesce(title, '')))
           @@ plainto_tsquery('spanish', 'mantenimiento') AS en_titulo
       FROM tenders
       WHERE search @@ plainto_tsquery('spanish', 'mantenimiento')
         AND tipo_numero = 'NOG'
         AND method_detail ILIKE ANY ($1::text[])
         AND date_published BETWEEN $2::timestamptz - interval '30 days' AND $2
       ORDER BY en_titulo DESC, date_published DESC, tenders.nog DESC`,
      [[...MODALIDADES_ABIERTAS], AHORA],
    );
    expect(total).toBe(rows.length);
    // Hay de las dos clases: el orden se nota.
    expect(new Set(rows.map((r) => r.en_titulo)).size).toBe(2);
    expect(vistos.map((e) => e.nog)).toEqual(
      rows.slice(0, 3).map((r) => r.nog),
    );
  });

  it("la vista previa y sus ejemplos usan solo las modalidades marcadas", async () => {
    const amplia = {
      palabras: ["mantenimiento", "mejoramiento", "compra", "medicamento"],
      todoElPais: true,
      departamentos: [],
    };
    const [directa, cotizacion, licitacion] = MODALIDADES_ABIERTAS;
    let suma = 0;
    for (const modalidad of [directa, cotizacion, licitacion]) {
      const v = await vista({ ...amplia, modalidades: [modalidad] });
      const corta = MODALIDADES.find((m) => m.patron === modalidad)!.corto;
      expect(v.ejemplos.length).toBeGreaterThan(0);
      for (const e of v.ejemplos) {
        expect(modalidadCorta(e.modalidad)).toBe(corta);
      }
      suma += v.total;
    }
    expect(suma).toBe((await vista(amplia)).total);
  });

  it("todo el país con palabras amplias pasa de 60", async () => {
    const amplia = await vista({
      palabras: [
        "compra",
        "adquisicion",
        "contratacion",
        "servicio",
        "mantenimiento",
        "construccion",
        "mejoramiento",
        "equipo",
        "material",
        "medicamento",
      ],
      todoElPais: true,
      departamentos: [],
    });
    expect(amplia.total).toBeGreaterThan(60);
  });

  it("el nombre, que va en el asunto del correo, abrevia las frases largas", async () => {
    const larga = "mantenimiento correctivo de equipo de aire acondicionado";
    const { id } = await crearAlerta(
      db,
      esquemaBorrador.parse({
        ...filtros({ palabras: ["cloro", larga] }),
        frecuencia: "diaria",
        correos: ["frase-larga@example.com"],
      }),
      new Date(),
    );
    expect(await leerAlerta(db, id)).toMatchObject({
      nombre: "cloro, mantenimiento correctivo de equipo de ai…",
      palabras: ["cloro", larga],
    });
  });

  it("crear con 2 correos, confirmar uno y activar", async () => {
    const creada = await crearAlerta(
      db,
      borrador([" Uno@Example.com ", "dos@example.com"]),
      AHORA,
    );
    const alerta = await leerAlerta(db, creada.id);
    expect(alerta?.estado).toBe("pendiente");
    expect(alerta?.departamentos).toEqual(["Guatemala"]);
    expect(alerta?.modalidades).toEqual([]);
    expect(alerta?.destinatarios.map((d) => [d.email, d.estado])).toEqual([
      ["dos@example.com", "pendiente"],
      ["uno@example.com", "pendiente"],
    ]);

    const envios = await enviarConfirmaciones(
      db,
      alerta!,
      creada.destinatarios,
      contexto(),
    );
    expect(envios.map((e) => e.resultado)).toEqual(["enviado", "enviado"]);
    const archivos = await readdir(correos);
    for (const { id } of creada.destinatarios) {
      const archivo = archivos.find((a) => a.includes(id))!;
      expect(await readFile(join(correos, archivo), "utf8")).toContain(
        `href="https://radar.example/alertas/confirmar?t=${id}"`,
      );
    }

    const [primero, segundo] = creada.destinatarios;
    expect(await confirmarDestinatario(db, primero!.id, AHORA)).toEqual({
      alertaId: creada.id,
      creador: true,
    });
    expect(await confirmarDestinatario(db, primero!.id, AHORA)).toBe(
      "ya-confirmado",
    );
    // Confirmar activa, pero la prueba espera al primer correo de alerta.
    const confirmada = (await leerAlerta(db, creada.id))!;
    expect(confirmada.estado).toBe("activa");
    expect(confirmada.pruebaHasta).toBeNull();
    expect(enPrueba(confirmada, AHORA)).toBe(false);

    await iniciarPrueba(db, creada.id, AHORA);
    const activa = (await leerAlerta(db, creada.id))!;
    expect(activa.pruebaHasta?.getTime()).toBe(AHORA.getTime() + 14 * DIA);
    expect(activa.destinatarios.find((d) => d.id === segundo!.id)?.estado).toBe(
      "pendiente",
    );
    expect(enPrueba(activa, AHORA)).toBe(true);
    expect(enPrueba(activa, new Date(AHORA.getTime() + 14 * DIA))).toBe(false);
    expect(enPrueba({ ...activa, plan: "pago" }, AHORA)).toBe(false);

    // Ni otro envío ni otra confirmación la corren.
    const despues = new Date(AHORA.getTime() + DIA);
    await iniciarPrueba(db, creada.id, despues);
    expect(await confirmarDestinatario(db, segundo!.id, despues)).toEqual({
      alertaId: creada.id,
      creador: false,
    });
    expect((await leerAlerta(db, creada.id))?.pruebaHasta).toEqual(
      activa.pruebaHasta,
    );

    // Quitar es dar de baja, y quien está de baja no se reactiva solo.
    const nuevos = await editarAlerta(
      db,
      creada.id,
      esquemaCambios.parse({
        ...filtros({
          palabras: ["sillas"],
          modalidades: ["Cotización%"],
        }),
        frecuencia: "semanal",
        correos: ["tres@example.com"],
        quitar: [primero!.id],
      }),
      AHORA,
    );
    expect(nuevos.map((d) => d.email)).toEqual(["tres@example.com"]);
    const editada = (await leerAlerta(db, creada.id))!;
    expect(editada.palabras).toEqual(["sillas"]);
    expect(editada.destinatarios).toHaveLength(2);
    expect(await confirmarDestinatario(db, primero!.id, AHORA)).toBeNull();

    await registrarRespuesta(db, creada.id, "31835724", "si");
    await registrarRespuesta(db, creada.id, "31835724", "no");
    expect(await leerRespuestas(db, creada.id, ["31835724"])).toEqual({
      "31835724": "no",
    });
    // La de un destinatario va aparte y no pisa la de la bandeja.
    await registrarRespuesta(db, creada.id, "31835724", "si", segundo!.id);
    expect(
      await leerRespuestas(db, creada.id, ["31835724"], segundo!.id),
    ).toEqual({ "31835724": "si" });
    expect(await leerRespuestas(db, creada.id, ["31835724"])).toEqual({
      "31835724": "no",
    });

    // Volver a agregar a quien está de baja no lo reactiva.
    await expect(
      editarAlerta(
        db,
        creada.id,
        esquemaCambios.parse({
          ...filtros(),
          frecuencia: "diaria",
          correos: ["uno@example.com"],
          quitar: [],
        }),
        AHORA,
      ),
    ).rejects.toThrow("Uno de los correos no se puede agregar");
    expect((await leerAlerta(db, creada.id))?.destinatarios).toHaveLength(2);

    expect(await leerAlerta(db, "no-es-uuid")).toBeNull();
    expect(await leerDestinatario(db, "1; DROP")).toBeNull();
    expect(await confirmarDestinatario(db, "x", AHORA)).toBeNull();
  });

  it("los enlaces mueren al cambiar la versión o al vencer", async () => {
    const SECRETO = "secreto-de-prueba-de-mas-de-32-caracteres";
    const creada = await crearAlerta(
      db,
      borrador(["enlaces@example.com", "otro-enlace@example.com"]),
      AHORA,
    );
    const abrir = (token: string, proposito: "ver" | "editar", ahora = AHORA) =>
      alertaDeEnlace(db, SECRETO, token, proposito, ahora);
    const hoy = async () => (await leerAlerta(db, creada.id))!;
    const ver = enlaceDeAlerta(SECRETO, "ver", await hoy(), AHORA);
    const editar = enlaceDeAlerta(SECRETO, "editar", await hoy(), AHORA);
    const baja = firmar(SECRETO, "baja", creada.destinatarios[0]!.id, AHORA);
    expect((await abrir(editar, "editar"))?.id).toBe(creada.id);
    expect(
      await abrir(editar, "editar", new Date(AHORA.getTime() + 31 * DIA)),
    ).toBeNull();
    expect(
      await abrir(ver, "ver", new Date(AHORA.getTime() + 365 * DIA)),
    ).not.toBeNull();

    await cambiarEnlaces(db, creada.id);
    expect(await abrir(ver, "ver")).toBeNull();
    expect(await abrir(editar, "editar")).toBeNull();

    // Quitar un destinatario también sube la versión.
    const antes = await hoy();
    await editarAlerta(
      db,
      creada.id,
      esquemaCambios.parse({
        ...filtros(),
        frecuencia: "diaria",
        correos: [],
        quitar: [creada.destinatarios[1]!.id],
      }),
      AHORA,
    );
    expect((await hoy()).enlacesVersion).toBe(antes.enlacesVersion + 1);
    expect(
      await abrir(enlaceDeAlerta(SECRETO, "ver", antes, AHORA), "ver"),
    ).toBeNull();

    // La baja no depende de la versión ni vence.
    expect(
      verificar(SECRETO, baja, "baja", new Date(AHORA.getTime() + 999 * DIA))
        ?.id,
    ).toBe(creada.destinatarios[0]!.id);
  });

  it("limita las alertas pendientes y las creaciones por hora", async () => {
    const crear = (correo: string, ahora = AHORA) =>
      crearAlerta(db, borrador([correo]), ahora);
    for (let i = 0; i < 3; i += 1) {
      await crear("pendientes@example.com");
    }
    await expect(crear("pendientes@example.com")).rejects.toThrow(
      LimiteDeAbuso,
    );

    for (let i = 0; i < 5; i += 1) {
      const { destinatarios } = await crear("horas@example.com");
      await confirmarDestinatario(db, destinatarios[0]!.id, AHORA);
    }
    await expect(crear("horas@example.com")).rejects.toThrow(LimiteDeAbuso);
    await expect(
      crear(
        "horas@example.com",
        new Date(AHORA.getTime() + 2 * 60 * 60 * 1000),
      ),
    ).resolves.toBeDefined();
  });

  it("3 creaciones por IP por hora y 10 por día", async () => {
    let n = 0;
    const crear = (horas: number) =>
      crearAlerta(
        db,
        borrador([`ip-${(n += 1)}@example.com`]),
        new Date(AHORA.getTime() + horas * 3_600_000),
        "huella-de-una-ip",
      );
    for (const hora of [0, 0, 0]) {
      await crear(hora);
    }
    await expect(crear(0)).rejects.toThrow(LimiteDeAbuso);
    for (const hora of [2, 2, 2, 4, 4, 4, 6]) {
      await crear(hora);
    }
    await expect(crear(8)).rejects.toThrow(LimiteDeAbuso);
    await expect(crear(31)).resolves.toBeDefined();
  });

  it("10 confirmaciones por IP al día, con aviso neutro", async () => {
    const enviar = contexto({ ahora: AHORA });
    const crear = (i: number, ipHash: string) =>
      crearAlerta(
        db,
        borrador([0, 1, 2, 3, 4].map((n) => `cupo-ip-${i}-${n}@example.com`)),
        new Date(AHORA.getTime() + i * 2 * 3_600_000),
        ipHash,
      );
    for (const i of [0, 1]) {
      const creada = await crear(i, "ip-con-cupo");
      const alerta = (await leerAlerta(db, creada.id))!;
      await enviarConfirmaciones(db, alerta, creada.destinatarios, enviar);
    }
    await expect(crear(2, "ip-con-cupo")).rejects.toThrow(
      "Hay demasiadas solicitudes desde tu conexión. Inténtalo más tarde.",
    );
    // Reenviar tampoco pasa del cupo.
    const { rows } = await db.query<{ id: string; alerta: string }>(
      `SELECT d.id, d.alerta_id AS alerta FROM alerta_destinatarios d
       WHERE d.email = 'cupo-ip-0-0@example.com'`,
    );
    const alerta = (await leerAlerta(db, rows[0]!.alerta))!;
    await expect(
      enviarConfirmacion(
        db,
        alerta,
        alerta.destinatarios.find((d) => d.id === rows[0]!.id)!,
        contexto({ ahora: new Date(AHORA.getTime() + 3 * 3_600_000) }),
      ),
    ).resolves.toBe("tope");
  });

  it("lo pendiente de más de 48 h no bloquea ni recibe reenvíos", async () => {
    const correo = "viejas@example.com";
    let ultima = "";
    for (let i = 0; i < 3; i += 1) {
      ultima = (await crearAlerta(db, borrador([correo]), AHORA)).id;
    }
    const despues = new Date(AHORA.getTime() + 49 * 3_600_000);
    expect(await pendientesVigentes(db, ultima, AHORA)).toHaveLength(1);
    expect(await pendientesVigentes(db, ultima, despues)).toEqual([]);
    await expect(
      crearAlerta(db, borrador([correo]), despues),
    ).resolves.toBeDefined();
  });

  it("dos creaciones a la vez no se saltan el límite", async () => {
    const intentos = await Promise.allSettled(
      Array.from({ length: 6 }, () =>
        crearAlerta(db, borrador(["carrera@example.com"]), AHORA),
      ),
    );
    expect(intentos.filter((i) => i.status === "fulfilled")).toHaveLength(3);
  });

  it("reenviar espera 60 s y hay máximo 5 confirmaciones al día", async () => {
    const creada = await crearAlerta(
      db,
      borrador(["reenvio@example.com"]),
      AHORA,
    );
    const alerta = (await leerAlerta(db, creada.id))!;
    const enviar = (segundos: number) =>
      enviarConfirmacion(
        db,
        alerta,
        creada.destinatarios[0]!,
        contexto({ ahora: new Date(AHORA.getTime() + segundos * 1000) }),
      );
    expect(await enviar(0)).toBe("enviado");
    expect(await enviar(59)).toBe("espera");
    for (const segundos of [61, 122, 183, 244]) {
      expect(await enviar(segundos)).toBe("enviado");
    }
    expect(await enviar(305)).toBe("tope");
  });

  const otraPendiente = async (correo: string) => {
    const creada = await crearAlerta(db, borrador([correo]), AHORA);
    return {
      alerta: (await leerAlerta(db, creada.id))!,
      destinatario: creada.destinatarios[0]!,
    };
  };
  const registro = async (id: string) =>
    (
      await db.query(
        "SELECT estado, proveedor_id, detalle FROM correo_registro WHERE destinatario_id = $1 ORDER BY en",
        [id],
      )
    ).rows;
  // Lejos de los envíos de las pruebas anteriores.
  const OTRO_DIA = new Date(AHORA.getTime() + 10 * DIA);

  const resend = (
    pedir: typeof fetch,
    cambios: Partial<Parameters<typeof envioResend>[0]> = {},
  ) =>
    envioResend({
      llave: "re_llave",
      remitente: "Radar <alertas@radar.example>",
      pedir,
      esperar: async () => undefined,
      ...cambios,
    });

  it("con Resend: un solo lote, y reintento tras un 429", async () => {
    const pedir = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response("", { status: 429, headers: { "retry-after": "2" } }),
      )
      .mockResolvedValueOnce(
        Response.json({ data: [{ id: "re_1" }, { id: "re_2" }] }),
      );
    const esperar = vi.fn(async () => undefined);
    const creada = await crearAlerta(
      db,
      borrador(["lote-1@example.com", "lote-2@example.com"]),
      AHORA,
    );
    const alerta = (await leerAlerta(db, creada.id))!;
    const envios = await enviarConfirmaciones(
      db,
      alerta,
      creada.destinatarios,
      contexto({ enviar: resend(pedir, { esperar }), ahora: OTRO_DIA }),
    );
    expect(envios.map((e) => e.resultado)).toEqual(["enviado", "enviado"]);

    expect(pedir).toHaveBeenCalledTimes(2);
    expect(esperar).toHaveBeenCalledWith(2000);
    const [url, init] = pedir.mock.calls[1]!;
    expect(url).toBe("https://api.resend.com/emails/batch");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toMatchObject({
      Authorization: "Bearer re_llave",
      "Content-Type": "application/json",
      "Idempotency-Key": expect.stringMatching(/^lote-[0-9a-f]{64}$/),
    });
    expect(init?.headers).toEqual(pedir.mock.calls[0]![1]?.headers);
    const cuerpo = JSON.parse(String(init?.body));
    expect(cuerpo).toHaveLength(2);
    expect(cuerpo[0]).toMatchObject({
      from: "Radar <alertas@radar.example>",
      to: [creada.destinatarios[0]!.email],
      subject: "Confirma tu alerta de Radar Guatecompras",
    });
    expect(cuerpo[0].text).toContain(
      `https://radar.example/alertas/confirmar?t=${creada.destinatarios[0]!.id}`,
    );
    expect(cuerpo[0].html).not.toContain("<img");
    for (const [i, { id }] of creada.destinatarios.entries()) {
      expect(await registro(id)).toEqual([
        { estado: "enviado", proveedor_id: `re_${i + 1}`, detalle: null },
      ]);
    }
  });

  it("2 intentos como máximo; queda fallido y la alerta sigue", async () => {
    const pedir = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => new Response("", { status: 500 }));
    const { alerta, destinatario } = await otraPendiente("falla@example.com");
    expect(
      await enviarConfirmacion(
        db,
        alerta,
        destinatario,
        contexto({ enviar: resend(pedir), ahora: OTRO_DIA }),
      ),
    ).toBe("fallido");
    expect(pedir).toHaveBeenCalledTimes(2);
    expect(await registro(destinatario.id)).toEqual([
      {
        estado: "fallido",
        proveedor_id: null,
        detalle: "Resend respondió 500",
      },
    ]);
    expect(await leerAlerta(db, alerta.id)).not.toBeNull();
  });

  it("no pasa de 15 s: no reintenta lo que no cabe", async () => {
    const correo = {
      para: "a@example.com",
      asunto: "a",
      html: "a",
      texto: "a",
      referencia: "r",
    };
    let t = 0;
    const tarda = (ms: number, respuesta: () => Response) =>
      vi.fn<typeof fetch>().mockImplementation(async () => {
        t += ms;
        return respuesta();
      });
    const esperar = vi.fn(async (ms: number) => void (t += ms));
    const reloj = () => t;

    const retryLargo = tarda(
      100,
      () => new Response("", { status: 429, headers: { "retry-after": "60" } }),
    );
    await resend(retryLargo, { esperar, reloj })([correo]);
    expect(retryLargo).toHaveBeenCalledTimes(1);
    expect(esperar).not.toHaveBeenCalled();

    t = 0;
    const corte = vi.spyOn(AbortSignal, "timeout");
    const lento = tarda(8000, () => new Response("", { status: 500 }));
    expect(await resend(lento, { esperar, reloj })([correo])).toEqual([
      { estado: "fallido", detalle: "Resend respondió 500", codigo: 500 },
    ]);
    // El segundo intento solo tiene lo que queda.
    expect(corte.mock.calls.map((c) => c[0])).toEqual([8000, 6500]);
    corte.mockRestore();
  });

  it("una reserva colgada de más de 5 minutos libera su cupo", async () => {
    const dia = new Date(AHORA.getTime() + 40 * DIA);
    const colgada = await otraPendiente("colgada@example.com");
    const nueva = await otraPendiente("despues@example.com");
    await db.query(
      `INSERT INTO correo_registro (tipo, destinatario_id, estado, detalle, en)
       VALUES ('confirmar', $1, 'fallido', 'enviando', $2)`,
      [colgada.destinatario.id, dia],
    );
    const tras = (minutos: number) =>
      enviarConfirmacion(
        db,
        nueva.alerta,
        nueva.destinatario,
        contexto({
          topeConfirmaciones: 1,
          ahora: new Date(dia.getTime() + minutos * 60_000),
        }),
      );
    expect(await tras(1)).toBe("tope");
    expect(await tras(6)).toBe("enviado");
  });

  it("las confirmaciones tienen su propio cupo dentro del diario", async () => {
    const dia = new Date(AHORA.getTime() + 50 * DIA);
    const envios = [];
    for (const correo of ["cupo-1@example.com", "cupo-2@example.com"]) {
      const { alerta, destinatario } = await otraPendiente(correo);
      envios.push(
        await enviarConfirmacion(
          db,
          alerta,
          destinatario,
          contexto({ topeDiario: 90, topeConfirmaciones: 1, ahora: dia }),
        ),
      );
    }
    expect(envios).toEqual(["enviado", "tope"]);
  });

  it("el correo lleva las 3 primeras palabras y el lugar, en 120 como máximo", async () => {
    const { alerta, destinatario } = await otraPendiente("corto@example.com");
    const enviados: string[] = [];
    await enviarConfirmacion(
      db,
      {
        ...alerta,
        palabras: ["uno", "dos", "tres", "cuatro"],
        departamentos: Array.from({ length: 12 }, () => "Huehuetenango"),
      },
      destinatario,
      contexto({
        ahora: new Date(AHORA.getTime() + 30 * DIA),
        enviar: async (correos) =>
          correos.map(({ texto }) => {
            enviados.push(/Alerta: (.*)/.exec(texto)![1]!);
            return { estado: "archivo", id: null };
          }),
      }),
    );
    expect(enviados[0]).toMatch(/^uno, dos, tres · Huehuetenango/);
    expect(enviados[0]).not.toContain("cuatro");
    expect(enviados[0]!.length).toBeLessThanOrEqual(120);
  });

  it("con el tope diario alcanzado no llama a fetch", async () => {
    const pedir = vi.fn<typeof fetch>();
    const enviar = envioResend({ llave: "k", remitente: "r", pedir });
    const { alerta, destinatario } = await otraPendiente("tope@example.com");
    expect(
      await enviarConfirmacion(
        db,
        alerta,
        destinatario,
        contexto({ enviar, topeDiario: 0 }),
      ),
    ).toBe("tope");
    expect(pedir).not.toHaveBeenCalled();
    expect(await registro(destinatario.id)).toMatchObject([{ estado: "tope" }]);
  });
});
