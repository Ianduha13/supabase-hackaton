"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { roles, type Tablero, type Voz } from "@/lib/comunicador/dominio";
import { franjas, maxFoto, tiposFoto, validarVoz, type Ajustes, type Candidato, type DestinoEncargo } from "@/lib/comunicador/personalizacion";
import { comunicadorWeb } from "@/lib/comunicador/web";
import { Dibujo } from "./Compartido";
import "./personalizacion.css";

function datosAjuste(accion: string, campos: Record<string, string> = {}) {
  const datos = new FormData();
  datos.set("accion", accion);
  for (const [clave, valor] of Object.entries(campos)) datos.set(clave, valor);
  return datos;
}

function avisoError(error: unknown) {
  return error instanceof Error ? error.message : "No pudimos guardar el cambio. Probá de nuevo.";
}

export function Personalizacion({ tablero, cambiarTablero }: { tablero: Tablero; cambiarTablero: (valor: Tablero) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [ajustes, setAjustes] = useState<Ajustes>();
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [trabajo, setTrabajo] = useState("");
  const [voces, setVoces] = useState<SpeechSynthesisVoice[]>([]);
  const [voz, setVoz] = useState<Voz>(tablero.voz);
  const [destino, setDestino] = useState("tablero");
  const lectura = useRef(0);
  const guardando = useRef(false);

  const refrescar = useCallback(async () => {
    const actual = ++lectura.current;
    try {
      const datos = await comunicadorWeb().personalizar<Ajustes>(tablero, datosAjuste("leer"));
      if (actual === lectura.current) setAjustes(datos);
    } catch (error) {
      if (actual === lectura.current) setError(avisoError(error));
    }
  }, [tablero]);

  useEffect(() => {
    if (!abierto) return;
    const casos = comunicadorWeb();
    const cargarVoces = () => setVoces(casos.voces());
    cargarVoces();
    void refrescar();
    const dejarVoces = casos.observarVoces(cargarVoces);
    const dejarCambios = casos.observarPedidos(tablero, {
      tablero: refrescar, conectado: refrescar, desconectado() {}, lista() {}, error() {},
    });
    return () => { ++lectura.current; dejarVoces(); dejarCambios(); };
  }, [abierto, refrescar, tablero]);

  const generando = ajustes?.pictogramas.some((picto) => picto.estado === "generando") ||
    ajustes?.avatares.some((persona) => persona.estado === "generando");

  useEffect(() => {
    if (!abierto || !generando) return;
    // La lectura recupera un encargo interrumpido si nunca llega su notificación.
    const timer = setInterval(refrescar, 25_000);
    return () => clearInterval(timer);
  }, [abierto, generando, refrescar]);

  async function guardar(accion: string, datos: FormData, texto: string, alGuardar?: () => void) {
    if (guardando.current) return;
    guardando.current = true;
    setTrabajo(accion);
    setAviso("");
    setError("");
    datos.set("accion", accion);
    try {
      const resultado = await comunicadorWeb().personalizar<Tablero | { guardado?: boolean }>(tablero, datos);
      if (resultado && "codigo" in resultado) cambiarTablero(resultado);
      alGuardar?.();
      setAviso(texto);
      void refrescar();
    } catch (error) {
      setError(avisoError(error));
    } finally {
      guardando.current = false;
      setTrabajo("");
    }
  }

  function foto(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const datos = new FormData(formulario);
    const archivo = datos.get("foto");
    if (!(archivo instanceof File) || archivo.size > maxFoto || !archivo.size) {
      setError("Elegí una foto JPG, PNG o WebP de hasta 4 MB.");
      return;
    }
    datos.set("destino", destino === "tablero" ? "tablero" : "miembro");
    if (destino !== "tablero") datos.set("id", destino);
    void guardar("foto", datos, "Encargo recibido.", () => formulario.reset());
  }

  const vocesPorNombre = new Map(voces.map((opcion) => [opcion.name, opcion]));
  const contenido = ajustes?.pictogramas.filter((picto) => picto.zona === "contenido")
    .sort((a, b) => a.posicion - b.posicion);
  const avataresConFoto = ajustes?.avatares.filter((persona) => persona.estado);

  return (
    <details className="com-ajustes" onToggle={(evento) => setAbierto(evento.currentTarget.open)}>
      <summary>Personalizar el tablero</summary>
      {abierto && <>
        <form onSubmit={(evento) => { evento.preventDefault(); void guardar("voz", new FormData(evento.currentTarget), "Voz guardada."); }}>
          <h2>Voz del tablero</h2>
          <label>Idioma
            <input name="idioma" value={voz.idioma} onChange={(e) => setVoz({ ...voz, idioma: e.target.value })} maxLength={40} required placeholder="es-AR" />
          </label>
          <label>Voz
            <select name="nombre" value={voz.nombre} onChange={(e) => setVoz({ ...voz, nombre: e.target.value })}>
              <option value="">Voz predeterminada del aparato</option>
              {voz.nombre && !vocesPorNombre.has(voz.nombre) && <option value={voz.nombre}>{voz.nombre}</option>}
              {[...vocesPorNombre.values()].map((opcion) => <option key={opcion.name} value={opcion.name}>{opcion.name} ({opcion.lang})</option>)}
            </select>
          </label>
          <label>Velocidad ({voz.velocidad})
            <input name="velocidad" type="range" min="0.5" max="2" step="0.1" value={voz.velocidad}
              onChange={(e) => setVoz({ ...voz, velocidad: e.target.valueAsNumber })} />
          </label>
          <label>Tono ({voz.tono})
            <input name="tono" type="range" min="0" max="2" step="0.1" value={voz.tono}
              onChange={(e) => setVoz({ ...voz, tono: e.target.valueAsNumber })} />
          </label>
          <button type="button" className="com-secundario" onClick={() => {
            setError("");
            try { comunicadorWeb().probarVoz(tablero, validarVoz(voz)); }
            catch (error) { setError(avisoError(error)); }
          }}>Probar voz</button>
          <button className="com-primario" disabled={Boolean(trabajo)}>Guardar voz</button>
        </form>
        <form onSubmit={(evento) => { evento.preventDefault(); void guardar("estilo", new FormData(evento.currentTarget), "Forma de hablar guardada."); }}>
          <h2>Forma de hablar</h2>
          <label>Cómo habla {tablero.persona}
            <textarea name="estilo" rows={4} maxLength={300} defaultValue={tablero.estilo} />
          </label>
          <button className="com-primario" disabled={Boolean(trabajo)}>Guardar forma de hablar</button>
        </form>
        <form onSubmit={foto}>
          <h2>Crear un pictograma con una foto</h2>
          <label>Usar el dibujo en
            <select value={destino} onChange={(e) => setDestino(e.target.value)}>
              <option value="tablero">Tablero de {tablero.persona}</option>
              {ajustes?.avatares.map((persona) => <option key={persona.id} value={persona.id}>{persona.nombre} · {roles[persona.rol]}</option>)}
            </select>
          </label>
          <label>Nombre del dibujo<input name="etiqueta" maxLength={40} required /></label>
          <label>Foto<input type="file" name="foto" accept={tiposFoto.join(",")} required /></label>
          <button className="com-primario" disabled={Boolean(trabajo) || !ajustes}>{trabajo === "foto" ? "Guardando la foto…" : "Crear pictograma"}</button>
        </form>
        {!ajustes && !error && <p role="status">Cargando dibujos…</p>}
        {contenido && <section className="com-ajuste-listado">
          <h2>Dibujos del tablero</h2>
          {contenido.map((picto) => (
            <article key={picto.id}>
              <div className="com-ajuste-picto"><Dibujo imagen={picto.imagen} etiqueta={picto.etiqueta} /><strong>{picto.etiqueta}</strong></div>
              <label>Franja de {picto.etiqueta}
                <select value={picto.franja} disabled={Boolean(trabajo)} onChange={(e) => void guardar(
                  "franja", datosAjuste("franja", { id: picto.id, franja: e.target.value }), "Franja guardada.",
                )}>
                  {Object.entries(franjas).map(([valor, etiqueta]) => <option key={valor} value={valor}>{etiqueta}</option>)}
                </select>
              </label>
              {picto.estado === "generando" && <p role="status">Creando el pictograma…</p>}
              {picto.estado === "error" && <Catalogo tablero={tablero} etiqueta={picto.etiqueta}
                destino={{ tipo: "tablero", id: picto.id, encargo: picto.id }} alGuardar={refrescar} />}
            </article>
          ))}
        </section>}
        {avataresConFoto && avataresConFoto.length > 0 && <section className="com-ajuste-listado">
          <h2>Dibujos de la familia</h2>
          {avataresConFoto.map((persona) => (
            <article key={persona.id}>
              <div className="com-ajuste-picto"><Dibujo imagen={persona.imagen} etiqueta={persona.nombre} /><strong>{persona.nombre}</strong></div>
              {persona.estado === "generando" && <p role="status">Creando el pictograma…</p>}
              {persona.estado === "error" && persona.encargo && <Catalogo tablero={tablero} etiqueta={persona.etiqueta ?? persona.nombre}
                destino={{ tipo: "miembro", id: persona.id, encargo: persona.encargo }} alGuardar={refrescar} />}
            </article>
          ))}
        </section>}
        {aviso && <p role="status">{aviso}</p>}
        {error && <p role="alert">{error}</p>}
      </>}
    </details>
  );
}

function Catalogo({ tablero, etiqueta, destino, alGuardar }: {
  tablero: Tablero; etiqueta: string; destino: DestinoEncargo; alGuardar: () => void;
}) {
  const [busqueda, setBusqueda] = useState(etiqueta);
  const [resultados, setResultados] = useState<{ busqueda: string; candidatos: Candidato[] }>();
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState("");

  async function hacer<T>(accion: string, palabra: string, extra: Record<string, string> = {}) {
    return comunicadorWeb().personalizar<T>(tablero, datosAjuste(accion, {
      destino: destino.tipo, id: destino.id, encargo: destino.encargo, busqueda: palabra, ...extra,
    }));
  }

  async function buscar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setTrabajando(true);
    setResultados(undefined);
    setError("");
    try { setResultados({ busqueda, candidatos: await hacer<Candidato[]>("buscar", busqueda) }); }
    catch (error) { setError(avisoError(error)); }
    finally { setTrabajando(false); }
  }

  async function elegir(candidato: Candidato, palabra: string) {
    setTrabajando(true);
    setError("");
    try { await hacer("elegir", palabra, { catalogo: String(candidato.id) }); alGuardar(); }
    catch (error) { setError(avisoError(error)); }
    finally { setTrabajando(false); }
  }

  return (
    <div>
      <p>La foto no se pudo convertir. Elegí un dibujo del catálogo.</p>
      <form onSubmit={buscar}>
        <label>Buscar en ARASAAC<input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} maxLength={40} /></label>
        <button className="com-secundario" disabled={trabajando}>Buscar dibujos</button>
      </form>
      {resultados && (resultados.candidatos.length ? <div className="com-candidatos" aria-label="Dibujos del catálogo">
        {resultados.candidatos.map((candidato) => (
          <button key={candidato.id} type="button" className="com-secundario" disabled={trabajando}
            onClick={() => elegir(candidato, resultados.busqueda)}>
            <Dibujo imagen={candidato.imagen} etiqueta={candidato.etiqueta} />{candidato.etiqueta}
          </button>
        ))}
      </div> : <p role="status">No encontramos dibujos. Probá otra palabra.</p>)}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
