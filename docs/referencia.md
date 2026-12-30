# Referencia técnica

Detalle de la web, la API, el ETL, la base de datos y las pruebas. Lo esencial está en el [README](../README.md).

## Skill para agentes (Claude Code, Cursor, etc.)

El repo usa el skill `modern-web-guidance` de Google Chrome. Los archivos no se versionan (`.agents/` y `.claude/skills/` están en `.gitignore`); solo `skills-lock.json`, que fija la versión. En una máquina nueva o en una sesión en la nube, restáuralo antes de empezar:

```bash
npx skills experimental_install
```

El comando es experimental y pide Node 22.20 o superior. Para revisar el código con el skill: `npx modern-web-guidance@latest legacy-scan .`.

## Motor (`packages/core`)

La búsqueda, la ficha, los indicadores, los filtros y el formato de títulos y montos viven en `packages/core`. Son funciones que reciben un `Pool` de `pg` y no dependen de Next, así que la web y el envío de alertas usan el mismo motor. El servidor MCP no importa el motor: llama a la API pública. La web los importa por ruta: `@radar-guatecompras/core/consultas`, `/oportunidades`, `/parametros`, `/titulo`, `/formato`, `/indicadores`, `/modalidades`, `/busqueda-guardada`, `/tablero-analisis` y `/conexion`.

«Qué esperar» y el monto típico de la bandeja comparan con compras adjudicadas con la misma descripción en todo el país: un solo producto, la misma descripción normalizada (`claveProductoSql`, indexada en la `0015`) y la misma modalidad. Con menos de 5, o si la compra trae varios productos, comparan por unidad y rubro. `base` dice cuál se usó; nunca se mezclan. La web lo pide con `porProducto: true`; la API y el MCP siguen por unidad y rubro.

«Suele recibir pocas ofertas» es un conteo aparte (`pocasOfertas`), con la misma clave de producto y la misma modalidad en todo el país. Cuenta las compras de un solo producto ya terminadas: Adjudicado, No adjudicado y Desierto (este, siempre como ninguna oferta). No entran las que siguen en Evaluación, las prescindidas, las adjudicadas con 0 ofertas o sin el dato (0 ahí es que no se publicó) ni las no adjudicadas sin el dato.

- Umbrales, en `estimacion.ts`: 10 o más terminadas (`MINIMO_TERMINADAS`) y 80 % o más con una oferta o ninguna (`PORCENTAJE_POCAS_OFERTAS`). Por debajo no se muestra nada.
- Dónde: solo en compras abiertas, en el detalle (con el conteo) y en la fila de la bandeja (solo la etiqueta). Una fila de «casi iguales» no la lleva, porque junta varias compras. No va en la API, el MCP, el correo, los filtros ni el orden.
- Límites: en compra directa, una oferta es lo normal. El conteo solo cubre los meses cargados, y la misma descripción puede ser otra dosis u otro modelo. No dice la causa (pueden ser pocos vendedores o lo que piden las bases, que Radar no lee) ni cuántas ofertas llegarán.

## Web

La interfaz está en `apps/web` y llama al motor de `packages/core`. Next.js no lee el `.env` de la raíz: usa `apps/web/.env.local`.

```bash
cp apps/web/.env.example apps/web/.env.local
pnpm --filter @radar-guatecompras/web dev
```

En local la cadena es la de docker compose, `postgres://radar:radar@localhost:5432/radar`. Antes de abrir la web, migra y carga al menos un mes (`pnpm migrate`, `pnpm etl`, `pnpm load`). Abre <http://localhost:3000>.

| Ruta                         | Qué es                                                                                                                                             |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                          | Inicio: buscador, un concurso de ejemplo, cifras y tres formas de usar Radar. `#proveedores`, `#analistas` y `#mcp` abren cada pestaña. Indexable. |
| `/oportunidades`             | Bandeja de compras abiertas.                                                                                                                       |
| `/oportunidades/[nog]`       | Detalle de una compra. `#compras`, `#ofertas` y `#datos` abren cada pestaña.                                                                       |
| `/oportunidades/alerta`      | Crear una alerta por correo.                                                                                                                       |
| `/analisis`                  | Tablero de Análisis. `/analisis?tablero=` filtra por modalidad.                                                                                    |
| `/analisis?pestana=procesos` | Explorar vacío: cifras, histograma y tabla con filtros.                                                                                            |
| `/analisis/proceso/[nog]`    | Ficha de un proceso en Análisis.                                                                                                                   |
| `/analisis/csv`              | CSV de Explorar (ver abajo).                                                                                                                       |
| `/analisis/tablero/csv`      | CSV del tablero: `bloque=meses`, `entidades`, `modalidades`, `ofertas` o `unidades`.                                                               |
| `/privacidad`                | Privacidad. Índice lateral en escritorio; en celular, los documentos arriba y las secciones en un `details`.                                       |
| `/terminos`                  | Términos de uso, con el mismo marco que Privacidad.                                                                                                |

Todo menos `/` va con `noindex` hasta el lanzamiento.

Sin JavaScript:

- Inicio muestra el buscador y los textos. La tarjeta, la banda y las cifras de las pestañas llegan después y, sin JavaScript, no reemplazan su lugar.
- Una dirección que no existe (`/no-existe`) se ve completa: «No encontramos esta página», con enlaces a Oportunidades e Inicio.
- El detalle del concurso, en una carga directa, llega completo, con las tres pestañas.
- El tablero de `/analisis` muestra el buscador y «Esta página necesita JavaScript.».
- La bandeja y la ficha del proceso usan `loading.tsx` (esqueleto al instante en red lenta). Explorar usa el esqueleto de `Suspense`. Sin JavaScript solo muestran su título y «Esta página necesita JavaScript.».
- Un NOG que no está en Radar (`/oportunidades/99999999`) responde 404 con el número, los meses que guarda Radar, la carga diaria, el enlace a Guatecompras y Volver.

