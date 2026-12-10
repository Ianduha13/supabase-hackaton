"use client";

import { useEffect, useRef, useState } from "react";
import { celdasContenido, combinarPedidos, maxSeleccion, type Mensaje, type Pedido, type Pictograma } from "@/lib/comunicador/dominio";
import { comunicadorWeb } from "@/lib/comunicador/web";
import { avisoMs, Credito, Dibujo, Espera, etiquetaFuente, Tildes, useAviso } from "./Compartido";

type Lectura = Awaited<ReturnType<ReturnType<typeof comunicadorWeb>["leerTablero"]>>;

export function TableroWeb({ codigo }: { codigo: string }) {
  const [lectura, setLectura] = useState<Lectura>();
  const [seleccion, setSeleccion] = useState<Pictograma[]>([]);
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [mensaje, setMensaje] = useState<Mensaje>();
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [realtime, setRealtime] = useState(true);
  const envioEnCurso = useRef(false);

  useEffect(() => {
    let activo = true;
    let parar: (() => void) | undefined;
    let refresco = 0;
    const cargar = async () => {
      const lecturaId = ++refresco;
      try {
        const datos = await comunicadorWeb().leerTablero(codigo);
        if (!activo) return;
        if (lecturaId === refresco) setLectura(datos);
        if (datos && !parar) {
          const agregar = (nuevos: Pedido[]) => setPedidos((actuales) => combinarPedidos(actuales, nuevos));
          parar = comunicadorWeb().observarPedidos(datos.tablero, {
            conectado: () => setRealtime(true),
            desconectado: () => setRealtime(false),
            error: () => setRealtime(false),
            lista: agregar,
            pedido: (pedido) => { agregar([pedido]); void cargar(); },
            mensaje: (nuevo) => setMensaje((anterior) => !anterior || nuevo.id > anterior.id ? nuevo : anterior),
            tablero: () => { void cargar(); },
          });
        }
      } catch {
        if (activo) setError("No pudimos cargar el tablero. Recargá para reintentar.");
      }
    };
    void cargar();
    const timer = setInterval(cargar, 30_000);
    return () => { activo = false; parar?.(); clearInterval(timer); };
  }, [codigo]);

  const ultimo = pedidos[0];
  const llegadaEn = ultimo?.estado === "voy" && ultimo.tomadoEn ? Date.parse(ultimo.tomadoEn) : 0;
  const mensajeEn = mensaje ? Date.parse(mensaje.creadoEn) : 0;
  const avisoHasta = Math.max(llegadaEn, mensajeEn) + avisoMs;
  const avisoActivo = useAviso(avisoHasta);

  if (lectura === null) return <Espera texto="No está esta familia." />;
  if (!lectura) return <Espera texto={error || "Cargando tablero…"} />;
  const { tablero, zonas } = lectura;

  function tocar(picto: Pictograma) {
    if (envioEnCurso.current) return;
    setError("");
    setSeleccion((actual) => {
      if (actual.some((entrada) => entrada.id === picto.id)) return actual.filter((entrada) => entrada.id !== picto.id);
      return actual.length < maxSeleccion ? [...actual, picto] : actual;
    });
  }

  async function enviar() {
    if (!seleccion.length || envioEnCurso.current) return;
    envioEnCurso.current = true;
    setEnviando(true);
    setError("");
    try {
      const resultado = await comunicadorWeb().enviar(tablero.codigo, seleccion.map((picto) => picto.id));
      if (resultado.estado === "enviado") {
        setPedidos((actuales) => combinarPedidos(actuales, [resultado.pedido]));
        setSeleccion([]);
      } else {
        setError(resultado.estado === "seleccion_invalida"
          ? "Algún dibujo ya no está disponible. Revisá la selección."
          : "No pudimos enviar el pedido. Probá de nuevo.");
      }
    } finally {
      envioEnCurso.current = false;
      setEnviando(false);
    }
  }

  function celda(picto: Pictograma) {
    const elegido = seleccion.some((entrada) => entrada.id === picto.id);
    return (
      <button key={picto.id} className="com-picto" type="button" aria-pressed={elegido} onClick={() => tocar(picto)}
        disabled={enviando || (!elegido && seleccion.length === maxSeleccion)} data-urgente={picto.urgente}>
        <Dibujo imagen={picto.imagen} etiqueta={picto.etiqueta} />
        <span>{picto.etiqueta}</span>
      </button>
    );
  }

  return (
    <main className="com-pantalla">
      <div className="com-tablero" inert={avisoActivo}>
        <h1 className="com-solo-lector">{tablero.nombre}</h1>
        <section aria-label="Pictogramas principales" className="com-fila com-nucleo">{zonas.nucleo.map(celda)}</section>
        <section aria-label="Contenido" className="com-fila com-contenido">
          {zonas.contenido.map(celda)}
          {Array.from({ length: celdasContenido - zonas.contenido.length }, (_, i) => <span key={i} className="com-celda-vacia" aria-hidden="true" />)}
        </section>
        <section aria-label="Emociones" className="com-fila com-emociones">{zonas.emocion.map(celda)}</section>
        <div className="com-seleccion" aria-label="Selección" aria-live="polite">
          {seleccion.map((picto) => <button key={picto.id} type="button" disabled={enviando} onClick={() => tocar(picto)} aria-label={`Quitar ${picto.etiqueta}`}>{picto.etiqueta} ×</button>)}
          <span className="com-limite">{seleccion.length}/{maxSeleccion}</span>
        </div>
        <button className="com-primario com-enviar" type="button" disabled={!seleccion.length || enviando} onClick={enviar}>{enviando ? "Enviando…" : "Enviar"}</button>
      </div>
      <div className="com-estado" aria-live="polite" inert={avisoActivo}>
        {ultimo && <><Tildes pedido={ultimo} /><p>{ultimo.frase} <small> · {etiquetaFuente[ultimo.fuente]}</small></p></>}
        {error && <p role="alert">{error}</p>}
        {!realtime && <p>Reconectando con tu familia…</p>}
        <Credito />
      </div>
      {avisoActivo && (mensaje && mensajeEn > llegadaEn
        ? <section className="com-aviso com-mensaje" aria-live="assertive">
            <div className="com-conceptos">{mensaje.conceptos.map((concepto, i) => <div key={i}><Dibujo imagen={concepto.imagen} etiqueta={concepto.palabra} /><span>{concepto.palabra}</span></div>)}</div>
            <h2>{mensaje.texto}</h2>
          </section>
        : ultimo?.tomadoNombre && <section className="com-aviso com-llegada" aria-live="assertive">
            <Dibujo imagen={ultimo.tomadoImagen} etiqueta={ultimo.tomadoNombre} /><h2>Viene {ultimo.tomadoNombre}</h2>
          </section>)}
    </main>
  );
}
