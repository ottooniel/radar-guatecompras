import { existsSync } from "node:fs";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strToU8, zipSync } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  descargarSha,
  descargarZip,
  extraerJsonDelZip,
  urlOcds,
} from "./descarga.js";
import { parsearMes } from "./meses.js";

it("arma la URL del mes sin cero a la izquierda", () => {
  const mes = parsearMes("2026-09");

  expect(urlOcds("sha", mes)).toBe(
    "https://ocds.guatecompras.gt/file/sha/2026/9",
  );
  expect(urlOcds("json", mes)).toBe(
    "https://ocds.guatecompras.gt/file/json/2026/9",
  );
});

it.skipIf(process.env.RUN_LIVE !== "1")(
  "el SHA real de noviembre 2026 tiene 64 hexadecimales",
  async () => {
    const sha = await descargarSha(parsearMes("2026-11"));

    expect(sha).toMatch(/^[0-9a-f]{64}$/);
  },
);

const MES = parsearMes("2026-11");

async function dirTemporal(): Promise<string> {
  return mkdtemp(join(tmpdir(), "descarga-"));
}

/** Cambia el tamaño sin comprimir declarado (encabezado local y central). */
function declararTamano(zip: Uint8Array, bytes: number): Uint8Array {
  const copia = zip.slice();
  const vista = new DataView(copia.buffer);
  for (let i = 0; i + 4 <= copia.length; i += 1) {
    const firma = vista.getUint32(i, true);
    if (firma === 0x04034b50) {
      vista.setUint32(i + 22, bytes, true);
    } else if (firma === 0x02014b50) {
      vista.setUint32(i + 24, bytes, true);
    }
  }
  return copia;
}

describe("descargarZip con tope", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("baja un ZIP normal", async () => {
    const fetch = vi.fn(async () => new Response(new Uint8Array(500)));
    vi.stubGlobal("fetch", fetch);
    const destino = join(await dirTemporal(), "mes.zip");

    await descargarZip(MES, destino, 1000);

    expect((await readFile(destino)).byteLength).toBe(500);
  });

  it("rechaza sin bajar si el content-length pasa el tope", async () => {
    const fetch = vi.fn(
      async () =>
        new Response(new Uint8Array(10), {
          headers: { "content-length": "5000" },
        }),
    );
    vi.stubGlobal("fetch", fetch);
    const destino = join(await dirTemporal(), "mes.zip");

    await expect(descargarZip(MES, destino, 1000)).rejects.toThrow(
      /declara 5000 bytes y el tope es 1000/,
    );
    expect(existsSync(destino)).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("corta si llegan más bytes que el tope aunque el content-length diga poco", async () => {
    const fetch = vi.fn(
      async () =>
        new Response(new Uint8Array(5000), {
          headers: { "content-length": "10" },
        }),
    );
    vi.stubGlobal("fetch", fetch);
    const destino = join(await dirTemporal(), "mes.zip");

    await expect(descargarZip(MES, destino, 1000)).rejects.toThrow(
      /pasa el tope de 1000 bytes/,
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("extraerJsonDelZip con tope", () => {
  const json = strToU8(JSON.stringify({ records: Array(200).fill("a") }));

  async function zipEnDisco(zip: Uint8Array): Promise<string> {
    const ruta = join(await dirTemporal(), "mes.zip");
    await writeFile(ruta, zip);
    return ruta;
  }

  it("extrae un ZIP normal", async () => {
    const ruta = await zipEnDisco(zipSync({ "mes.json": json }));
    const destino = `${ruta}.json`;

    await extraerJsonDelZip(ruta, destino, 10_000);

    expect(new Uint8Array(await readFile(destino))).toEqual(json);
  });

  it("rechaza antes de descomprimir si el JSON declarado pasa el tope", async () => {
    const ruta = await zipEnDisco(zipSync({ "mes.json": json }));
    const destino = `${ruta}.json`;

    await expect(extraerJsonDelZip(ruta, destino, 100)).rejects.toThrow(
      /declara \d+ bytes y el tope es 100/,
    );
    expect(existsSync(destino)).toBe(false);
  });

  it("corta la descompresión si declara poco y descomprime más (bomba)", async () => {
    const bomba = strToU8("x".repeat(2_000_000));
    const zip = declararTamano(zipSync({ "mes.json": bomba }), 50);
    const ruta = await zipEnDisco(zip);

    await expect(
      extraerJsonDelZip(ruta, `${ruta}.json`, 100_000),
    ).rejects.toThrow(/pasa el tope de 100000 bytes al descomprimir/);
  });

  it("rechaza un ZIP con dos JSON", async () => {
    const ruta = await zipEnDisco(zipSync({ "a.json": json, "b.json": json }));

    await expect(
      extraerJsonDelZip(ruta, `${ruta}.json`, 10_000),
    ).rejects.toThrow("El ZIP debe traer un solo JSON y trajo 2");
  });
});
