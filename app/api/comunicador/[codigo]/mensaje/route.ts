import { crearInterpretacion } from "@/lib/comunicador/mensajes";
import { buscarCatalogo, interpretarConModelo } from "@/lib/comunicador/modelo";
import { ErrorHttp, errorRespuesta, miembroServidor } from "@/lib/comunicador/servidor";
import { resultado } from "@/lib/comunicador/supabase";

export const maxDuration = 45;

export async function POST(request: Request, { params }: { params: Promise<{ codigo: string }> }) {
  try {
    const { codigo } = await params;
    const { cliente, tablero, miembro } = await miembroServidor(request, codigo);
    const body = await request.formData().catch(() => null);
    const texto = body?.get("texto");
    const audio = body?.get("audio");
    const entrada = typeof texto === "string" && texto.trim() && [...texto].length <= 300 ? texto.trim()
      : audio instanceof File && audio.size > 0 && audio.size <= 3_000_000 && /^audio\//.test(audio.type) ? audio : null;
    if (!entrada) throw new ErrorHttp(400, "Escribí un mensaje o grabá un audio corto.");

    const interpretar = crearInterpretacion(interpretarConModelo, buscarCatalogo, async (mensaje, conceptos) => {
      resultado(await cliente.from("mensajes").insert({
        tablero_id: tablero.id, miembro_id: miembro.id, texto: mensaje, conceptos,
      }));
    });
    if (!await interpretar(entrada)) throw new ErrorHttp(422, "No pudimos interpretar el mensaje. Probá de nuevo.");
    return Response.json({ enviado: true }, { status: 201 });
  } catch (error) { return errorRespuesta(error, "No pudimos enviar el mensaje."); }
}
