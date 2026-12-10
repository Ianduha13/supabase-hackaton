import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { buscarCatalogo, generarPictograma } from "@/lib/comunicador/modelo";
import { crearPersonalizacion, ErrorPersonalizacion, type DestinoEncargo, type DestinoFoto } from "@/lib/comunicador/personalizacion";
import { personalizacionSupabase } from "@/lib/comunicador/personalizacionSupabase";
import { ErrorHttp, miembroServidor } from "@/lib/comunicador/servidor";

export const maxDuration = 120;

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function texto(datos: FormData, campo: string) {
  const valor = datos.get(campo);
  return typeof valor === "string" ? valor : "";
}

function identificador(datos: FormData, campo: string) {
  const valor = texto(datos, campo);
  if (!uuid.test(valor)) throw new ErrorPersonalizacion(400, "El dibujo o el miembro no es válido.");
  return valor;
}

function tipoDestino(datos: FormData): DestinoFoto["tipo"] {
  const destino = texto(datos, "destino");
  if (destino === "tablero" || destino === "miembro") return destino;
  throw new ErrorPersonalizacion(400, "Elegí dónde usar el dibujo.");
}

function destinoEncargo(datos: FormData): DestinoEncargo {
  const tipo = tipoDestino(datos);
  const id = identificador(datos, "id");
  return { tipo, id, encargo: tipo === "tablero" ? id : identificador(datos, "encargo") };
}

function numero(datos: FormData, campo: string) {
  return Number(texto(datos, campo).trim() || "NaN");
}

export async function POST(request: Request, { params }: { params: Promise<{ codigo: string }> }) {
  try {
    const { codigo } = await params;
    const { cliente, repo, casos, tablero, miembro } = await miembroServidor(request, codigo);
    const personalizar = crearPersonalizacion({
      tablero, ...personalizacionSupabase(cliente, repo, tablero, miembro),
      generar: generarPictograma, buscar: buscarCatalogo, nuevoId: randomUUID,
    });
    const datos = await request.formData().catch(() => {
      throw new ErrorPersonalizacion(400, "No pudimos leer los ajustes enviados.");
    });

    switch (texto(datos, "accion")) {
      case "leer":
        return Response.json(await personalizar.leer());
      case "foto": {
        const tipo = tipoDestino(datos);
        const destino: DestinoFoto = tipo === "tablero" ? { tipo } : { tipo, id: identificador(datos, "id") };
        const foto = datos.get("foto");
        if (!(foto instanceof File)) throw new ErrorPersonalizacion(400, "Elegí una foto.");
        const encargo = await personalizar.encargar(foto, texto(datos, "etiqueta"), destino);
        after(async () => {
          try { await encargo.generar(); }
          catch (error) { console.error("No se pudo completar el pictograma", encargo.id, error); }
        });
        return Response.json({ id: encargo.id, estado: "generando" }, { status: 202 });
      }
      case "buscar":
        return Response.json(await personalizar.candidatos(destinoEncargo(datos), texto(datos, "busqueda")));
      case "elegir":
        await personalizar.elegir(destinoEncargo(datos), texto(datos, "busqueda"), numero(datos, "catalogo"));
        return Response.json({ guardado: true });
      case "voz":
        await personalizar.guardarVoz({
          idioma: texto(datos, "idioma"), nombre: texto(datos, "nombre"),
          velocidad: numero(datos, "velocidad"), tono: numero(datos, "tono"),
        });
        return Response.json(await casos.buscarTablero(codigo));
      case "estilo":
        await personalizar.guardarEstilo(texto(datos, "estilo"));
        return Response.json(await casos.buscarTablero(codigo));
      case "franja":
        await personalizar.guardarFranja(identificador(datos, "id"), texto(datos, "franja"));
        return Response.json({ guardado: true });
      default:
        throw new ErrorPersonalizacion(400, "El ajuste no es válido.");
    }
  } catch (error) {
    if (error instanceof ErrorPersonalizacion) return Response.json({ error: error.message }, { status: error.estado });
    if (error instanceof ErrorHttp) return Response.json({ error: error.message }, { status: error.status });
    console.error("No se pudo personalizar el tablero.", error);
    return Response.json({ error: "No pudimos guardar el cambio. Probá de nuevo." }, { status: 500 });
  }
}
