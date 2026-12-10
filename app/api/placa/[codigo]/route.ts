import { ErrorHttp, errorRespuesta, servidor, verificarPlaca } from "@/lib/comunicador/servidor";

export async function GET(request: Request, { params }: { params: Promise<{ codigo: string }> }) {
  try {
    verificarPlaca(request);
    const { codigo } = await params;
    const lectura = await servidor().casos.leerTablero(codigo);
    if (!lectura) throw new ErrorHttp(404, "No está esta familia.");
    return Response.json(lectura);
  } catch (error) { return errorRespuesta(error); }
}
