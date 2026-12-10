import { ErrorHttp, errorRespuesta, servidor, verificarPlaca } from "@/lib/comunicador/servidor";

export async function GET(request: Request, { params }: { params: Promise<{ codigo: string }> }) {
  try {
    verificarPlaca(request);
    const { codigo } = await params;
    const desde = new URL(request.url).searchParams.get("desde") ?? "0";
    const ultimoId = Number(desde);
    if (!/^\d+$/.test(desde) || !Number.isSafeInteger(ultimoId)) throw new ErrorHttp(400, "Mensaje inválido.");
    const { casos } = servidor();
    const tablero = await casos.buscarTablero(codigo);
    if (!tablero) throw new ErrorHttp(404, "No está esta familia.");
    return Response.json(await casos.leerMensajes(tablero, ultimoId));
  } catch (error) { return errorRespuesta(error); }
}
