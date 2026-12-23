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

- Referencia congelada: docs/diseno-v4 (fuente/src/\*.dc.html, fuente/src/tokens.css, capturas/v4.1 a 390/768/1000/1440). No se rediseña: se implementa. No se formatea ni se edita. Es una copia local que no está en el repo: si falta, pídesela a Otto.
- v4.2 (aprobada por Otto, dic 2026): Inicio, Bandeja, Detalle, Explorar y Proceso siguen `Inicio-v42`, `O1-Bandeja-v42`, `O2-Detalle-v42`, `A1-Explorar-v42` y `A2-Proceso-v42.dc.html` (en docs/diseno-v4/fuente/src junto a los de la v4.1). Las demás pantallas siguen en v4.1.
- tokens.css ya está en apps/web/app/tokens.css (misma hoja, con las fuentes de next/font y sin la regla de body). Rutas v4 en apps/web/app/(v4). Marco: apps/web/components/v4/MarcoV4.tsx.
- v6.2 (aprobada por Otto, 17 dic 2026; lienzo «Radar Guatecompras v6.1 · propuesta», página «v6.2»): Inicio, Bandeja y Detalle siguen la v6.2; el resto de pantallas toma solo los tokens v6. Tokens v6 en apps/web/app/tokens.css: tinta #0F1A3D, Archivo en títulos y Atkinson Hyperlegible Next en texto, cifras en tinta (sin maíz ni cochinilla en cifras). Estilos v6.2 de encabezado y regla en apps/web/app/v4.css; regla de montos en components/v4/Regla.tsx (banda p25–p75, mediana y línea punteada del límite de compra directa, Q90,000).
- v6.2, contenido: cada fila de la bandeja lleva solo lo que la distingue; la nota de cómo se calcula el monto va una vez, al final. Entidades y unidades con aNombre (packages/core/src/titulo.ts). Bandeja por relevancia (palabra en el título primero; las demás aparte, con la razón) y pestaña «Abiertos» por defecto (la API sigue abriendo en «nuevas» con búsqueda y ordena por fecha).
- Jade = Oportunidades, añil = Análisis (solo primario y pestaña activa). Azul solo enlaces y foco. Estado = punto + texto. Íconos de 1.8 px junto a texto. Objetivos de 44 px, foco de 3 px, sin scroll horizontal a 390 px.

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