Las cifras de Inicio se guardan 24 h, con la fecha de la última carga como clave. El conteo de abiertos, 10 minutos. En el tablero, cero ofertas cuenta como dato sin publicar.

La búsqueda y la ficha de la interfaz v3 se retiraron (dic 2026). `apps/web/proxy.ts` redirige con 308 los enlaces que ya circulan (`apps/web/lib/redirecciones.ts`):

| Enlace viejo                                             | Va a                                                          |
| -------------------------------------------------------- | ------------------------------------------------------------- |
| `/proceso/[nog]`                                         | `/analisis/proceso/[nog]`                                     |
| `/` con `q`, `departamento` o `modalidad`                | `/analisis` con el mismo valor                                |
| `/` con `desde` o `hasta` (`AAAA-MM-DD`)                 | `/analisis` con el mes (`AAAA-MM`)                            |
| `/` con `estado`, `categoria`, `adjudicacion` o `pagina` | `/analisis`, sin ese parámetro: Explorar no tiene equivalente |

Un valor que Explorar rechazaría (muy largo, mes desde después de hasta) también se descarta. `/` sin esos parámetros es Inicio.

### Despliegue

En local, `apps/web/.env.local` usa la cadena de docker compose (puerto 5432, usuario `radar`).

Las cabeceras de seguridad viven solo en `apps/web/next.config.ts` (`CABECERAS_SEGURIDAD`), incluida la única CSP del sitio (`frame-ancestors 'none'`, sin CSP de scripts por ahora). HSTS lo pone Vercel en `*.vercel.app`; con un dominio propio hay que revisar que también lo mande. `e2e/cabeceras.spec.ts` las revisa en respuestas reales.

`0012_permisos.sql` activa RLS en las tablas de `public` (sin `FORCE`: el dueño sigue pasando) y crea el rol `radar_web` con `NOLOGIN`, `SELECT` en lo que lee la web y `statement_timeout` de 15 s. No trae contraseña. `schema_migrations` queda fuera. `0014_alertas.sql` cambia las viejas `subscriptions` y `alerts_sent` por las cinco tablas de alertas: `radar_web` inserta y actualiza en cuatro y solo lee `alerta_envios` (la escribe el envío programado); nunca borra. El ETL borra al final de cada carga las filas de `correo_registro` de más de 90 días. En Supabase el RLS y los `REVOKE` a `anon` y `authenticated` ya están hechos; la migración los repite.

Pasos de Otto:

1. Antes de mergear: correr el ETL desde esta rama. Aplica `0012` en Supabase y tiene que salir verde.
2. En el SQL Editor: `ALTER ROLE radar_web WITH LOGIN PASSWORD '<nueva>';`
3. En Vercel, `DATABASE_URL` es la cadena del Transaction pooler: puerto 6543, usuario `radar_web.<proyecto>`, terminada en `?sslmode=verify-full`. Redeploy y probar `/oportunidades`, `/analisis` y el CSV.
4. El ETL (GitHub Actions) sigue con el usuario `postgres` (Session pooler, puerto 5432, secreto `DATABASE_URL` del repositorio). No es la cadena de la web.

En producción (`VERCEL_ENV=production`) la web se niega a trabajar si no entra como `radar_web`: `/api/salud` responde 503 y las consultas fallan.

Con el puerto 6543 el pool de la web usa una sola conexión por instancia. Las consultas van sin nombre (`query(texto, valores)`). El pooler de transacción no conserva sentencias preparadas con nombre.

Certificado de la base: con un host de Supabase (`*.supabase.com`, `*.supabase.co`) y `sslmode=verify-full` (o `require`, `verify-ca` o sin `sslmode`), `opcionesTls` en `packages/core/src/conexion.ts` quita `sslmode` de la cadena y pasa a `pg` la CA raíz de Supabase (`packages/core/src/ca-supabase.ts`, «Supabase Root 2021 CA», vence en abril de 2031) con `rejectUnauthorized: true`: se verifican la CA y el nombre del host. Lo usan la web y el ETL. `sslmode=no-verify` se respeta tal cual, solo como vuelta atrás. `pnpm tls host:puerto` hace solo el handshake TLS (sin credenciales) y `pnpm tls --conexion` conecta con `DATABASE_URL` y dice si el certificado quedó verificado. El workflow `TLS Supabase` hace el handshake cada lunes: si Supabase cambia de CA, falla antes que el ETL. La cadena no se imprime en logs ni se manda al navegador. No hay otras variables. Los valores de los filtros de Explorar se recuerdan 10 minutos en la memoria del servidor.

La API JSON que usa el MCP. Una respuesta completa lleva `jsonCacheable` (15 minutos en el CDN: `s-maxage=900`, y una hora sirviendo la vieja mientras revalida). `/api/oportunidades` y su detalle llevan `CACHE_ABIERTAS` (5 minutos y 5 más sirviendo la vieja): una compra que ya cerró no sale como abierta más de 10 minutos. Un error lleva `jsonError`: `{ "error": "…" }` y `cache-control: no-store`. En Vercel, `/api/oportunidades` y `/api/analisis` van en la misma regla de 60 por minuto por IP que `/analisis/csv`, `/api/search`, `/api/compras-cercanas` y `/analisis/sugerencias`.

