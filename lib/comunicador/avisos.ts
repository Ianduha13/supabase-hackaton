"use client";

let audio: AudioContext | undefined;

export function avisosActivados() {
  try { return localStorage.getItem("comunicador:avisos") === "si"; } catch { return false; }
}

export async function activarAvisos() {
  if ("AudioContext" in window) {
    audio ??= new AudioContext();
    await audio.resume();
  }
  try { localStorage.setItem("comunicador:avisos", "si"); } catch { /* Se activa para esta pestaña. */ }
}

export function sonarUrgente() {
  navigator.vibrate?.([150, 100, 150]);
  if (!("AudioContext" in window)) return;
  audio ??= new AudioContext();
  if (audio.state !== "running") void audio.resume().catch(() => {});
  const ahora = audio.currentTime;
  for (const espera of [0, 0.27]) {
    const tono = audio.createOscillator();
    const ganancia = audio.createGain();
    tono.frequency.value = 760;
    ganancia.gain.setValueAtTime(0.23, ahora + espera);
    ganancia.gain.exponentialRampToValueAtTime(0.001, ahora + espera + 0.16);
    tono.connect(ganancia).connect(audio.destination);
    tono.start(ahora + espera);
    tono.stop(ahora + espera + 0.17);
  }
}
