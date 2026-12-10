import { presupuestoReal } from "@/lib/comunicador/presupuesto";
import { seleccionar, seleccionValida } from "@/lib/comunicador/dominio";
import { componerConModelo } from "@/lib/comunicador/modelo";
import { errorRespuesta, jsonObjeto, servidor } from "@/lib/comunicador/servidor";

export async function POST(request: Request) {
  try {
    const { codigo, ids } = await jsonObjeto(request);
    if (typeof codigo !== "string" || !seleccionValida(ids) || ids.length === 1) {
      return Response.json({ texto: null }, { status: 400 });
    }
    const { casos, repo } = servidor();
    const tablero = await casos.buscarTablero(codigo);
    const seleccion = tablero && seleccionar(ids, await repo.pictogramas(tablero.id));
    if (!tablero || !seleccion) return Response.json({ texto: null }, { status: 404 });
    const texto = await presupuestoReal(4000, (signal) => componerConModelo(
      seleccion.map((picto) => picto.etiqueta), tablero.estilo, AbortSignal.any([signal, request.signal]), { codigo, ids },
    ));
    return Response.json({ texto });
  } catch (error) { return errorRespuesta(error); }
}
