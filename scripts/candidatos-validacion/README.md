# Candidatos para validación

Lista de proveedores frecuentes, de montos chicos, a partir de los paquetes OCDS mensuales de Guatecompras. Sirve para elegir a quién contactar. Los conteos son de adjudicaciones publicadas: no describen la conducta de nadie.

## Cómo correrlo

Desde la raíz del repositorio, con Node 22 y las dependencias ya instaladas (`pnpm install`):

```bash
pnpm tsx scripts/candidatos-validacion/generar.ts
```

El comando vuelve a dejar el mismo `salida/candidatos.csv` y `salida/candidatos.md` si los archivos publicados no cambiaron. Al final formatea el markdown con Prettier, que es lo que revisa `pnpm lint`. La segunda corrida reutiliza el JSON local cuando su SHA-256 coincide con el que publica Guatecompras.

Meses fijos: septiembre, octubre y noviembre de 2026 (`https://ocds.guatecompras.gt/file/json/2026/{9|10|11}`). Si un mes responde 204 o 404, se omite. El ZIP se abre con la misma función del ETL (`extraerJsonDelZip`); el ETL de producción no se modifica.

Los JSON quedan en `scripts/candidatos-validacion/descargas/` y esa carpeta está en `.gitignore`. Para forzar otra descarga, bórrala.

## Qué entra en la lista

Proveedor ganador: `awards[].suppliers[]` que también está en `parties[]` con rol `supplier`. Solo adjudicaciones `active`, en quetzales, con monto mayor a cero y fecha entre el 1 de septiembre y el 30 de noviembre de 2026 (hora de Guatemala).

Por proveedor (el identificador se usa solo en memoria para no partir el mismo nombre escrito de dos formas; no se escribe):

- nombre tal como aparece en OCDS
- tipo estimado: `empresa` si el nombre trae S.A., Sociedad Anónima, Ltda., Limitada, compañía u otra forma parecida; si no, `persona_individual`
- adjudicaciones, monto total y mediana
- instituciones distintas (el comprador, `buyer.name`, uniendo mayúsculas y tildes)
- categoría principal, dudosa cuando no se puede deducir
- 2 o 3 OCID de ejemplo

Filtros: entre 3 y 40 adjudicaciones, mediana menor a Q90,000, monto total del trimestre menor a Q600,000 y al menos 2 instituciones. Se excluyen bancos, aseguradoras, entidades públicas y distribuidoras grandes conocidas; la lista de nombres está en `seleccionar.ts`. Dentro de cada categoría se ordena por adjudicaciones y luego por instituciones. Hay como mucho 6 por categoría; si la lista llega a 40, cada categoría que entra trae entre 3 y 6. La empresa entra antes que la persona individual. El tope de la lista es 40: se llena puesto por puesto (el de más adjudicaciones de cada categoría, luego el segundo) y, si un puesto no cabe entero, se quedan los de más adjudicaciones.

La categoría reutiliza `categoriaDeUnspsc` del ETL (rubro aproximado, no la categoría oficial de Guatecompras). Si no hay código, se mira la descripción del ítem. «Otros» o una señal que no llega a la mayoría queda marcada como dudosa.

## Qué no hace

No busca ni guarda teléfonos, correos, direcciones, NIT, DPI ni personas de contacto. No entra a LinkedIn, Facebook, Google ni a guatecompras.gt. No redacta mensajes ni contacta a nadie. No toca Supabase, secretos ni el ETL de producción.
