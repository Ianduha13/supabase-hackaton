"use client";

import { createClient } from "@supabase/supabase-js";
import { crearCasos, crearObservacion } from "./aplicacion";
import type { Tablero, Voz } from "./dominio";
import { presupuestoReal } from "./presupuesto";
import { cambiosSupabase, identidadSupabase, presenciaSupabase, repositorioSupabase } from "./supabase";

let web: ReturnType<typeof conectar>;

function hablar(texto: string, voz: Voz) {
  if (!("speechSynthesis" in window)) return;
  const frase = new SpeechSynthesisUtterance(texto);
  frase.lang = voz.idioma;
  frase.rate = voz.velocidad;
  frase.pitch = voz.tono;
  frase.voice = window.speechSynthesis.getVoices().find((opcion) => opcion.name === voz.nombre) ?? null;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(frase);
}

function conectar() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !clave) throw new Error("Falta configurar Supabase.");
  const cliente = createClient(url, clave);
  const repo = repositorioSupabase(cliente);
  const casos = crearCasos(repo, () => new Date(), async (_etiquetas, _estilo, signal, seleccion) => {
    const respuesta = await fetch("/api/comunicador/frase", {
      method: "POST", signal, headers: { "Content-Type": "application/json" },
      body: JSON.stringify(seleccion),
    });
    if (!respuesta.ok) return null;
    return (await respuesta.json()).texto;
  }, presupuestoReal, identidadSupabase(cliente));
  const observacion = crearObservacion(repo, cambiosSupabase(cliente), presenciaSupabase(cliente));

  async function escribir<T>(ruta: string, body: FormData): Promise<T> {
    const { data: { session } } = await cliente.auth.getSession();
    if (!session) throw new Error("Volvé a sumarte al círculo.");
    const respuesta = await fetch(ruta, {
      method: "POST", headers: { Authorization: `Bearer ${session.access_token}` }, body,
    });
    const datos = await respuesta.json();
    if (!respuesta.ok) throw new Error(datos.error ?? "No pudimos guardar el cambio.");
    return datos;
  }

  return {
    ...casos,
    ...observacion,
    async enviar(codigo: string, ids: string[]) {
      const resultado = await casos.enviarPedido(codigo, ids, "tablero");
      if (resultado.estado === "enviado") {
        try { hablar(resultado.pedido.frase, resultado.voz); } catch { /* El pedido ya quedó guardado. */ }
      }
      return resultado;
    },
    probarVoz(tablero: Tablero, voz: Voz) { hablar(`Hola, soy ${tablero.persona}`, voz); },
    voces() {
      if (!("speechSynthesis" in window)) return [];
      return window.speechSynthesis.getVoices();
    },
    observarVoces(cambiar: () => void) {
      window.speechSynthesis?.addEventListener("voiceschanged", cambiar);
      return () => window.speechSynthesis?.removeEventListener("voiceschanged", cambiar);
    },
    enviarMensaje: (tablero: Tablero, datos: FormData) => escribir(`/api/comunicador/${tablero.codigo}/mensaje`, datos),
    personalizar: <T>(tablero: Tablero, datos: FormData) => escribir<T>(`/api/comunicador/${tablero.codigo}/personalizacion`, datos),
    pictogramas: repo.pictogramas,
  };
}

export function comunicadorWeb() {
  return web ??= conectar();
}

export async function observarPortada(
  codigo: string,
  actualizar: (datos: NonNullable<Awaited<ReturnType<ReturnType<typeof conectar>["leerPortada"]>>>) => void,
  error: () => void,
) {
  const casos = comunicadorWeb();
  const tablero = await casos.buscarTablero(codigo);
  if (!tablero) { error(); return () => {}; }
  let miembros: Parameters<typeof casos.leerPortada>[1] = [];
  let version = 0;
  let activo = true;
  function refrescar() {
    const lectura = ++version;
    void casos.leerPortada(codigo, miembros).then((datos) => {
      if (activo && lectura === version && datos) actualizar(datos);
    }).catch(() => { if (activo) error(); });
  }
  refrescar();
  const pararPresencia = casos.anunciarPresencia(tablero, null, (presentes) => { miembros = presentes; refrescar(); });
  const pararPedidos = casos.observarPedidos(tablero, {
    pedido: refrescar, lista: refrescar, conectado: () => {}, desconectado: () => {}, error,
  });
  const reloj = setInterval(refrescar, 30_000);
  return () => { activo = false; pararPresencia(); pararPedidos(); clearInterval(reloj); };
}
