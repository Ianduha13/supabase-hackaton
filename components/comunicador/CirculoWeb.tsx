"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { activarAvisos, avisosActivados, sonarUrgente } from "@/lib/comunicador/avisos";
import { combinarPedidos, roles, type Miembro, type Pedido, type Rol, type Tablero } from "@/lib/comunicador/dominio";
import { comunicadorWeb } from "@/lib/comunicador/web";
import { Credito, Espera, etiquetaFuente, Tildes } from "./Compartido";
import { MensajeForm } from "./MensajeForm";
import { Personalizacion } from "./Personalizacion";

export function CirculoWeb({ codigo }: { codigo: string }) {
  const [tablero, setTablero] = useState<Tablero | null>();
  const [miembro, setMiembro] = useState<Miembro | null>();
  const [presencia, setPresencia] = useState<Miembro[]>([]);
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [abierto, setAbierto] = useState<number>();
  const [enCurso, setEnCurso] = useState<number>();
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [realtime, setRealtime] = useState(true);
  const [avisos, setAvisos] = useState(false);
  const ultimoSonido = useRef<number | undefined>(undefined);
  const accionEnCurso = useRef(false);

  useEffect(() => {
    let activo = true;
    setAvisos(avisosActivados());
    async function cargar() {
      try {
        const casos = comunicadorWeb();
        const datos = await casos.buscarTablero(codigo);
        if (!activo) return;
        setTablero(datos);
        if (datos) {
          const actual = await casos.miembroActual(datos);
          if (activo) setMiembro(actual);
        }
      } catch {
        if (activo) setError("No pudimos cargar el círculo. Recargá para reintentar.");
      }
    }
    void cargar();
    return () => { activo = false; };
  }, [codigo]);

  const tableroId = tablero?.id;
  useEffect(() => {
    if (!tablero || !miembro) return;
    const casos = comunicadorWeb();
    const agregar = (nuevos: Pedido[]) => setPedidos((actuales) => combinarPedidos(actuales, nuevos));
    const pararPedidos = casos.observarPedidos(tablero, {
      conectado: () => setRealtime(true),
      desconectado: () => setRealtime(false),
      error: () => setRealtime(false),
      lista: agregar,
      pedido: (pedido) => agregar([pedido]),
    });
    const pararPresencia = casos.anunciarPresencia(tablero, miembro, setPresencia);
    return () => { pararPedidos(); pararPresencia(); };
    // Solo cambia la sala si cambia la identidad o el tablero, no por editar sus ajustes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableroId, miembro]);

  const urgente = pedidos.find((pedido) => pedido.urgente && pedido.estado !== "voy");
  const urgenteId = urgente?.id;
  const botonUrgente = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (urgenteId) botonUrgente.current?.focus();
  }, [urgenteId]);

  useEffect(() => {
    if (!avisos || !urgenteId || ultimoSonido.current === urgenteId) return;
    ultimoSonido.current = urgenteId;
    sonarUrgente();
  }, [avisos, urgenteId]);

  if (tablero === null) return <Espera texto="No está esta familia." />;
  if (!tablero || miembro === undefined) return <Espera texto={error || "Cargando círculo…"} />;
  const familia = tablero;

  async function alta(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (guardando) return;
    const datos = new FormData(evento.currentTarget);
    setGuardando(true);
    setError("");
    try {
      const resultado = await comunicadorWeb().sumarse(familia.codigo, String(datos.get("nombre") ?? ""), datos.get("rol") as Rol);
      if (resultado.estado === "miembro") setMiembro(resultado.miembro);
      else setError(resultado.estado === "datos_invalidos" ? "Revisá el nombre y el rol." : "No pudimos iniciar la sesión. Probá de nuevo.");
    } catch {
      setError("No pudimos sumarte al círculo. Probá de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  async function avanzar(id: number, tomar: boolean) {
    if (accionEnCurso.current) return;
    setAbierto(id);
    accionEnCurso.current = true;
    setEnCurso(id);
    setError("");
    try {
      const casos = comunicadorWeb();
      const resultado = await (tomar ? casos.tomarPedido(familia, id) : casos.marcarVisto(familia, id));
      if ("pedido" in resultado && resultado.pedido) {
        setPedidos((actuales) => combinarPedidos(actuales, [resultado.pedido!]));
      } else setError("No pudimos cambiar el pedido. Probá de nuevo.");
    } catch {
      setError("No pudimos cambiar el pedido. Probá de nuevo.");
    } finally {
      accionEnCurso.current = false;
      setEnCurso(undefined);
    }
  }

  async function habilitarAvisos() {
    try {
      await activarAvisos();
      setAvisos(true);
    } catch {
      setError("El dispositivo no pudo activar el sonido.");
    }
  }

  if (!miembro) return (
    <main className="com-pantalla">
      <form className="com-panel com-alta" onSubmit={alta}>
        <h1>Sumate al círculo de {familia.persona}</h1>
        <label>Tu nombre<input name="nombre" maxLength={40} autoComplete="given-name" /></label>
        <label>Tu rol<select name="rol" defaultValue="familia">
          {Object.entries(roles).map(([valor, etiqueta]) => <option key={valor} value={valor}>{etiqueta}</option>)}
        </select></label>
        <button className="com-primario" disabled={guardando}>{guardando ? "Sumándote…" : "Sumarme"}</button>
        {error && <p role="alert">{error}</p>}
        <Credito />
      </form>
    </main>
  );

  const ultimaToma = pedidos.find((pedido) => pedido.estado === "voy");
  return (
    <main className="com-pantalla">
      <div className="com-panel com-circulo" inert={Boolean(urgente)}>
        <header className="com-header">
          <h1>Círculo de {familia.persona}</h1>
          {!avisos && <button className="com-secundario" onClick={habilitarAvisos}>Activar avisos</button>}
        </header>
        {!realtime && <p role="status">Reconectando…</p>}
        {error && <p role="alert">{error}</p>}
        <section className="com-presencia">
          <h2>Disponibles ahora</h2>
          {presencia.length ? <ul>
            {presencia.map((persona) => <li key={persona.id} data-destacado={persona.id === ultimaToma?.tomadoPor}>
              <strong>{persona.nombre}</strong> <span>{roles[persona.rol]}</span>
              {persona.id === ultimaToma?.tomadoPor && <span> · Va en camino</span>}
            </li>)}
          </ul> : <p>Todavía no hay nadie disponible.</p>}
        </section>
        <section aria-label="Pedidos recientes">
          <h2>Pedidos recientes</h2>
          {pedidos.length === 0 && <p>Todavía no hay pedidos.</p>}
          <ul className="com-pedidos">
            {pedidos.map((pedido) => (
              <li key={pedido.id} className="com-pedido" data-urgente={pedido.urgente}>
                <div>
                  <button type="button" className="com-abrir" aria-expanded={abierto === pedido.id}
                    onClick={() => abierto === pedido.id ? setAbierto(undefined) : void avanzar(pedido.id, false)}>
                    {pedido.urgente && <small>Urgente</small>}
                    <strong>{pedido.frase}</strong>
                  </button>
                  <Tildes pedido={pedido} />
                  {abierto === pedido.id && <p>{pedido.etiquetas.join(" · ")} · {etiquetaFuente[pedido.fuente]}</p>}
                </div>
                {pedido.estado === "voy" ? <strong className="com-dueño">{pedido.tomadoPor === miembro.id ? "Vas vos" : `Lo agarró ${pedido.tomadoNombre}`}</strong>
                  : <button className="com-primario" disabled={enCurso !== undefined} onClick={() => avanzar(pedido.id, true)}>Voy</button>}
              </li>
            ))}
          </ul>
        </section>
        <MensajeForm tablero={familia} />
        <Personalizacion tablero={familia} cambiarTablero={setTablero} />
        <Credito />
      </div>
      {urgente && (
        <section className="com-aviso com-urgente" role="alertdialog" aria-modal="true" aria-labelledby="com-alerta">
          <strong>URGENTE</strong>
          <h2 id="com-alerta">{urgente.frase}</h2>
          <p>{familia.persona} necesita ayuda</p>
          <button ref={botonUrgente} className="com-primario" disabled={enCurso !== undefined} onClick={() => avanzar(urgente.id, true)}>Voy</button>
          {!avisos && <button className="com-secundario" onClick={habilitarAvisos}>Activar avisos</button>}
          {error && <p role="alert">{error}</p>}
        </section>
      )}
    </main>
  );
}