| Endpoint                       | Parámetros                                                                                                                                                                                                                                                        | Qué devuelve                                                                                                                                               |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/search`              | `q`, `departamento`, `estado`, `modalidad`, `categoria`, `desde`, `hasta` (`AAAA-MM-DD`), `adjudicacion=1`, `pagina`, `limit` de 1 a 50 (si falta, 20)                                                                                                            | `{ filtros, total, pagina, limit, resultados }`. `aviso` solo si `q` son palabras comunes.                                                                 |
| `GET /api/tenders/[nog]`       | el NOG en la ruta                                                                                                                                                                                                                                                 | La ficha. NOG que no es un entero positivo: 400. Uno que no está cargado: 404.                                                                             |
| `GET /api/compras-cercanas`    | filtros de `/analisis`, `ventana` (`0` si falta, o `7`), `pagina`. Con `nog`, los grupos de ese NOG                                                                                                                                                               | `{ ventana, total, mostrados, aviso, grupos }` o `{ nog, grupos }`.                                                                                        |
| `GET /analisis/sugerencias`    | `campo=entidad\|unidad\|proveedor` y `q` (hasta 120 caracteres)                                                                                                                                                                                                   | Una lista `[{ valor, nombre }]`. `campo` inválido: 400.                                                                                                    |
| `GET /api/oportunidades`       | `q`, `excluir`, `departamento`, `rubro`, `unidad` y `modalidad` (los cuatro se pueden repetir), `vista` (`nuevas` o `todas`), `pagina`, `limit` de 1 a 20 (si falta, 10). Sin `nog` (las guardadas viven en el navegador) ni `grupo` (no junta casi iguales): 400 | `{ filtros, total, nuevas, meses, aviso, compras }`.                                                                                                       |
| `GET /api/oportunidades/[nog]` | el NOG en la ruta                                                                                                                                                                                                                                                 | Plazo habitual y compras parecidas (hasta 10, con su NOG). NOG inválido: 400. Uno que no está cargado, o que no es una compra abierta: 404.                |
| `GET /api/analisis`            | filtros de Explorar (`q`, `entidad`, `unidad`, `modalidad`, `rubro`, `departamento`, `proveedor`, `codigo_igss`, `desde`, `hasta` en `AAAA-MM`), `pestana` y `pagina`                                                                                             | `{ filtros, resumen, aviso, nota, total }` y `procesos` o `grupos`, solo esa página (20 filas). `pestana`: `procesos`, `unidad`, `proveedor` o `producto`. |

`pestana=cercanas`, `dias` o `ventana` en `/api/analisis` responden 400 y remiten a `/api/compras-cercanas`. Un filtro inválido responde 400 con el mismo texto que la página. `limit` fuera de rango también es 400.

`rubro` es el rubro aproximado (`categoria_aprox`, deducido de UNSPSC; no es la categoría oficial) y `unidad`, el GCUC de la unidad compradora (el `valor` de `/analisis/sugerencias?campo=unidad`). Hasta 10 de cada uno; un rubro de más de 80 caracteres, una unidad de más de 40 o más de 10 valores responden 400. `modalidad` acepta `compra-directa`, `cotizacion`, `licitacion` y `subasta`; otro valor responde 400. Con cualquiera de los tres hay búsqueda: la vista por omisión es `nuevas`, y vienen en `filtros` como `rubro`, `unidad` y `modalidad` (solo si se mandan).

En oportunidades, con búsqueda la vista por omisión es `nuevas`; sin búsqueda, `todas`. `total` cuenta esa vista: en «nuevas» es cuántas compras nuevas coinciden, no todas las abiertas. `nuevas` sigue siendo ese conteo también en «todas», donde puede ser menor que `total`. `aviso` es el mensaje de palabras comunes, o `null`. Cada compra trae `titulo` con el mismo formato que la bandeja, `plazo` y `parecidas` (las cifras de la bandeja, con `n`), `url_radar` (`SITIO_URL` + `/oportunidades/{nog}`) y `url_guatecompras`. La mediana, `p25` y `p75` van solo con 5 casos o más; con menos quedan en `null` y se usan `n`, `minimo` y `maximo`. En el detalle, con menos de 5 también va `observados`.

En análisis, `resumen` es el de Explorar: `n`, días de cierre a adjudicación, ofertas y monto (mediana, `p25` y `p75` solo con 5 o más) y los conteos de `grupos` (`unidad`, `proveedor`, `producto`). La consulta pide el acumulado y la respuesta corta las páginas anteriores. Cada proceso trae `url_radar` a `/analisis/proceso/{nog}`. Una modalidad que no está entre las de los meses cargados responde 400. `nota` es: «Adjudicado no es pagado. Radar no lee los PDF de Guatecompras. Los indicadores describen datos publicados; no son una acusación.»

Ejemplos recortados. Los NOG son del fixture de noviembre 2026; en producción hay más meses. `plazo` y `parecidas` se abrevian aquí: en la respuesta van `n`, `mediana`, `p25`, `p75`, `minimo` y `maximo`.

`GET /api/oportunidades?q=mejoramiento+vitamina+supervision`

```json
{
  "filtros": {
    "q": "mejoramiento vitamina supervision",
    "vista": "nuevas",
    "pagina": 1,
    "limit": 10
  },
  "total": 4,
  "nuevas": 4,
  "meses": 1,
  "aviso": null,
  "compras": [
    {
      "nog": "29956382",
      "titulo": "Mejoramiento camino rural…",
      "departamento": "ESCUINTLA",
      "nueva": true,
      "coincide": ["mejoramiento"],
      "url_radar": "https://radarguatecompras.com/oportunidades/29956382",
      "url_guatecompras": "https://www.guatecompras.gt/concursos/consultaConcurso.aspx?nog=29956382"
    }
  ]
}
```

`GET /api/oportunidades/29956382`

```json
{
  "nog": "29956382",
  "estado": "Vigente",
  "cierre_estado": "vigente",
  "cierre_ofertas": null,
  "url_radar": "https://radarguatecompras.com/oportunidades/29956382"
}
```

`GET /api/analisis?entidad=2342855&unidad=52-154&proveedor=GT-NIT-735442&codigo_igss=10578&pestana=proveedor`

```json
{
  "filtros": {
    "entidad": "2342855",
    "proveedor": "GT-NIT-735442",
    "codigo_igss": "10578",
    "pestana": "proveedor"
  },
  "resumen": { "n": 6, "grupos": { "proveedor": 1 } },
  "aviso": null,
  "nota": "Adjudicado no es pagado. Radar no lee los PDF de Guatecompras. Los indicadores describen datos publicados; no son una acusación.",
  "total": 1,
  "sin_grupo": 0,
  "grupos": [{ "clave": "GT-NIT-735442", "n": 6 }]
}
```

`GET /api/search?q=jeringas`

```json
{
  "total": 1,
  "pagina": 1,
  "limit": 20,
  "resultados": [{ "nog": "…", "titulo": "…" }]
}
```

`GET /api/tenders/29921414`

```json
{ "nog": "29921414", "cierre_estado": "deducido", "tipo_numero": "NOG" }
```

`GET /api/compras-cercanas?unidad=52-154&ventana=7`

```json
{
  "ventana": 7,
  "total": 1,
  "mostrados": 1,
  "aviso": null,
  "grupos": [{ "n": 6, "sumaGtq": "533836.80" }]
}
```

`GET /analisis/sugerencias?campo=entidad&q=igss`

```json
[
  {
    "valor": "2342855",
    "nombre": "Instituto Guatemalteco de Seguridad Social -IGSS-"
  }
]
```

El cierre de `29921414` en la ficha es el que ya cubre la prueba de `/api/tenders`: `cierre_estado` `deducido`. El grupo de compras cercanas es el de CAMIP 3 Zunil (unidad `52-154`, NIT `735442`, código IGSS `10578`).

Los endpoints que ya existían y no cambian de contrato:

- `GET /api/search` usa los filtros de la búsqueda v3: `q`, `departamento`, `estado`, `modalidad`, `categoria`, `desde`, `hasta`, `adjudicacion=1` y `pagina`. `limit` va de 1 a 50; si falta, son 20. Fuera de ese rango responde 400.
- `GET /api/tenders/[nog]` devuelve la ficha. Un NOG que no es un entero positivo responde 400. Uno que no está cargado responde 404.
- `GET /api/compras-cercanas` devuelve los grupos de «Compras cercanas» de mayor suma: acepta los filtros de `/analisis` (`q`, `entidad`, `unidad`, `modalidad`, `rubro`, `departamento`, `proveedor`, `codigo_igss`, `desde`, `hasta`), `ventana` (`0`, mismo día, si falta; o `7`) y `pagina` (10 grupos por página, acumulados). Responde `{ ventana, total, mostrados, aviso, grupos }`: `total` cuenta todos los grupos que cumplen los filtros; se ven hasta 500 (página 50), y entonces, si hay más, `aviso` dice «Mostrando 500 de N grupos, ordenados por suma. El CSV los trae todos.» o, con más de 50,000 compras, «… El CSV trae las primeras 50,000 compras de M. Agrega filtros para bajar el resto.» (si no, `null`); cada grupo trae unidad, entidad, proveedor (NIT sin prefijo), código IGSS (o `null`), número de compras, suma, primera y última fecha, montos mínimo, máximo y mediana, compras entre Q85,000 y el límite y las primeras 20 compras. Con `?nog=` devuelve `{ nog, grupos }`, los grupos de ese NOG en las dos ventanas. Un filtro inválido responde 400 con el error. Es un indicador, no una acusación.
- `GET /analisis/sugerencias` responde una lista `[{ valor, nombre }]`. `campo` es `entidad`, `unidad` o `proveedor`. `q` admite hasta 120 caracteres. Otro `campo` responde 400. El cuerpo no lleva más campos.

El cierre de ofertas de un proceso que ya no está vigente sale de `tenders.cierre_ofertas`, que deduce el ETL. En los vigentes, `tender_end` es el cierre publicado: `/api/oportunidades` y su detalle lo traen en `cierre_publicado`, un campo opcional que solo va si hay fecha. La ficha JSON trae `cierre_ofertas` (fecha o `null`) y `cierre_estado`:

| `cierre_estado` | Cuándo                                                                 | Qué dice la web                                                                  |
| --------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `vigente`       | el proceso está «Vigente», sea cual sea su modalidad                   | la fecha publicada y «confírmala en Guatecompras»; sin ella, que se consulte ahí |
| `deducido`      | ya no está vigente y el ETL dedujo el cierre                           | la fecha y la hora en Guatemala                                                  |
| `no_aplica`     | modalidad sin plazo de ofertas (`packages/core/src/modalidades.ts`)    | «Esta modalidad no tiene plazo de ofertas»                                       |
| `sin_dato`      | modalidad abierta o no publicada, ya no vigente y sin cierre deducible | «No se pudo deducir de los datos abiertos»                                       |

Cambio de contrato (nov 2026): `cierre_ofertas` y `cierre_estado` reemplazan a `fecha_cierre` y `fecha_cierre_publicada`, que salían de `tender_end`. Se agregan `fecha_adjudicacion`, `dias_abierta`, `dias_evaluacion`, `n_ofertas`, `oferta_min_gtq`, `oferta_max_gtq`, `tipo_numero` y `categoria_aprox`.

No hay valor estimado: el monto de la lista es la suma de adjudicaciones en GTQ. Con texto y categoría a la vez, el texto no descarta filas (el UNSPSC a veces viene mal clasificado): ordena por `ts_rank` y la categoría solo desempata. Sin texto, la categoría filtra. Cada NOG se muestra como cita. El enlace externo solo lleva ese número: `https://www.guatecompras.gt/concursos/consultaConcurso.aspx?nog=`. No se raspa Guatecompras.

