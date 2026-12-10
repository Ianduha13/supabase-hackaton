import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { crearCasos } from "./aplicacion";
import { componerConModelo } from "./modelo";
import { presupuestoReal } from "./presupuesto";
import { repositorioSupabase } from "./supabase";

export class ErrorHttp extends Error {
  constructor(public readonly status: number, mensaje: string) { super(mensaje); }
}

export function servidor() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !clave) throw new ErrorHttp(503, "El servicio todavía no está configurado.");
  const cliente = createClient(url, clave, { auth: { autoRefreshToken: false, persistSession: false } });
  const repo = repositorioSupabase(cliente);
  const casos = crearCasos(repo, () => new Date(), componerConModelo, presupuestoReal);
  return { cliente, repo, casos };
}

export async function miembroServidor(request: Request, codigo: string) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) throw new ErrorHttp(401, "Volvé a sumarte al círculo.");
  const recursos = servidor();
  const { cliente, repo, casos } = recursos;
  const { data, error } = await cliente.auth.getUser(token);
  if (error || !data.user) throw new ErrorHttp(401, "Volvé a sumarte al círculo.");
  const tablero = await casos.buscarTablero(codigo);
  if (!tablero) throw new ErrorHttp(404, "No está esta familia.");
  const miembro = await repo.miembro(tablero.id, data.user.id);
  if (!miembro) throw new ErrorHttp(403, "Sumate a esta familia para continuar.");
  return { ...recursos, tablero, miembro };
}

export function verificarPlaca(request: Request) {
  const esperada = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!esperada) throw new ErrorHttp(503, "El servicio todavía no está configurado.");
  const recibida = Buffer.from(request.headers.get("apikey") ?? "");
  const correcta = Buffer.from(esperada);
  if (recibida.length !== correcta.length || !timingSafeEqual(recibida, correcta)) {
    throw new ErrorHttp(401, "Falta la clave pública del proyecto.");
  }
}

export function errorRespuesta(error: unknown, mensaje = "No pudimos completar la operación.") {
  if (error instanceof ErrorHttp) return Response.json({ error: error.message }, { status: error.status });
  return Response.json({ error: mensaje }, { status: 500 });
}

export async function jsonObjeto(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ErrorHttp(400, "Datos inválidos.");
  return body as Record<string, unknown>;
}
