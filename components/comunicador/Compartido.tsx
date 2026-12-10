"use client";

import { useEffect, useState } from "react";
import type { Pedido } from "@/lib/comunicador/dominio";
import "./superficies.css";

export const etiquetaFuente = { pictograma: "Pictograma", modelo: "Modelo", palabras: "Palabras juntas" };
export const avisoMs = 8000;

export function Credito() {
  return <footer className="com-credito">Pictogramas: ARASAAC (Gobierno de Aragón), autor Sergio Palao, licencia CC BY-NC-SA, <a href="https://arasaac.org">arasaac.org</a></footer>;
}

export function Espera({ texto }: { texto: string }) {
  return <main className="com-pantalla"><div className="com-panel"><p role="status">{texto}</p><a href="/">Volver a la portada</a><Credito /></div></main>;
}

export function Dibujo({ imagen, etiqueta }: { imagen: string | null; etiqueta: string }) {
  const [error, setError] = useState<string | null>(null);
  return imagen && error !== imagen
    ? <img src={imagen} alt="" draggable={false} onError={() => setError(imagen)} />
    : <span className="com-inicial" aria-hidden="true">{etiqueta.charAt(0)}</span>;
}

export function Tildes({ pedido }: { pedido: Pedido }) {
  const texto = pedido.estado === "enviado" ? "Enviado a tu familia" : pedido.estado === "visto" ? "Visto" : `Viene ${pedido.tomadoNombre}`;
  return <span className="com-tildes"><span aria-hidden="true">{pedido.estado === "enviado" ? "✓" : "✓✓"}</span> {texto}</span>;
}

export function useAviso(hasta: number | undefined) {
  const [vencido, setVencido] = useState<number>();
  useEffect(() => {
    if (!hasta) return;
    const timer = setTimeout(() => setVencido(hasta), Math.max(0, hasta - Date.now()));
    return () => clearTimeout(timer);
  }, [hasta]);
  return Boolean(hasta && hasta !== vencido && hasta > Date.now());
}