Los indicadores (modalidad, proporción de compra directa del mismo NIT en los meses cargados, monto adjudicado entre Q85,000 y Q90,000) describen los datos publicados. No son una acusación. «Compra directa» es la modalidad cuyo texto contiene esas palabras, por ejemplo «Compra Directa con Oferta Electrónica (Art. 43 LCE Inciso b)».

`pnpm test` cubre esas consultas si `DATABASE_URL` apunta a Postgres. Crean la base `radar_web_test` y la siembran con filas de ejemplo. Las de la ficha y su API cargan el fixture real con el cargador del ETL (`test/base-fixture.ts`) en `radar_core_test` y `radar_api_test`. No tocan la base `radar`.

`packages/etl/src/permisos.test.ts` y `apps/web/lib/rol-produccion.test.ts` cambian el rol `radar_web`, que es del clúster: solo corren contra el Postgres local o el de CI y fallan si `DATABASE_URL` apunta a otro host.

El ETL, desde la raíz del repo. `--desde` y `--hasta` son inclusivos, con mes de dos dígitos. La URL de Guatecompras usa el mes sin cero (`2026/9`); el comando no.

```bash
pnpm etl --desde 2025-12 --hasta 2026-11
```

Por cada mes baja el SHA publicado, lo compara con `data/manifest.json` y solo vuelve a bajar y aplanar si cambió. Las seis tablas se escriben en `mes=MM.tmp-<id>`, al lado del directorio final. Cuando las seis están listas, el directorio anterior pasa a `mes=MM.old-<id>`, el temporal lo reemplaza con un rename y el `.old` se borra. Si la escritura falla, el mes anterior queda como estaba y el temporal se limpia. `manifest.json` se actualiza después de ese reemplazo. La segunda corrida, con el mismo SHA, no reescribe Parquet. Salidas, ignoradas por git:

