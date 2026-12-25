# Radar Guatecompras

Compras públicas de Guatemala para quien vende al Estado y para quien las analiza. Cada resultado cita el NOG de Guatecompras.

- **Web:** <https://radarguatecompras.com>. Compras abiertas para ofertar (`/oportunidades`) y compras adjudicadas con cifras, proveedores y compras cercanas (`/analisis`), con CSV.
- **MCP:** `radar-guatecompras-mcp` en [npm](https://www.npmjs.com/package/radar-guatecompras-mcp) y en el MCP Registry (`io.github.ottooniel/radar-guatecompras-mcp`). Le permite a tu asistente consultar las compras. Ver [packages/mcp](packages/mcp/README.md).
- **Alertas por correo:** cada mañana, las compras abiertas de tu alerta que todavía no te habíamos enviado, solo si hay. Se crean desde `/oportunidades` y se confirman por correo.

Radar es independiente y no es un sitio oficial. Los indicadores describen datos publicados; no son una acusación. Adjudicado no es pagado.

Algunos títulos y descripciones de Guatecompras traen el nombre, el número de afiliación o el DPI de un paciente. Radar los oculta en la web, el CSV, la API y el MCP, y no los indexa para la búsqueda. La regla es automática y tiene un límite conocido: solo detecta el nombre que sigue a «paciente» (también tras palabras como «pediátrico» o «adulto mayor»), «beneficiario» o «a nombre de», y el número que sigue a «afiliado», «afiliación», «DPI» o «CUI». Un dato escrito de otra forma puede quedar visible; no es una protección total. Si ves uno, abre un issue con el NOG.

## Usar el MCP

Hace falta Node.js 22. En Claude Desktop, Cursor o VS Code, agrega el servidor a la configuración:

```json
{
  "mcpServers": {
    "radar-guatecompras": {
      "command": "npx",
      "args": ["-y", "radar-guatecompras-mcp"]
    }
  }
}
```

En Claude Code: `claude mcp add radar-guatecompras -- npx -y radar-guatecompras-mcp`. En Windows, si el cliente no encuentra `npx`, usa `"command": "cmd"` con `"args": ["/c", "npx", "-y", "radar-guatecompras-mcp"]`. Las seis herramientas y sus límites están en [packages/mcp/README.md](packages/mcp/README.md).

## Cómo está armado

| Carpeta         | Qué hace                                                                                |
| --------------- | --------------------------------------------------------------------------------------- |
| `packages/etl`  | Descarga los datos abiertos OCDS cada mes, los aplana con DuckDB y los carga a Postgres |
| `packages/core` | Motor de consultas, indicadores y formato. Lo usan la web y, por la API, el MCP         |
| `apps/web`      | Next.js: las páginas y la API JSON                                                      |
| `packages/mcp`  | Servidor MCP. Solo llama a la API pública, sin base de datos ni secretos                |

El ETL corre cada día en GitHub Actions y la web está en Vercel, con Postgres en Supabase.

## Correrlo en local

Hace falta Node.js 22, pnpm 10 y Docker.

```bash
docker compose up -d
cp .env.example .env
cp apps/web/.env.example apps/web/.env.local
pnpm install
pnpm migrate
pnpm etl --desde 2026-11 --hasta 2026-11
pnpm load --desde 2026-11 --hasta 2026-11
pnpm --filter @radar-guatecompras/web dev
```

Luego abre <http://localhost:3000>. Para verificar antes de un PR: `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm build`.

El detalle de la API, el ETL, la base de datos y las pruebas está en [docs/referencia.md](docs/referencia.md). Las reglas para trabajar con agentes están en [CLAUDE.md](CLAUDE.md).

## Envío de alertas

### Cómo se dispara

El ETL (`etl.yml`) tiene dos disparadores: un [cron externo](docs/cron-externo.md) (12:17 UTC, 6:17 a. m. en Guatemala) y, de respaldo, el cron de GitHub (12:47 UTC). El segundo en llegar ve la carga de hoy y no la repite, y un disparo automático antes de las 12:00 UTC (un cron atrasado) no carga. Una corrida manual carga siempre.

`alertas.yml` corre `pnpm alertas` (GitHub no garantiza la hora de los cron):

- Al terminar bien el ETL, también si lo corriste a mano: con `ALERTAS_ENVIO=1` ese día salen las alertas. El envío es uno por alerta y por día.
  Si ese ETL no cargó (cron atrasado), no manda y termina en verde; los respaldos lo vuelven a intentar.
- De respaldo, a las 14:17 UTC (8:17 a. m. en Guatemala) y 18:17 UTC (12:17 p. m.). No repiten correos. Si GitHub corre uno pasada la medianoche UTC y antes de las 12:00, termina en verde sin mandar.

- Por cada alerta activa manda a cada destinatario confirmado las compras abiertas publicadas en los últimos 3 días (8 la semanal: el lunes y, si ese día no salió, martes o miércoles) que no le haya mandado antes. Sin compras nuevas no hay correo.
- Si Resend rechaza de forma definitiva una dirección (400 o 422 al escribirle sola), queda de baja y el resumen dice cuántas. En `correo_registro` queda «Resend rechazó la dirección».
- Un correo por alerta y por día, y repetir la corrida no repite nada. El tope diario (90) se comparte con las confirmaciones.
- La prueba de 14 días no corta nada: `prueba_hasta` se guarda con el primer correo aceptado y hoy no se lee; qué pasa al vencer es una decisión comercial pendiente.
- Si la carga de hoy no terminó bien, no manda y lo dice en el resumen del job.

Probarlo en seco (escribe los correos en `.correos/`, sin mandar ni registrar):

```bash
pnpm alertas --dry-run --fecha 2026-11-28
```

En GitHub (Settings → Secrets and variables → Actions):

| Nombre              | Tipo              | Qué es                                                                 |
| ------------------- | ----------------- | ---------------------------------------------------------------------- |
| `DATABASE_URL`      | secreto           | Session pooler (5432), la del ETL                                      |
| `RESEND_API_KEY`    | secreto           | Llave de Resend                                                        |
| `ALERTAS_SECRETO`   | secreto           | El mismo valor que en Vercel, o los enlaces no validan                 |
| `SITIO_URL`         | secreto           | Origen del sitio, `https://…`                                          |
| `ALERTAS_REMITENTE` | secreto, opcional | Remitente de los correos                                               |
| `ALERTAS_ENVIO`     | variable          | `1` enciende el envío automático; sin ella solo se puede correr a mano |

A mano: Actions → Alertas → Run workflow. Viene en seco; `solo_correo` limita el envío a un destinatario. En la web, las alertas se encienden con `ALERTAS_ABIERTAS=1` en Vercel; las páginas de respuesta, pausa y baja funcionan siempre.

### Límites por IP fuera de Vercel

Solo en Vercel se lee la IP del visitante (`x-real-ip` y `x-forwarded-for`). Fuera de Vercel no se confía en esos encabezados: todas las visitas cuentan como una sola IP y los límites por IP (crear alertas y correos de confirmación) pasan a ser globales. En un despliegue propio hay que poner un proxy de confianza o cambiar la lectura de la IP (`apps/web/lib/env.ts`, `ipDeVisitante`).

## Datos y licencia

Los datos son los datos abiertos OCDS de Guatecompras (<https://ocds.guatecompras.gt/descarga-datos>), con licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). El código es MIT, copyright (c) 2026 ottooniel. Ver [LICENSE](LICENSE).
