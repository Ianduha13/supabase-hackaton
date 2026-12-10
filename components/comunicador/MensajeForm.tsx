"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Tablero } from "@/lib/comunicador/dominio";
import { comunicadorWeb } from "@/lib/comunicador/web";

const extensiones: Record<string, string> = {
  "audio/webm": "webm", "audio/mp4": "mp4", "audio/ogg": "ogg", "audio/wav": "wav",
};

export function MensajeForm({ tablero }: { tablero: Tablero }) {
  const [texto, setTexto] = useState("");
  const [audio, setAudio] = useState<File>();
  const [grabando, setGrabando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [estado, setEstado] = useState("");
  const [error, setError] = useState("");
  const grabador = useRef<MediaRecorder | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const activo = useRef(true);

  useEffect(() => {
    activo.current = true;
    return () => {
      activo.current = false;
      clearTimeout(temporizador.current);
      if (grabador.current?.state === "recording") grabador.current.stop();
    };
  }, []);

  async function grabar() {
    if (grabador.current?.state === "recording") {
      grabador.current.stop();
      return;
    }
    setError("");
    setEstado("");
    if (!navigator.mediaDevices?.getUserMedia || !("MediaRecorder" in window)) {
      setError("El micrófono necesita una conexión segura. También podés escribir.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!activo.current) { stream.getTracks().forEach((track) => track.stop()); return; }
      let recorder: MediaRecorder;
      try { recorder = new MediaRecorder(stream); }
      catch (error) { stream.getTracks().forEach((track) => track.stop()); throw error; }
      const partes: Blob[] = [];
      grabador.current = recorder;
      recorder.ondataavailable = ({ data }) => { if (data.size) partes.push(data); };
      recorder.onstop = () => {
        clearTimeout(temporizador.current);
        stream.getTracks().forEach((track) => track.stop());
        if (!activo.current) return;
        setGrabando(false);
        const tipo = (recorder.mimeType || partes[0]?.type || "audio/webm").split(";")[0];
        const archivo = new File(partes, `mensaje.${extensiones[tipo] ?? "webm"}`, { type: tipo });
        if (!archivo.size || archivo.size > 3_000_000) { setError("Probá con un audio más corto."); return; }
        setAudio(archivo);
        setTexto("");
        setEstado("Audio listo para enviar.");
      };
      recorder.start();
      setGrabando(true);
      temporizador.current = setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, 15_000);
    } catch {
      setError("No pudimos usar el micrófono. También podés escribir.");
    }
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enviando || grabando || (!texto.trim() && !audio)) return;
    setEnviando(true);
    setError("");
    setEstado("");
    const datos = new FormData();
    if (texto.trim()) datos.set("texto", texto);
    else if (audio) datos.set("audio", audio);
    try {
      await comunicadorWeb().enviarMensaje(tablero, datos);
      setTexto("");
      setAudio(undefined);
      setEstado("Mensaje enviado.");
    } catch (error) {
      setError(error instanceof Error ? error.message : "No pudimos enviar el mensaje.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <details className="com-ajustes">
      <summary>Decile algo a {tablero.persona}</summary>
      <form onSubmit={enviar}>
        <label>Mensaje
          <textarea rows={3} maxLength={300} value={texto} disabled={grabando || enviando}
            onChange={(evento) => { setTexto(evento.target.value); setAudio(undefined); setEstado(""); }} />
        </label>
        <button className="com-secundario" type="button" disabled={enviando} onClick={grabar}>
          {grabando ? "Terminar grabación" : "Grabar audio"}
        </button>
        <button className="com-primario" disabled={grabando || enviando || (!texto.trim() && !audio)}>
          {enviando ? "Enviando…" : "Enviar mensaje"}
        </button>
        {estado && <p role="status">{estado}</p>}
        {error && <p role="alert">{error}</p>}
      </form>
    </details>
  );
}
