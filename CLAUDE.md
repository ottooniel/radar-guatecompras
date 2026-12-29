# Radar Guatecompras · reglas para Claude Code

## Git

- Rama + PR siempre. Nunca push ni merge a main. Un commit convencional por fase.
- PR con descripción corta (qué, por qué, cómo se probó, capturas) y sin la línea "Generated with Claude Code".
- Nunca publicar (npm, MCP Registry, producción) ni leer/escribir secretos o .env.local. Variables nuevas: solo en .env.example con valor de ejemplo.
- CI en verde: pnpm lint, pnpm typecheck, pnpm test, pnpm build.

## Estructura

- packages/etl → packages/core ← apps/web. core no importa de etl, de apps ni de Next/React, y sus imports van sin extensión (Turbopack no traduce .js a .ts). Los componentes reciben datos por props: de core/consultas solo importan tipos.
- Modalidades con plazo de ofertas: una sola lista, packages/core/src/modalidades.ts. No se copia.

## Migraciones

- Toda tabla nueva lleva `ENABLE ROW LEVEL SECURITY` (sin `FORCE`: el dueño, el ETL, sigue pasando).
- Si la web la lee, en esa misma migración: `GRANT SELECT` y una política `FOR SELECT TO radar_web USING (true)`. No hay default privileges para `radar_web`.
- `schema_migrations` no se concede a `radar_web`.
- `radar_web` solo escribe en `alertas`, `alerta_destinatarios`, `alerta_respuestas` y `correo_registro` (`alerta_envios` solo la lee: la escribe el envío programado con el rol del ETL): `SELECT, INSERT, UPDATE` con una política por comando. Nunca `DELETE` (una baja es un estado) ni escritura en otras tablas.

## Diseño

Otto aprobó el rediseño v7 el 22 dic 2026 y sus últimos ajustes el 24 dic. Tiene prioridad sobre v4.2 y v6.2. Consulta `docs/rediseno-v7/prototipo.html` y `docs/rediseno-v7/capturas/` en tu copia local. La referencia es la versión del 24 dic: si falta la carpeta o `capturas/analisis-procesos-1440.png`, detente y pídesela a Otto. No edites, formatees ni subas esa carpeta.

- Usa Archivo para títulos con espaciado de −0.03 em, Atkinson Hyperlegible Next para texto y la monoespaciada del sistema para código. Contenido de hasta 1200 px, botones de 48 px, radios de 8 px en controles y 12 px en tarjetas. Mantén objetivos táctiles de al menos 44 px, foco de 3 px y navegación sin desplazamiento horizontal a 320 px.
- Grafito `#161B22` en texto, títulos, cifras y acciones principales. Jade `#0B5D4D` en enlaces, foco, estado abierto, casillas y gráficas de ambos módulos. En las pestañas activas y la opción actual del menú, usa grafito para el texto y jade solo para el subrayado. Subraya enlaces dentro del texto. Usa `--barra` en barras normales de Análisis y conserva la etiqueta de la destacada. Indica estados con punto y texto.
- El maíz es solo para el límite: usa `--limite` en la línea, la etiqueta y las lecturas del límite de compra directa de Q90,000, y en nada más. El marcador de guardado activo va relleno en `--ink`. Conserva el jade del logo. En fondos oscuros usa blanco o `--sobre-banda` y foco blanco.
- Cada fila de la bandeja lleva solo lo que la distingue. La nota de cálculo del monto va una vez al final. Usa `aNombre` para entidades y unidades. En la búsqueda, una frase pide todas sus palabras y la coma separa alternativas, igual que en la alerta (`palabrasDeTexto`). Ordena por relevancia: primero la palabra en el título y después las demás, con la razón. La bandeja abre en «Abiertos». Sin búsqueda ordena por cierre más próximo y deja al final las que no publican fecha. Con búsqueda ordena por relevancia. `contarModalidades` devuelve `porModalidad` sin aplicar el filtro de modalidad. La API sigue palabra por palabra, en «nuevas» con búsqueda y orden por fecha.