- `data/ocds/anio=YYYY/mes=MM/{tenders,items,awards,bids,parties,releases}.parquet`
- `data/quality/YYYY-MM.json`
- `data/manifest.json`

`data/quality/YYYY-MM.json` trae filas por tabla, NOG duplicados, NOG nulos (el `tender.id` falta o no es un entero), fechas que no parsean (y el detalle por campo), procesos sin departamento, sin ítems y vigentes sin fecha de cierre.

El ETL de Parquet no necesita variables de entorno. La carga a Postgres sí: están en `.env.example`. Los archivos `.env*` reales no se versionan. Las descargas (`data/`, `*.parquet`) tampoco. El fixture de 200 records en `packages/etl/test/fixtures/` sí va en el repo: es un extracto de los datos abiertos de noviembre 2026, bajo la misma licencia CC BY 4.0. El fixture tiene contactos falsos; los datos originales son públicos (OCDS Guatecompras, CC BY 4.0). El test que pega a la red (`RUN_LIVE=1`) no corre en `pnpm test`. Si `DATABASE_URL` apunta a Postgres, `pnpm test` también prueba la carga.

### CSV de Análisis

`/analisis/csv` acepta los mismos parámetros que `/analisis` (`q`, `entidad`, `unidad`, `modalidad`, `rubro`, `departamento`, `proveedor`, `codigo_igss`, `desde`, `hasta`, `dias`; `pestana` y `pagina` se ignoran, aunque traigan un valor que `/analisis` rechazaría) y `por`, el formato: `proceso` (lo de siempre si falta), `adjudicacion` o `grupo`. Otro valor responde 400 con el error. Es el menú «Descargar CSV» de Explorar: «Una fila por proceso» y «Una fila por proveedor adjudicado»; `grupo` es el CSV de la pestaña «Compras cercanas».

Los dos formatos:

- UTF-8 con BOM (Excel lo abre sin caracteres rotos), separador coma, fin de línea CRLF. Las celdas con coma, comillas o salto de línea van entre comillas dobles. Un texto que empieza con `=`, `+`, `-`, `@`, tabulador o retorno de carro lleva un apóstrofo delante, para que Excel no lo tome como fórmula.
- Línea 1 (entre comillas, porque trae comas): `# Radar Guatecompras. Datos al <fecha de la última carga>. Fuente: datos abiertos OCDS de Guatecompras.`, el universo y dos aclaraciones: «Adjudicado es el monto publicado en Guatecompras; no confirma que se haya pagado (eso está en SICOIN).» y «Radar no lee documentos PDF (bases, actas, facturas).». Si la consulta pasa de 50,000 procesos, la misma línea dice cuántos se incluyeron y cuántos hay.
- Línea 2: `# Filtros: clave=valor; …`, con los valores tal como van en la URL (por ejemplo `entidad=2342855`), o `ninguno`. Con esas dos líneas el reporte se puede repetir.
- Línea 3: encabezado (la tabla empieza aquí). Fechas `AAAA-MM-DD HH:MM`, hora de Guatemala. Montos con centavos y punto decimal. Un dato que el proceso no publica queda vacío.
- Universo: todos los procesos adjudicados que cumplen los filtros (sin contar adjudicaciones `Inhabilitado`), tengan o no cierre de ofertas deducido. Es más amplio que el de las cifras de la pantalla, que solo usan los que tienen cierre deducido: con un mes, 1,382 de 15,748 adjudicados no lo tienen (todos los del artículo 54, los casos de excepción, los arrendamientos…). Las compras de baja cuantía y otras publicaciones sin concurso (NPG) no vienen en los archivos de datos abiertos.

**Por proceso** (`?por=proceso`): una fila por proceso, del cierre más reciente al más antiguo (los que no tienen cierre deducido, al final). Columnas: `Número` (el NOG o el NPG), `Tipo` (`NOG` o `NPG`), `ocid`, `Qué se compró`, `Estado`, `Unidad`, `Entidad`, `Departamento`, `Modalidad`, `Código IGSS`, `Publicado`, `Cierre de ofertas (deducido)`, `Adjudicación` (la primera), `NIT del proveedor`, `Proveedor`, `Días en evaluación` (vacío sin cierre deducido), `Ofertas`, `Oferta más baja (GTQ)`, `Oferta más alta (GTQ)`, `Adjudicado (GTQ)` (suma de las adjudicaciones vigentes). Si un NOG tiene varios proveedores, `NIT del proveedor` y `Proveedor` los separan con `|`, en el mismo orden.

