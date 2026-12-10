import type { Franja, Miembro, Pictograma, Tablero, Voz } from "./dominio";

type EstadoFoto = Pictograma["estado"];
export type Candidato = { id: number; etiqueta: string; imagen: string };
export type Avatar = Miembro & {
  imagen: string | null; estado: EstadoFoto | null; etiqueta: string | null; encargo: string | null;
};
export type Ajustes = { pictogramas: Pictograma[]; avatares: Avatar[] };

export type DestinoFoto = { tipo: "tablero" } | { tipo: "miembro"; id: string };
export type DestinoEncargo = { tipo: DestinoFoto["tipo"]; id: string; encargo: string };

type Encargo = { id: string; destino: DestinoFoto; path: string };
type DatosPictograma = { estado: "listo"; imagen: string; catalogo?: number } | { estado: "error" };

export type PersistenciaPersonalizacion = {
  leer(): Promise<Ajustes>;
  vencerPendientes(): Promise<void>;
  reservar(encargo: Encargo, etiqueta: string): Promise<boolean>;
  leerEtiqueta(destino: DestinoEncargo): Promise<string | null>;
  terminar(destino: DestinoEncargo, estadoAnterior: EstadoFoto, valor: DatosPictograma): Promise<boolean>;
  guardarVoz(voz: Voz): Promise<void>;
  guardarEstilo(estilo: string): Promise<void>;
  guardarFranja(id: string, franja: Franja): Promise<boolean>;
};

type Archivos = {
  guardarOriginal(path: string, foto: File): Promise<void>;
  quitarOriginal(path: string): Promise<void>;
  publicarPng(path: string, imagen: Uint8Array): Promise<string>;
  quitarPng(path: string): Promise<void>;
};

export const franjas = { siempre: "Siempre", manana: "Mañana", tarde: "Tarde", noche: "Noche" } as const;
export const tiposFoto = ["image/jpeg", "image/png", "image/webp"] as const;
export const maxFoto = 4 * 1024 * 1024;

export class ErrorPersonalizacion extends Error {
  constructor(public estado: number, mensaje: string) { super(mensaje); }
}

export function validarVoz(voz: Voz): Voz {
  const idioma = voz.idioma.trim();
  let valido = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(idioma) && idioma.length <= 40;
  try { Intl.getCanonicalLocales(idioma); } catch { valido = false; }
  if (!valido || [...voz.nombre].length > 200 || !(voz.velocidad >= 0.5 && voz.velocidad <= 2) || !(voz.tono >= 0 && voz.tono <= 2)) {
    throw new ErrorPersonalizacion(400, "Revisá el idioma, la velocidad y el tono de la voz.");
  }
  return { ...voz, idioma };
}

