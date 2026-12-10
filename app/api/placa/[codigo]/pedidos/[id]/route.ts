import { ErrorHttp, errorRespuesta, servidor, verificarPlaca } from "@/lib/comunicador/servidor";

export async function GET(request: Request, { params }: { params: Promise<{ codigo: string; id: string }> }) {
  try {
    verificarPlaca(request);
    const { codigo, id } = await params;
    const pedidoId = Number(id);
    if (!/^\d+$/.test(id) || !Number.isSafeInteger(pedidoId) || pedidoId < 1) throw new ErrorHttp(400, "Pedido inválido.");
    const { casos } = servidor();
    const tablero = await casos.buscarTablero(codigo);
    if (!tablero) throw new ErrorHttp(404, "No está esta familia.");
    const pedido = await casos.leerPedido(tablero, pedidoId);
    if (!pedido) throw new ErrorHttp(404, "No está este pedido.");
    return Response.json(pedido);
  } catch (error) { return errorRespuesta(error); }
}
