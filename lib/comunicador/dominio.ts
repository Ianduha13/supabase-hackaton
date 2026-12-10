export const zonaHoraria = "America/Argentina/Buenos_Aires";
export const maxSeleccion = 3;
export const celdasContenido = 6;

export const roles = {
  mama: "Mamá", papa: "Papá", hermana: "Hermana", hermano: "Hermano",
  acompanante: "Acompañante", maestra: "Maestra", familia: "Familia", otro: "Otro",
} as const;

export type Rol = keyof typeof roles;
export type Franja = "siempre" | "manana" | "tarde" | "noche";
export type Voz = { idioma: string; velocidad: number; tono: number; nombre: string };
export type Tablero = { id: string; codigo: string; nombre: string; persona: string; estilo: string; voz: Voz };
export type Pictograma = {
  id: string;
  zona: "nucleo" | "contenido" | "emocion";
  posicion: number;
  etiqueta: string;
  frase: string;
  imagen: string | null;
  urgente: boolean;
  franja: Franja;
  estado: "listo" | "generando" | "error";
};
export type Zonas = { nucleo: Pictograma[]; contenido: Pictograma[]; emocion: Pictograma[] };
export type Miembro = { id: string; nombre: string; rol: Rol };
export type Estado = "enviado" | "visto" | "voy";
export type Fuente = "pictograma" | "modelo" | "palabras";
export type Origen = "tablero" | "placa";
export type Frase = { texto: string; fuente: Fuente };
export type Pedido = {
  id: number;
  pictogramaIds: string[];
  etiquetas: string[];
  frase: string;
  fuente: Fuente;
  urgente: boolean;
  origen: Origen;
  estado: Estado;
  vistoEn: string | null;
  vistoPor: string | null;
  tomadoPor: string | null;
  tomadoNombre: string | null;
  tomadoImagen: string | null;
  tomadoEn: string | null;
  creadoEn: string;
};
export type Concepto = { palabra: string; imagen: string | null };
export type Mensaje = { id: number; miembroId: string; texto: string; conceptos: Concepto[]; creadoEn: string };

const fechaArgentina = new Intl.DateTimeFormat("en-CA", {
  timeZone: zonaHoraria, year: "numeric", month: "2-digit", day: "2-digit",
});
const horaArgentina = new Intl.DateTimeFormat("es-AR", {
  timeZone: zonaHoraria, hour: "numeric", hourCycle: "h23",
});
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export const normalizarCodigo = (codigo: string) => codigo.trim().toUpperCase();
export const codigoValido = (codigo: string) => /^[A-Z0-9]{4,8}$/.test(codigo);
export function fechaLocal(instante: Date) {
  const partes = fechaArgentina.formatToParts(instante);
  const valor = (tipo: "year" | "month" | "day") => partes.find((parte) => parte.type === tipo)?.value;
  return `${valor("year")}-${valor("month")}-${valor("day")}`;
}

export function inicioDiaLocal(instante: Date) {
  const fecha = fechaLocal(instante);
  const desplazamiento = new Intl.DateTimeFormat("en-CA", { timeZone: zonaHoraria, timeZoneName: "longOffset" });
  const desfase = (momento: Date) => desplazamiento.formatToParts(momento)
    .find((parte) => parte.type === "timeZoneName")?.value.slice(3) || "Z";
  const estimado = new Date(`${fecha}T00:00:00${desfase(instante)}`);
  return new Date(`${fecha}T00:00:00${desfase(estimado)}`);
}

export function franjaLocal(instante: Date): Franja {
  const hora = Number(horaArgentina.format(instante));
  if (hora >= 6 && hora < 12) return "manana";
  if (hora >= 12 && hora < 20) return "tarde";
  return "noche";
}

export function ordenarTablero(pictogramas: Pictograma[], instante: Date, usos: ReadonlyMap<string, number>): Zonas {
  const franja = franjaLocal(instante);
  const vigencia = (picto: Pictograma) => Number(picto.franja === "siempre" || picto.franja === franja);
  const listos = pictogramas.filter((picto) => picto.estado === "listo").sort((a, b) => a.posicion - b.posicion);
  return {
    nucleo: listos.filter((picto) => picto.zona === "nucleo"),
    contenido: listos.filter((picto) => picto.zona === "contenido").sort((a, b) =>
      vigencia(b) - vigencia(a) || (usos.get(b.id) ?? 0) - (usos.get(a.id) ?? 0) || a.posicion - b.posicion
    ).slice(0, celdasContenido),
    emocion: listos.filter((picto) => picto.zona === "emocion"),
  };
}

export function seleccionValida(ids: unknown): ids is string[] {
  return Array.isArray(ids) && ids.length >= 1 && ids.length <= maxSeleccion &&
    ids.every((id) => typeof id === "string" && uuid.test(id)) && new Set(ids.map((id) => id.toLowerCase())).size === ids.length;
}

export function seleccionar(ids: string[], pictogramas: Pictograma[]) {
  if (!seleccionValida(ids)) return null;
  const disponibles = new Map(pictogramas.filter((picto) => picto.estado === "listo").map((picto) => [picto.id, picto]));
  const elegidos = ids.map((id) => disponibles.get(id.toLowerCase()));
  return elegidos.every((picto) => picto !== undefined) ? elegidos : null;
}

export function resolverFrase(pictogramas: Pictograma[], modelo?: string | null): Frase {
  if (pictogramas.length === 1) return { texto: pictogramas[0].frase, fuente: "pictograma" };
  const texto = modelo?.trim();
  return texto && [...texto].length <= 200
    ? { texto, fuente: "modelo" }
    : { texto: pictogramas.map((picto) => picto.etiqueta).join(" "), fuente: "palabras" };
}

export const esUrgente = (pictogramas: Pictograma[]) => pictogramas.some((picto) => picto.urgente);

const avance: Record<Estado, number> = { enviado: 0, visto: 1, voy: 2 };
export function combinarPedidos(actuales: Pedido[], nuevos: Pedido[]) {
  const porId = new Map(actuales.map((pedido) => [pedido.id, pedido]));
  for (const pedido of nuevos) {
    const anterior = porId.get(pedido.id);
    if (!anterior || avance[pedido.estado] >= avance[anterior.estado]) porId.set(pedido.id, pedido);
  }
  const ordenados = [...porId.values()].sort((a, b) => b.id - a.id);
  return ordenados.filter((pedido, indice) => indice < 40 || (pedido.urgente && pedido.estado !== "voy"));
}