export function crearPersonalizacion({
  tablero, persistencia, archivos, generar, buscar, nuevoId,
}: {
  tablero: Tablero;
  persistencia: PersistenciaPersonalizacion;
  archivos: Archivos;
  generar: (foto: File) => Promise<Uint8Array | null>;
  buscar: (palabra: string) => Promise<Candidato[]>;
  nuevoId: () => string;
}) {
  async function candidatos(destino: DestinoEncargo, busqueda: string) {
    await persistencia.vencerPendientes();
    const etiqueta = await persistencia.leerEtiqueta(destino);
    if (!etiqueta) throw new ErrorPersonalizacion(409, "Este encargo cambió. Volvé a abrir los ajustes.");
    const palabra = busqueda.trim() || etiqueta;
    if ([...palabra].length > 40) throw new ErrorPersonalizacion(400, "La búsqueda admite hasta 40 caracteres.");
    return (await buscar(palabra)).slice(0, 12);
  }

  return {
    async leer() {
      await persistencia.vencerPendientes();
      return persistencia.leer();
    },
    async encargar(foto: File, etiqueta: string, destino: DestinoFoto) {
      const limpia = etiqueta.trim();
      if (!limpia || [...limpia].length > 40) throw new ErrorPersonalizacion(400, "Poné un nombre de hasta 40 caracteres.");
      if (!foto.size || foto.size > maxFoto || !tiposFoto.some((tipo) => tipo === foto.type) || !await pareceFoto(foto)) {
        throw new ErrorPersonalizacion(400, "Elegí una foto JPG, PNG o WebP de hasta 4 MB.");
      }

      await persistencia.vencerPendientes();
      const id = nuevoId();
      const extension = foto.type === "image/jpeg" ? "jpg" : foto.type.slice(6);
      const encargo = { id, destino, path: `${tablero.id}/${id}.${extension}` };
      await archivos.guardarOriginal(encargo.path, foto);
      if (!await persistencia.reservar(encargo, limpia)) {
        await archivos.quitarOriginal(encargo.path).catch(() => {});
        throw new ErrorPersonalizacion(409, destino.tipo === "tablero"
          ? "El tablero ya tiene ocupado todo el espacio para dibujos."
          : "No encontramos ese miembro o su dibujo se está creando.");
      }

      const objetivo = { tipo: destino.tipo, id: destino.tipo === "tablero" ? id : destino.id, encargo: id };
      return {
        id,
        async generar() {
          const caminoPng = `${tablero.id}/${id}.png`;
          let valor: DatosPictograma = { estado: "error" };
          try {
            const png = await generar(foto);
            if (png && esPngCuadrado(png)) {
              const imagen = await archivos.publicarPng(caminoPng, png);
              valor = { estado: "listo", imagen };
            }
          } catch { /* El encargo se puede completar con el catálogo. */ }
          if (!await persistencia.terminar(objetivo, "generando", valor) && valor.estado === "listo") {
            await archivos.quitarPng(caminoPng);
          }
        },
      };
    },
    candidatos,
    async elegir(destino: DestinoEncargo, busqueda: string, id: number) {
      const candidato = (await candidatos(destino, busqueda)).find((opcion) => opcion.id === id);
      if (!candidato) throw new ErrorPersonalizacion(400, "Elegí uno de los dibujos de la búsqueda.");
      if (!await persistencia.terminar(destino, "error", { estado: "listo", imagen: candidato.imagen, catalogo: id })) {
        throw new ErrorPersonalizacion(409, "Este encargo ya cambió.");
      }
    },
    guardarVoz: (voz: Voz) => persistencia.guardarVoz(validarVoz(voz)),
    async guardarEstilo(estilo: string) {
      if ([...estilo].length > 300) throw new ErrorPersonalizacion(400, "La forma de hablar admite hasta 300 caracteres.");
      await persistencia.guardarEstilo(estilo.trim());
    },
    async guardarFranja(id: string, franja: string) {
      if (!Object.hasOwn(franjas, franja)) throw new ErrorPersonalizacion(400, "Elegí una franja válida.");
      if (!await persistencia.guardarFranja(id, franja as Franja)) {
        throw new ErrorPersonalizacion(404, "Solo los dibujos de contenido tienen franja horaria.");
      }
    },
  };
}

const firmaPng = [137, 80, 78, 71, 13, 10, 26, 10];
const tieneFirma = (datos: Uint8Array, firma: number[], inicio = 0) =>
  firma.every((byte, i) => datos[inicio + i] === byte);

async function pareceFoto(foto: File) {
  const datos = new Uint8Array(await foto.slice(0, 12).arrayBuffer());
  if (foto.type === "image/jpeg") return tieneFirma(datos, [255, 216, 255]);
  if (foto.type === "image/png") return tieneFirma(datos, firmaPng);
  return tieneFirma(datos, [82, 73, 70, 70]) && tieneFirma(datos, [87, 69, 66, 80], 8);
}

function esPngCuadrado(datos: Uint8Array) {
  if (datos.length < 33 || !tieneFirma(datos, firmaPng) || !tieneFirma(datos, [73, 72, 68, 82], 12)) return false;
  const cabecera = new DataView(datos.buffer, datos.byteOffset, datos.byteLength);
  const ancho = cabecera.getUint32(16);
  return ancho > 0 && ancho === cabecera.getUint32(20) && (datos[25] === 4 || datos[25] === 6);
}
