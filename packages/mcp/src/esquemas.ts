import { z } from "zod";

const texto = z.string().nullable();
const entero = z.number();

const cifraNumero = z.object({
  n: entero,
  mediana: z.number().nullable(),
  p25: z.number().nullable(),
  p75: z.number().nullable(),
  minimo: z.number().nullable(),
  maximo: z.number().nullable(),
});

const cifraConObservados = (valor: z.ZodType) =>
  z.object({
    n: entero,
    mediana: valor.nullable(),
    p25: valor.nullable(),
    p75: valor.nullable(),
    minimo: valor.nullable(),
    maximo: valor.nullable(),
    observados: z.array(valor),
  });

const plazo = z
  .object({
    n: entero,
    mediana: z.number().nullable(),
    p25: z.number().nullable(),
    p75: z.number().nullable(),
    minimo: z.number(),
    maximo: z.number(),
  })
  .nullable();

const parecidasBandeja = z
  .object({
    n: entero,
    mediana: texto,
    p25: texto,
    p75: texto,
    minimo: texto,
    maximo: texto,
  })
  .nullable();

export const respuestaOportunidades = z.object({
  filtros: z.object({
    q: texto,
    excluir: texto,
    departamento: z.array(z.string()),
    vista: z.enum(["nuevas", "todas"]),
    pagina: entero,
    limit: entero,
  }),
  total: entero,
  nuevas: entero,
  meses: entero,
  aviso: texto,
  compras: z.array(
    z.object({
      nog: z.string(),
      titulo: texto,
      entidad: texto,
      unidad: texto,
      departamento: texto,
      modalidad: texto,
      fecha_publicacion: texto,
      nueva: z.boolean(),
      coincide: z.array(z.string()),
      plazo,
      parecidas: parecidasBandeja,
      url_radar: z.string(),
      url_guatecompras: z.string(),
    }),
  ),
});

const compraParecida = z.object({
  nog: z.string(),
  titulo: texto,
  adjudicada: texto,
  proveedores: z.array(z.string()),
  dias_evaluacion: z.number().nullable(),
  ofertas: z.number().nullable(),
  monto_gtq: z.string(),
  url_radar: z.string(),
  url_guatecompras: z.string(),
});

export const respuestaOportunidad = z.object({
  nog: z.string(),
  titulo: texto,
  entidad: texto,
  unidad: texto,
  departamento: texto,
  modalidad: texto,
  estado: texto,
  fecha_publicacion: texto,
  cierre_ofertas: texto,
  cierre_estado: z.enum(["vigente", "deducido", "no_aplica", "sin_dato"]),
  categoria_aprox: texto,
  meses: entero,
  plazo,
  parecidas: z
    .object({
      n: entero,
      montos: cifraConObservados(z.string()),
      ofertas: cifraConObservados(z.number()),
      dias_evaluacion: cifraConObservados(z.number()),
      compras: z.array(compraParecida),
    })
    .nullable(),
  url_radar: z.string(),
  url_guatecompras: z.string(),
});

const resumen = z.object({
  n: entero,
  dias: cifraNumero,
  ofertas: cifraNumero,
  monto: cifraNumero,
  grupos: z.object({
    unidad: entero,
    proveedor: entero,
    producto: entero,
  }),
});

const proceso = z.object({
  nog: z.string(),
  tipo_numero: texto,
  titulo: texto,
  estado: texto,
  entidad: texto,
  unidad: texto,
  cierre: z.string(),
  adjudicacion: texto,
  dias_evaluacion: z.number(),
  ofertas: z.number().nullable(),
  oferta_min_gtq: texto,
  oferta_max_gtq: texto,
  monto_gtq: texto,
  url_radar: z.string(),
  url_guatecompras: z.string(),
});

const grupoAnalisis = z.object({
  clave: z.string(),
  nombre: texto,
  n: entero,
  dias: z.number().nullable(),
  ofertas: z.number().nullable(),
  monto: texto,
  ofertas_presentadas: z.number().nullable(),
});

