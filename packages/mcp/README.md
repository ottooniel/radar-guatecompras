# radar-guatecompras-mcp

Servidor MCP para preguntarle a tu asistente por compras públicas de Guatemala. No trae un modelo: usa el que ya tienes en Claude Desktop, Claude Code, Cursor o VS Code. No tiene base de datos ni secretos. Cada consulta llama a la API pública de [Radar Guatecompras](https://radar-guatecompras.vercel.app).

Cita el NOG y te deja el enlace de Radar y el de Guatecompras.

## Herramientas

| Herramienta                  | Cuándo usarla                                                                                                        | Pregunta de ejemplo                                                               |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `buscar_oportunidades`       | Compras abiertas para ofertar, por palabras, exclusiones y departamentos                                             | ¿Qué compras abiertas de insumos de limpieza hay en Quetzaltenango?               |
| `ver_oportunidad`            | Detalle de una compra abierta: plazo habitual de esa unidad y compras parecidas                                      | ¿Cuánto suele tardar esa unidad en adjudicar?                                     |
| `explorar_compras`           | Cifras y tabla de compras adjudicadas, por proceso o agrupadas                                                       | ¿A qué proveedores les compró más el IGSS en noviembre y cuánto tardó en decidir? |
| `ver_proceso`                | Ficha de cualquier NOG: fechas, ofertas, adjudicaciones y proveedores                                                | ¿Qué ofertas y a qué proveedores se adjudicó el NOG 32781431?                     |
| `compras_cercanas`           | Compras directas de la misma unidad al mismo proveedor en pocos días que juntas pasan el límite de la compra directa | ¿Hay compras directas cercanas que sumen más de Q90,000?                          |
| `buscar_entidad_o_proveedor` | Pasar de un nombre al NIT o al código que piden los filtros                                                          | ¿Cuál es el NIT del IGSS?                                                         |

`compras_cercanas` es un indicador: describe datos publicados. No es una acusación.

La unidad de CAMIP 3 Zunil es el GCUC `52-154`. Un NIT suelto, como `735442` o `735442-K`, se puede usar en el filtro de proveedor: el servidor lo pasa a `GT-NIT-…`.

## Configuración

Hace falta Node.js 22. El paquete se arranca con `npx -y radar-guatecompras-mcp`. No pide token.

`RADAR_URL` es opcional. Si no la pones, consulta `https://radar-guatecompras.vercel.app`. Para probar contra un Radar local, `http://localhost:3000`, `http://127.0.0.1:3000` o `http://[::1]:3000`. Otro `http` se rechaza.

### Claude Desktop

En el archivo de configuración de Claude Desktop:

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

### Claude Code

```bash
claude mcp add radar-guatecompras -- npx -y radar-guatecompras-mcp
```

### Cursor

En `~/.cursor/mcp.json` (o el MCP del proyecto):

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

### VS Code

En `.vscode/mcp.json`:

```json
{
  "servers": {
    "radar-guatecompras": {
      "command": "npx",
      "args": ["-y", "radar-guatecompras-mcp"]
    }
  }
}
```

## Límites

- Cubre los meses cargados en Radar, no todo el histórico de Guatecompras.
- Adjudicado no es pagado. Radar no lee los PDF de Guatecompras (bases, actas, facturas).
- Si la compra está vigente, el cierre de ofertas no viene en los datos abiertos: consúltalo en Guatecompras.
- Los indicadores describen datos publicados. No son una acusación.
- Radar es independiente y no es un sitio oficial.

## Fuente y licencia

Los datos son los datos abiertos OCDS de Guatecompras (<https://ocds.guatecompras.gt/descarga-datos>), licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

El código de este paquete es MIT. Copyright (c) 2026 ottooniel. Ver [LICENSE](LICENSE).