### Piezas compartidas

Las vistas usan estas piezas. Las rutas de la tabla parten de `apps/web/`.

| Ruta                                                                              | Cómo se usa                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/tokens.css`                                                                  | Usa las variables, `.t-page`, `.t-sec`, `.btn.btn-pri`, `.btn.btn-sec`, `.in` y `.st`. Conserva `data-mod` y `--accent`.                                                                                                                                            |
| `app/v4.css`                                                                      | Usa `.tarjeta` para el contenedor, `.st.etiqueta-estado` con texto y `.st-open` si está abierto, `dl.pares` con pares `dt` y `dd`, y `.banda` para secciones oscuras.                                                                                               |
| `components/v4/MarcoV4.tsx`                                                       | Pasa `modulo`, `actualizacion` y `atrasada`. Usa `undefined` para páginas fijas, `null` si falta fecha y `anchoCompleto` si la vista controla sus márgenes.                                                                                                         |
| `components/v4/Encabezado.tsx`, `components/v4/AlertasPie.tsx` y `app/layout.tsx` | El marco ya incluye la marca, el menú y el pie. El layout evalúa la disponibilidad de alertas en el servidor. Conserva los destinos `#mcp` y `#calc`.                                                                                                               |
| `components/v4/Migas.tsx`                                                         | Pasa `vista="concurso"` o `vista="proceso"` y el nombre de la página en `actual`.                                                                                                                                                                                   |
| `components/v4/PestanasPanel.tsx`                                                 | Pasa `nombre` y `paneles` con `id` único, `rotulo` y `contenido`. Elige `aspecto="subrayado"` o `"segmentado"`. Activa `hash` para enlazar cada panel. Sin ancla abre la primera; un ancla ajena como `#contenido` conserva la actual. Sin JavaScript se ven todos. |
| `lib/compras.ts`                                                                  | Importa `modalidadDe`, `quien`, `quienEnDos` y `textoRango` para presentar compras.                                                                                                                                                                                 |
| `lib/parecidas.ts`, `components/v4/GraficaPlot.tsx` y `lib/graficas.ts`           | Usa `enPeriodo` para el texto y `puntos` o `barras` para preparar la gráfica y su lectura. Conserva el texto accesible y la referencia de la regla. Si los montos están muy juntos, `puntos` acerca la escala (`escalaCercana`) y lo dice en `spec.cerca`.          |
| `components/v4/TooltipTitulo.tsx`                                                 | Va una sola vez, dentro del contenedor de la tabla. Muestra el título completo de los `.pn` recortados.                                                                                                                                                             |
| `components/v4/esqueletos/Base.tsx`                                               | Reutiliza `Barra`, `Carga` y `Filas` en el archivo de tu vista dentro de esa carpeta, `Bandeja.tsx`, `Detalle.tsx`, `Explorar.tsx` o `Proceso.tsx`.                                                                                                                 |

No importes el componente principal de otra vista. Mantén las pruebas de cada vista en su propia suite. El marco se verifica en `e2e/marco.spec.ts`. El recorrido entre vistas, sin recargar, está en `e2e/recorrido.spec.ts`.

El detalle del concurso entrega el documento completo en la carga directa. El esqueleto queda para la navegación interna: `loading.tsx` ocultaba el detalle sin JavaScript. Los enlaces `#compras`, `#ofertas` y `#datos` abren cada pestaña.

La cabecera de las tablas de Análisis es fija desde 1200 px: su contenedor no puede llevar `overflow`.

En la ficha de Análisis, cada `.kpi` es un contenedor y `Cifra` pasa `--n` (caracteres) para calcular la letra, entre 16 y 40 px. El regreso con filtros se llama «Volver a tu búsqueda».

### Carriles