**Por adjudicación** (`?por=adjudicacion`): una fila por proceso y proveedor adjudicado, para tablas dinámicas por proveedor. Columnas: `Número` (el NOG o el NPG, como en el CSV por proceso), `Tipo`, `Publicado`, `Adjudicación` (la de ese proveedor), `Entidad`, `Unidad`, `Departamento`, `Modalidad`, `Código IGSS`, `Qué se compró`, `NIT del proveedor`, `Proveedor`, `Monto de esta adjudicación (GTQ)`. Sin filtro de proveedor, la suma del monto por NOG es el `Adjudicado (GTQ)` del CSV por proceso. Con filtro de proveedor trae solo las filas de ese proveedor (el CSV por proceso sigue listando a todos los proveedores de cada NOG). El tope de 50,000 cuenta procesos, no filas.

**Compras cercanas**: los dos CSV terminan con `Grupo de compras cercanas (mismo día)` y `Grupo de compras cercanas (7 días)`, el identificador del grupo en que cae el NOG (en el CSV por adjudicación, el de ese proveedor), o vacío. El identificador es estable mientras no cambie la primera compra del grupo: `U{unidad}-P{NIT}-C{código IGSS o 0}-{AAAAMMDD de la primera compra}`. Con `?por=grupo` (y `ventana=0|7`; `grupo=<identificador>` para uno solo: sin `por=grupo` responde 400, y un grupo que no existe con esa ventana, 404) sale una fila por compra de los grupos que cumplen los filtros, de mayor a menor suma: `Grupo de compras cercanas`, `Suma del grupo (GTQ)` y las columnas del CSV por adjudicación. La suma del grupo es la suma de `Monto de esta adjudicación (GTQ)` de sus filas. Ahí el tope de 50,000 cuenta compras.

**Nombre del proveedor**: si un proveedor aparece con dos nombres en el mismo NOG, va el de su adjudicación más reciente (en los dos CSV).

