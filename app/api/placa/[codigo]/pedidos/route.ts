import { ErrorHttp, errorRespuesta, jsonObjeto, servidor, verificarPlaca } from "@/lib/comunicador/servidor";

export async function POST(request: Request, { params }: { params: Promise<{ codigo: string }> }) {
  try {
    verificarPlaca(request);
    const { codigo } = await params;
    const { ids } = await jsonObjeto(request);
    const resultado = await servidor().casos.enviarPedido(codigo, ids, "placa");
    if (resultado.estado === "seleccion_invalida") throw new ErrorHttp(400, "Selección inválida.");
    if (resultado.estado === "tablero_inexistente") throw new ErrorHttp(404, "No está esta familia.");
    if (resultado.estado === "no_se_pudo_enviar") throw new ErrorHttp(503, "No se pudo enviar.");
    return Response.json(resultado.pedido, { status: 201 });
  } catch (error) { return errorRespuesta(error); }
}
