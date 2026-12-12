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
- `subscriptions`, `alerts_sent` y `schema_migrations` no se conceden a `radar_web`.

## Diseño

- Referencia congelada: docs/diseno-v4 (fuente/src/\*.dc.html, fuente/src/tokens.css, capturas/v4.1 a 390/768/1000/1440). No se rediseña: se implementa. No se formatea ni se edita. Es una copia local que no está en el repo: si falta, pídesela a Otto.
- tokens.css ya está en apps/web/app/tokens.css (misma hoja, con las fuentes de next/font y sin la regla de body). Rutas v4 en apps/web/app/(v4). Marco: apps/web/components/v4/MarcoV4.tsx.
- Jade = Oportunidades, añil = Análisis (solo primario y pestaña activa). Azul solo enlaces y foco. Días en añil, ofertas en cochinilla, montos con marca maíz (nunca maíz como color de texto). Estado = punto + texto. Íconos de 1.8 px junto a texto. Objetivos de 44 px, foco de 3 px, sin scroll horizontal a 390 px.

## Contenido

- Nunca nombres de funcionarios ni de la junta. Proveedores sí.
- Indicadores describen datos publicados; nunca acusan. Ofertas son dato, nunca sospecha.
- Lo que falta se dice con palabras ("Consúltalo en Guatecompras", "Sin datos suficientes"); nunca guion, cero ni N/A.
- Estimaciones (v4.2): ≥5 casos → "6 días" + "entre X y Y días" (percentiles 25 y 75 del cálculo, nunca escritos a mano); <5 → "Sin datos suficientes" (packages/core/src/estimacion.ts).
- El cierre de ofertas es tenders.cierre_ofertas (en core, `Ficha.cierre`). tender_end NO es el cierre. Vigente = "Consúltalo en Guatecompras".
- Rubro = categoria_aprox, deducido de UNSPSC: decir que no es la categoría oficial.
- Títulos con aTitulo (packages/core/src/titulo.ts). Nombre y afiliación de pacientes se ocultan en una sola regla (packages/core/src/datos-personales.ts) para web, CSV y API: todo título nuevo pasa por limpiarTitulo u ocultarEnTitulo.
- UNSPSC: el OCDS publica solo el código, sin nombre oficial. Se muestra el código; no se traducen nombres a mano.
- No raspar guatecompras.gt. Enlace externo: `https://www.guatecompras.gt/concursos/consultaConcurso.aspx?nog=`

## Pruebas

- Datos reales: el fixture packages/etl/test/fixtures/2026-11-muestra.json (200 records reales de nov 2026) cargado con el cargador del ETL, no filas inventadas, para toda consulta nueva. Usa `crearBaseConFixture` de test/base-fixture.ts.
- Postgres local por docker compose; las pruebas crean su propia base (una por archivo, corren en paralelo).