export const respuestaAnalisis = z
  .object({
    filtros: z.object({
      q: texto,
      entidad: texto,
      unidad: texto,
      modalidad: texto,
      rubro: texto,
      departamento: texto,
      proveedor: texto,
      codigo_igss: texto,
      desde: texto,
      hasta: texto,
      pestana: z.enum(["procesos", "unidad", "proveedor", "producto"]),
      pagina: entero,
    }),
    resumen,
    aviso: texto,
    nota: z.string(),
    total: entero,
    procesos: z.array(proceso).optional(),
    sin_grupo: entero.optional(),
    grupos: z.array(grupoAnalisis).optional(),
  })
  .superRefine((valor, ctx) => {
    const tieneProcesos = valor.procesos !== undefined;
    const tieneGrupos = valor.grupos !== undefined;
    if (tieneProcesos === tieneGrupos) {
      ctx.addIssue({
        code: "custom",
        message: "La respuesta debe traer procesos o grupos",
      });
    }
  });

export const respuestaFicha = z
  .object({
    nog: z.string(),
    ocid: z.string(),
    titulo: texto,
    estado: texto,
    modalidad: texto,
    categoria: texto,
    fecha_publicacion: texto,
    cierre_ofertas: texto,
    cierre_estado: z.enum(["vigente", "deducido", "no_aplica", "sin_dato"]),
    fecha_adjudicacion: texto,
    dias_abierta: z.number().nullable(),
    dias_evaluacion: z.number().nullable(),
    n_ofertas: z.number().nullable(),
    oferta_min_gtq: texto,
    oferta_max_gtq: texto,
    tipo_numero: texto,
    categoria_aprox: texto,
    comprador: z.object({
      nit: texto,
      nombre: texto,
      unidad_gcuc: texto,
      unidad_nombre: texto,
      departamento: texto,
    }),
    oferentes: z.number().nullable(),
    mes_fuente: texto,
    items: z.array(
      z.object({
        id: texto,
        descripcion: texto,
        unspsc: texto,
        cantidad: texto,
        unidad: texto,
      }),
    ),
    adjudicaciones: z.array(
      z.object({
        id: texto,
        proveedor_id: texto,
        proveedor: texto,
        monto_gtq: texto,
        fecha: texto,
        estado: texto,
      }),
    ),
    indicadores: z.array(
      z.object({
        id: z.string(),
        titulo: z.string(),
        texto: z.string(),
        explicacion: z.string(),
        aviso: z.string(),
      }),
    ),
  })
  .passthrough();

const compraCercana = z.object({
  nog: z.string(),
  tipoNumero: texto,
  montoGtq: z.string(),
  fecha: z.string(),
  titulo: texto,
});

const grupoCercano = z.object({
  id: z.string(),
  ventana: entero,
  unidad: z.object({ gcuc: z.string(), nombre: texto }),
  entidad: z.object({ nit: texto, nombre: texto }),
  proveedor: z.object({
    id: z.string(),
    nit: z.string(),
    nombre: texto,
  }),
  codigoIgss: texto,
  n: entero,
  sumaGtq: z.string(),
  desde: z.string(),
  hasta: z.string(),
  minimoGtq: z.string(),
  maximoGtq: z.string(),
  medianaGtq: z.string(),
  cerca: entero,
  compras: z.array(compraCercana),
});

export const respuestaCercanas = z
  .object({
    nog: z.string().optional(),
    ventana: entero.optional(),
    total: entero.optional(),
    mostrados: entero.optional(),
    aviso: texto.optional(),
    grupos: z.array(grupoCercano),
  })
  .superRefine((valor, ctx) => {
    const deNog = valor.nog !== undefined;
    const deLista = valor.ventana !== undefined && valor.total !== undefined;
    if (deNog === deLista) {
      ctx.addIssue({
        code: "custom",
        message: "La respuesta debe ser la lista o los grupos de un NOG",
      });
    }
  });

export const respuestaSugerencias = z.object({
  sugerencias: z.array(
    z.object({
      valor: z.string(),
      nombre: z.string(),
    }),
  ),
});

/** La API devuelve un arreglo; la herramienta lo envuelve para el esquema. */
export const arregloSugerencias = z.array(
  z.object({ valor: z.string(), nombre: z.string() }),
);

export type Oportunidades = z.infer<typeof respuestaOportunidades>;
export type Oportunidad = z.infer<typeof respuestaOportunidad>;
export type Analisis = z.infer<typeof respuestaAnalisis>;
export type Ficha = z.infer<typeof respuestaFicha>;
export type Cercanas = z.infer<typeof respuestaCercanas>;
export type Sugerencias = z.infer<typeof respuestaSugerencias>;