**Tamaño**: la respuesta va por partes (streaming), leyendo la base de 2,000 procesos a la vez. Vercel limita a 4.5 MB las respuestas de una función que no van por partes y no pone tope de tamaño a las que sí ([límites de Vercel Functions](https://vercel.com/docs/functions/limitations)); el límite que queda es la duración de la función (300 s en Hobby). 10,000 procesos pesan unos 4.8 MB.

**Tablas dinámicas**: las 2 primeras líneas son metadatos; la tabla empieza en la fila 3. En Excel, selecciona desde la fila 3 antes de insertar la tabla dinámica, o importa con Datos → Desde texto/CSV y «Omitir 2 filas» (en Google Sheets, borra las 2 primeras filas después de importar).

**NIT del proveedor**: sin el prefijo `GT-NIT-` del OCDS, tal como lo escribe la SAT, con su dígito verificador (puede ser `K`) y sus ceros iniciales. Un proveedor sin NIT conserva el identificador del OCDS (por ejemplo `GT-GCID-…`). Excel convierte a número un NIT sin letra y le quita los ceros iniciales. Para conservarlos, en vez de abrir el archivo con doble clic: Datos → Desde texto/CSV → Transformar datos, y en la columna `NIT del proveedor` cambia el tipo a Texto (en Google Sheets: Archivo → Importar, sin «Convertir texto en números»). La tabla dinámica agrupa igual con o sin ese paso, salvo los NIT con cero inicial.

### Pruebas de navegador (e2e)

`pnpm e2e` crea la base `radar_e2e` en el Postgres local, le carga el fixture real y corre Playwright a 390, 768 y 1440 px (Explorar también a 1000) contra `next dev` en el puerto 3100. «Hoy» se fija con `RADAR_AHORA`, que en producción se ignora. La primera vez: `pnpm exec playwright install chromium`. No corre en CI y no puede haber otro `next dev` de `apps/web` abierto.

### Carriles locales

Configura las variables en la terminal del worktree antes de usar Compose o Playwright. Asigna un proyecto de Compose distinto a cada carril para separar los volúmenes. Si ya tienes Postgres en el puerto del carril, úsalo directamente.

| Carril | `RADAR_PG_PUERTO` | `next dev` | `E2E_PUERTO` | `COMPOSE_PROJECT_NAME` |
| ------ | ----------------- | ---------- | ------------ | ---------------------- |
| 1      | 5433              | 3001       | 3101         | radar1                 |
| 2      | 5434              | 3002       | 3102         | radar2                 |
| 3      | 5435              | 3003       | 3103         | radar3                 |

Sin variables de puerto, Compose publica 5432 y Playwright abre 3100. Usa enteros del 1 al 65535. Si defines `DATABASE_URL`, usa el Postgres local de tu carril. En e2e, `RADAR_PG_PUERTO` tiene prioridad sobre el puerto de esa URL y la base siempre se llama `radar_e2e`. No compartas un mismo servidor de Postgres entre dos ejecuciones de e2e porque cada ejecución vuelve a crear esa base.

T3 pasa `T3CODE_PROJECT_ROOT` y `T3CODE_WORKTREE_PATH` al script de preparación. Este copia la referencia local de v7, que es la versión del 24 de diciembre, si existe y ejecuta `pnpm install --frozen-lockfile` en el destino. Los archivos de entorno quedan fuera.

## Postgres

La base local es Postgres 16 con pgvector.

```bash
docker compose up -d
cp .env.example .env
pnpm migrate
pnpm etl --desde 2026-11 --hasta 2026-11
pnpm load --desde 2026-11 --hasta 2026-11
```

`pnpm load` sin fechas carga los meses de `data/manifest.json`. La ruta es exacta: `data/ocds/anio=YYYY/mes=MM/{tenders,items,awards,bids,releases}.parquet`. No lista directorios. Si el ETL se interrumpe pueden quedar `mes=MM.tmp-*` y `mes=MM.old-*`; no se leen. Si falta un archivo del manifest, el comando falla y dice cuál.

Lee esas cinco tablas con DuckDB. `parties` se queda en Parquet. Upsert de `tenders` por `nog`. Antes de reinsertar, borra los ítems, adjudicaciones y ofertas (`bids`) de ese NOG. Las versiones (`releases.parquet`) van a una tabla temporal `tender_events` que se borra al terminar el mes: con 5 meses serían ~800 mil filas, demasiado para el plan gratis de Supabase. Después llena las columnas derivadas de `tenders` y, al final de la carga, recalcula `plazos_habituales`. `etl_runs` guarda una fila por mes (`rows` es la cantidad de tenders, `sha` sale del manifest) y la reemplaza en la siguiente carga.

`tenders.search` no es una columna generada: no puede armarse leyendo `items`. El cargador la llena después de insertar los ítems:

```sql
to_tsvector('spanish', unaccent(coalesce(title, '') || ' ' || coalesce(texto_de_items, '')))
```

Si el texto puede traer datos de pacientes («paciente», «afiliado», «afiliación», «beneficiario», «a nombre de», «DPI», «CUI»), antes pasa por `ocultarDatosPersonales` (`packages/core/src/datos-personales.ts`), la misma regla de la web, el CSV y la API: buscar un nombre oculto no devuelve la compra. Como la carga solo rehace el vector de los procesos que cambian, cuando cambia la regla hay que correr el ETL a mano con «Rehacer la búsqueda» marcado (`RADAR_REHACER_BUSQUEDA=1`): `actualizarBusquedaConDatosPersonales` repasa los que tienen esas palabras (por el índice GIN; ~12 mil en dic 2026) y escribe solo si el vector cambia. No va cada noche para no gastar el presupuesto de disco del plan gratis. Un tender sin ítems queda con el vector de su título. `unaccent` está en `packages/etl/migrations/0002_unaccent.sql`, aparte de `0001_inicial.sql`, que es el esquema obligatorio. `embedding` (`halfvec(512)`) queda `NULL`. El índice HNSW es de una fase posterior. Una recarga no lo pisa.

`buyers` sale de `tenders`: un renglón por NIT. Si el mismo NIT trae varios nombres o departamentos, se queda el de `date_published` más reciente. Si empatan, gana el NOG mayor.

Al final se conservan 5 `source_month`. Los más viejos se borran, y con ellos sus ítems y adjudicaciones. Son 5 meses por el límite de 500 MB del plan gratis de Supabase.

La segunda carga, con los mismos Parquet, deja los mismos conteos.

Al terminar, la carga pasa `VACUUM (ANALYZE)` por `tenders`, `items`, `awards` y `bids`. Si aun así la base de Supabase se infla (el uso se acerca a los 500 MB), corre `VACUUM FULL ANALYZE <tabla>` tabla por tabla, a mano en el editor SQL, fuera de horas pico y sin ETL corriendo: bloquea la tabla mientras la reescribe. Nunca desde el código.

Búsqueda recomendada:

```sql
SELECT nog, title
FROM tenders
WHERE search @@ websearch_to_tsquery('spanish', unaccent('diesel'))
LIMIT 5;
```

`diesel` no lleva tilde, así que esta otra forma también coincide:

```sql
SELECT nog, title
FROM tenders
WHERE search @@ websearch_to_tsquery('spanish', 'diesel')
LIMIT 5;
```

Para ver la hora de Guatemala: `SET TimeZone = 'America/Guatemala'`.

El cron está en `.github/workflows/etl.yml`: todos los días a las 12:47 UTC (6:47 a. m. en Guatemala) baja los últimos 3 meses, migra y carga; si otro disparador ([cron-externo.md](cron-externo.md)) ya cargó hoy, no repite. `DATABASE_URL` es un secreto del repositorio. En Supabase esa cadena es la del Session pooler (puerto 5432) y termina en `?sslmode=verify-full`. La web en Vercel usa otra cadena, la del Transaction pooler (puerto 6543). Si faltan `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` o `R2_BUCKET`, no sube los Parquet y el job sigue. La subida usa solo los meses del manifest, en la ruta final. El workflow de pull requests no usa la base.

Para llenar los 5 meses la primera vez, en una máquina con la misma `DATABASE_URL`:

```bash
pnpm etl --desde 2026-07 --hasta 2026-11
pnpm load --desde 2026-07 --hasta 2026-11
```

El job diario solo refresca los últimos 3. Los anteriores se quedan hasta que haya más de 5 meses distintos.

### Cierre de ofertas, días en evaluación y plazo habitual

`tender_end` (`tenderPeriod.endDate`) **es el cierre publicado solo en los vigentes**. Entre el 19 y el 24 de noviembre de 2026 cambió lo que trae ese campo: desde el 1 de diciembre las compras vigentes publican ahí hasta cuándo se puede ofertar; las anteriores no lo traen. En los procesos que cerraron antes del cambio es la fecha de adjudicación (NOG 32009046), así que en los que ya no están vigentes manda `cierre_ofertas`.

La regla está una sola vez, en `packages/core/src/cierre.ts`: hay cierre publicado si el proceso está «Vigente», su modalidad es abierta y `tender_end` es posterior a la publicación. Una compra con cierre publicado está abierta hasta esa hora, sin importar cuándo se publicó; si no lo publica, solo cuenta si salió en los últimos 60 días (`DIAS_PUBLICACION_ABIERTA`). Se compara en la consulta, con la hora actual, porque la carga corre una vez al día. Al final de cada carga se cuenta cuántas vigentes de los últimos 15 días vienen sin fecha: si pasan del 20 %, deja un aviso sin fallar.

El archivo mensual tampoco trae el contenido de cada versión, solo su fecha (`releases[].date`), y la ruta `/release/...` de Guatecompras no responde a clientes automáticos, así que no se consulta.

Regla (`packages/etl/src/derivar.ts`): `cierre_ofertas` es la fecha de la primera versión publicada después de la última oferta. Solo aplica si el proceso ya no está «Vigente», tiene al menos una oferta y su modalidad es de concurso (compra directa con oferta electrónica 43 b, cotización, licitación, subasta). En casos de excepción, arrendamientos o convenios la regla no sirve y queda `NULL`. `cierre_regla` dice qué regla se usó.

Verificación con los archivos completos de septiembre y noviembre 2026 (`pnpm exec tsx packages/etl/src/cli-verificar-cierre.ts --mes YYYY-MM`, también como workflow manual «Verificar cierre»):

- La regla da cierre al 92 a 99 % de los procesos con ofertas, según el estado.
- El 94 % de los cierres deducidos cae en el minuto :00 a :02 o :30 a :31 (sobre todo 08:00 y 08:01), que es como se programan los cierres.
- NOG 32009046: la regla da 25 sep 2026 08:01; la ficha pública dice 25 sep 08:00, y 48 días hasta la adjudicación, igual que la ficha.

Columnas derivadas en `tenders` (días calendario en hora de Guatemala):

| Columna              | Qué es                                                                 |
| -------------------- | ---------------------------------------------------------------------- |
| `tipo_numero`        | `NOG` o `NPG` según `tender.id`. Los archivos mensuales solo traen NOG |
| `cierre_ofertas`     | cierre deducido, o `NULL`                                              |
| `fecha_adjudicacion` | primera `awards.date`                                                  |
| `dias_abierta`       | de la publicación al cierre                                            |
| `dias_evaluacion`    | del cierre a la adjudicación («Días en evaluación» del diseño)         |
| `n_ofertas`          | ofertas distintas en `bids.details`                                    |
| `oferta_min_gtq`     | oferta menor, en quetzales                                             |
| `oferta_max_gtq`     | oferta mayor, en quetzales                                             |
| `categoria_aprox`    | rubro deducido de UNSPSC (ver abajo)                                   |

Las ofertas son datos publicados, también las que no cumplieron requisitos. No son señal de nada.

`plazos_habituales` agrupa por unidad compradora (`unit_gcuc`) y modalidad, con dos métricas: `abierta` (publicación → cierre) y `evaluacion` (cierre → adjudicación). Guarda `n`, `mediana`, `p25` y `p75` («la mitad, entre X y Y»), mínimo y máximo. Guarda todos los grupos; la regla de mostrar la mediana solo con 5 casos o más está en `packages/core/src/estimacion.ts`.

`categoria_aprox` usa las 15 categorías de Guatecompras, que el OCDS no publica. Se deduce del segmento o la familia UNSPSC de cada ítem (`packages/etl/src/categorias.ts`) y gana la del mayor número de ítems. Es una aproximación («rubro deducido»): hay ítems mal clasificados en origen.

## Modelo tabular

Se usa `compiledRelease`, salvo `releases`, que sale de la lista de versiones del record. `source_month` es el mes de publicación del archivo (`YYYY-MM`), en las seis tablas. `nog` y `ocid` están en todas y sirven de llave.

Fechas en `TIMESTAMPTZ`. El texto trae offset `-06:00` y se guarda el instante, sin tratar la hora local como UTC. Para ver esa hora: `SET TimeZone = 'America/Guatemala'`. Montos en `DECIMAL(18,2)`, sin redondear más allá de los centavos que ya vienen. Cantidades en `DECIMAL(18,4)`.

`buyer.id` es `GT-NIT-...` y no aparece en `parties`. `buyer_nit` es ese id sin el prefijo; a veces termina en `K`. El departamento es `address.region` del party `GT-CISP-` con rol `buyer` (la entidad). La unidad compradora `GT-GCUC-` también trae rol `buyer`, `memberOf` hacia la entidad, y a veces otra región: esa región queda en `parties`, no en `tenders.department`.

### tenders

| Columna          | Origen                                                    |
| ---------------- | --------------------------------------------------------- |
| `nog`            | `tender.id` sin `GT-NOG-`, entero                         |
| `ocid`           | `ocid`                                                    |
| `title`          | `tender.title`                                            |
| `status_detail`  | `tender.statusDetails`                                    |
| `method_detail`  | `tender.procurementMethodDetails`                         |
| `category`       | `tender.mainProcurementCategory`                          |
| `date_published` | `tender.datePublished`                                    |
| `tender_end`     | `tender.tenderPeriod.endDate` (cierre solo en vigentes)   |
| `buyer_nit`      | `buyer.id` sin `GT-NIT-`                                  |
| `buyer_name`     | `buyer.name`                                              |
| `unit_gcuc`      | id de la unidad `GT-GCUC-` con rol `buyer`, sin prefijo   |
| `unit_name`      | nombre de esa unidad                                      |
| `department`     | `address.region` de la entidad `GT-CISP-` con rol `buyer` |
| `n_tenderers`    | `tender.numberOfTenderers`                                |
| `source_month`   | mes del archivo                                           |

### items

Una fila por ítem de `tender.items`: `nog`, `ocid`, `source_month`, `item_id`, `description`, `classification_scheme`, `unspsc` (`classification.id`, 8 dígitos), `quantity`, `unit_name`.

### awards

Una fila por proveedor de cada elemento de `awards`. Si no hay proveedores, la fila queda con proveedor nulo. Columnas: `nog`, `ocid`, `source_month`, `award_id`, `title`, `status`, `status_detail`, `award_date`, `amount`, `currency`, `supplier_id`, `supplier_name`. El monto es `value.amount` y la moneda, en estos archivos, GTQ.

### bids

Una fila por oferente de cada elemento de `bids.details` (extensión de ofertas). Columnas: `nog`, `ocid`, `source_month`, `bid_id`, `status`, `bid_date`, `amount`, `currency`, `tenderer_id`, `tenderer_name`.

### releases

Una fila por versión de `records[].releases` (fuera de `compiledRelease`): `nog`, `ocid`, `source_month`, `release_id` (último tramo de la URL), `release_date`, `tags` (unidos por coma) y `orden`. En Postgres solo vive durante la carga.

### parties

Una fila por party: `nog`, `ocid`, `source_month`, `party_id`, `scheme`, `name`, `roles` (ordenados y unidos por coma), `member_of_id` (primer `memberOf`), `region`, `locality`.

## Aviso

Indicadores, no acusaciones. Datos de Guatecompras OCDS; no es un sitio oficial.