Usa un worktree y un Postgres local independiente por agente. Reserva los puertos 5432 y 3100 para el uso normal sin carril. Cada carril usa su propia base `radar_e2e`. Consulta [las variables de cada carril](docs/referencia.md#carriles-locales). T3 ejecuta `scripts/preparar-worktree.mjs` al crear el worktree.

| Carril | `RADAR_PG_PUERTO` | `next dev` | `E2E_PUERTO` | `COMPOSE_PROJECT_NAME` |
| ------ | ----------------- | ---------- | ------------ | ---------------------- |
| 1      | 5433              | 3001       | 3101         | radar1                 |
| 2      | 5434              | 3002       | 3102         | radar2                 |
| 3      | 5435              | 3003       | 3103         | radar3                 |

## Contenido

- Nunca nombres de funcionarios ni de la junta. Proveedores sí.
- Indicadores describen datos publicados; nunca acusan. Ofertas son dato, nunca sospecha.
- Lo que falta se dice con palabras ("Consúltalo en Guatecompras", "Sin datos suficientes"); nunca guion, cero ni N/A.
- Estimaciones (v4.2): ≥5 casos → "6 días" + "entre X y Y días" (percentiles 25 y 75 del cálculo, nunca escritos a mano); <5 → "Sin datos suficientes" (packages/core/src/estimacion.ts).
- Cierre de ofertas, dos fuentes (packages/core/src/cierre.ts): en vigentes, tender_end es el cierre publicado (`Ficha.cierrePublicado`; las publicadas antes de dic 2026 no lo traen: "Fecha de cierre: consúltala en Guatecompras"); en los que ya no están vigentes manda tenders.cierre_ofertas (`Ficha.cierre`) y tender_end NO es el cierre. Una compra con el cierre publicado ya pasado no está abierta: se filtra en la consulta, con la hora actual. Nunca se oculta por una estimación.
- Rubro = categoria_aprox, deducido de UNSPSC: decir que no es la categoría oficial.
- Títulos con aTitulo (packages/core/src/titulo.ts). Nombre y afiliación de pacientes se ocultan en una sola regla (packages/core/src/datos-personales.ts) para web, CSV, API y `tenders.search` (el ETL indexa el texto ya oculto): todo título nuevo pasa por limpiarTitulo u ocultarEnTitulo. Solo detecta lo que sigue a «paciente», «beneficiario», «a nombre de», «afiliado/afiliación», «DPI» o «CUI»; nunca se presenta como protección total. Si cambia la regla, correr el ETL con «Rehacer la búsqueda».
- Compras casi iguales (v4.2): misma unidad, mismo día y mismo título salvo números, desde 3, van en una fila de la bandeja (CLAVE_CASI_IGUALES en packages/core/src/oportunidades.ts). La API y el MCP no agrupan.
- Montos: estimaciones, parecidas, ofertas y adjudicación de la ficha sin centavos (formatoMontoRedondeado); «Adjudicado» de Explorar y el CSV, exactos. Conteos y días con coma de miles (formatoEntero).
- Parecidas, dos bases que no se mezclan (packages/core/src/oportunidades.ts): misma descripción en todo el país (5 o más; nunca se dice «mismo producto»: la dosis o el modelo pueden ser otros; claveProductoSql, igual a la del índice 0015) o, de respaldo, unidad y rubro. La web pide `porProducto`; la API y el MCP no. Los montos son totales: nunca un precio unitario.
- UNSPSC: el OCDS publica solo el código, sin nombre oficial. Se muestra el código; no se traducen nombres a mano.
- No raspar guatecompras.gt. Enlace externo: `https://www.guatecompras.gt/concursos/consultaConcurso.aspx?nog=`

## Pruebas

- Datos reales: el fixture packages/etl/test/fixtures/2026-11-muestra.json (200 records reales de nov 2026) cargado con el cargador del ETL, no filas inventadas, para toda consulta nueva. Usa `crearBaseConFixture` de test/base-fixture.ts.
- Postgres local por docker compose; las pruebas crean su propia base (una por archivo, corren en paralelo).
