import type { SupabaseClient } from "@supabase/supabase-js";
import { roles, type Concepto, type Franja, type Miembro, type Pedido, type Pictograma, type Rol, type Tablero } from "./dominio";
import type { Cambios, Identidad, Presencia, Repositorio } from "./puertos";

type FilaTablero = {
  id: string; codigo: string; nombre: string; nombre_persona: string; forma_de_hablar: string;
  voz_idioma: string; voz_velocidad: number; voz_tono: number; voz_nombre: string;
};
type FilaPicto = {
  id: string; zona: Pictograma["zona"]; posicion: number; etiqueta: string; frase: string; imagen_url: string | null;
  urgente: boolean; franja: Franja; estado: Pictograma["estado"];
};
type FilaPedido = {
  id: number; pictograma_ids: string[]; etiquetas: string[]; frase: string; fuente_frase: Pedido["fuente"];
  urgente: boolean; origen: Pedido["origen"]; estado: Pedido["estado"]; visto_en: string | null; visto_por: string | null;
  tomado_por: string | null; tomado_nombre: string | null; tomado_pictograma_url: string | null;
  tomado_en: string | null; creado_en: string;
};
type FilaMensaje = { id: number; miembro_id: string; texto: string; conceptos: Concepto[]; creado_en: string };

const columnasPicto = "id,zona,posicion,etiqueta,frase,imagen_url,urgente,franja,estado";

function tableroDe(fila: FilaTablero): Tablero {
  return {
    id: fila.id, codigo: fila.codigo, nombre: fila.nombre, persona: fila.nombre_persona, estilo: fila.forma_de_hablar,
    voz: { idioma: fila.voz_idioma, velocidad: fila.voz_velocidad, tono: fila.voz_tono, nombre: fila.voz_nombre },
  };
}

function pictoDe(fila: FilaPicto): Pictograma {
  return {
    id: fila.id, zona: fila.zona, posicion: fila.posicion, etiqueta: fila.etiqueta, frase: fila.frase,
    imagen: fila.imagen_url, urgente: fila.urgente, franja: fila.franja, estado: fila.estado,
  };
}

function pedidoDe(fila: FilaPedido): Pedido {
  return {
    id: fila.id, pictogramaIds: fila.pictograma_ids, etiquetas: fila.etiquetas, frase: fila.frase,
    fuente: fila.fuente_frase, urgente: fila.urgente, origen: fila.origen, estado: fila.estado,
    vistoEn: fila.visto_en, vistoPor: fila.visto_por, tomadoPor: fila.tomado_por, tomadoNombre: fila.tomado_nombre,
    tomadoImagen: fila.tomado_pictograma_url, tomadoEn: fila.tomado_en, creadoEn: fila.creado_en,
  };
}

function mensajeDe(fila: FilaMensaje) {
  return { id: fila.id, miembroId: fila.miembro_id, texto: fila.texto, conceptos: fila.conceptos, creadoEn: fila.creado_en };
}

export function resultado<T>(respuesta: { data: T; error: unknown }) {
  if (respuesta.error) throw respuesta.error;
  return respuesta.data;
}

export function repositorioSupabase(cliente: SupabaseClient): Repositorio {
  return {
    async tablero(codigo) {
      const fila = resultado(await cliente.from("tableros").select().eq("codigo", codigo).maybeSingle());
      return fila ? tableroDe(fila) : null;
    },
    async pictogramas(id) {
      return (resultado(await cliente.from("pictogramas").select(columnasPicto).eq("tablero_id", id)) ?? []).map(pictoDe);
    },
    async usos(id, desde, hasta) {
      const filas = resultado(await cliente.rpc("usos_recientes", {
        p_tablero: id, p_desde: desde.toISOString(), p_hasta: hasta.toISOString(),
      })) as { pictograma_id: string; usos: number }[];
      return new Map(filas.map((fila) => [fila.pictograma_id, fila.usos]));
    },
    async pedidos(id) {
      const consulta = () => cliente.from("pedidos").select().eq("tablero_id", id).order("id", { ascending: false });
      const [recientes, urgentes] = await Promise.all([
        consulta().limit(40),
        consulta().eq("urgente", true).neq("estado", "voy"),
      ]);
      const filas: FilaPedido[] = [...(resultado(urgentes) ?? []), ...(resultado(recientes) ?? [])];
      return [...new Map(filas.map((fila) => [fila.id, fila])).values()].map(pedidoDe);
    },
    async pedido(tableroId, pedidoId) {
      const fila = resultado(await cliente.from("pedidos").select().eq("tablero_id", tableroId).eq("id", pedidoId).maybeSingle());
      return fila ? pedidoDe(fila) : null;
    },
    async respondidos(id, desde, hasta) {
      const respuesta = await cliente.from("pedidos").select("id", { count: "exact", head: true })
        .eq("tablero_id", id).eq("estado", "voy").gte("tomado_en", desde.toISOString()).lte("tomado_en", hasta.toISOString());
      resultado(respuesta);
      return respuesta.count ?? 0;
    },
    async mensajes(id, desde) {
      const consulta = cliente.from("mensajes").select().eq("tablero_id", id);
      const respuesta = desde === undefined
        ? await consulta.order("id", { ascending: false }).limit(1)
        : await consulta.gt("id", desde).order("id", { ascending: true }).limit(100);
      return (resultado(respuesta) ?? []).map(mensajeDe);
    },
    async crearPedido(id, ids, origen, frase) {
      const fila = resultado(await cliente.rpc("crear_pedido", {
        p_tablero: id, p_ids: ids, p_origen: origen, p_modelo: frase.fuente === "modelo" ? frase.texto : null,
      }));
      return fila?.id ? pedidoDe(fila) : null;
    },
    async miembro(id, usuario) {
      return resultado(await cliente.from("miembros").select("id,nombre,rol").eq("tablero_id", id).eq("usuario_id", usuario).maybeSingle());
    },
    async sumarse(id, nombre, rol) {
      const fila = resultado(await cliente.rpc("sumarse", { p_tablero: id, p_nombre: nombre, p_rol: rol }));
      return fila?.id ? { id: fila.id, nombre: fila.nombre, rol: fila.rol } : null;
    },
    async avanzar(id, pedido, tomar) {
      const fila = resultado(await cliente.rpc("avanzar_pedido", { p_tablero: id, p_pedido: pedido, p_tomar: tomar }));
      return fila?.id ? pedidoDe(fila) : null;
    },
  };
}

export function identidadSupabase(cliente: SupabaseClient): Identidad {
  let entrando: Promise<string | null> | undefined;
  const usuario = async () => (await cliente.auth.getSession()).data.session?.user.id ?? null;
  return {
    usuario,
    async entrar() {
      const actual = await usuario();
      if (actual) return actual;
      entrando ??= cliente.auth.signInAnonymously().then(({ data }) => data.user?.id ?? null)
        .finally(() => { entrando = undefined; });
      return entrando;
    },
  };
}

export function cambiosSupabase(cliente: SupabaseClient): Cambios {
  let siguienteCanal = 0;
  return {
    observar(id, eventos) {
      let activo = true;
      const canal = cliente.channel(`actualizaciones:${id}:${++siguienteCanal}`, {
        config: { postgres_changes_options: { wait: true } },
      });
      const filtro = `tablero_id=eq.${id}`;
      if (eventos.pedido) canal.on("postgres_changes", { event: "*", schema: "public", table: "pedidos", filter: filtro },
        ({ new: fila }) => { if (activo && "id" in fila) eventos.pedido?.(pedidoDe(fila as FilaPedido)); });
      if (eventos.mensaje) canal.on("postgres_changes", { event: "INSERT", schema: "public", table: "mensajes", filter: filtro },
        ({ new: fila }) => { if (activo) eventos.mensaje?.(mensajeDe(fila as FilaMensaje)); });
      if (eventos.tablero) {
        canal.on("postgres_changes", { event: "*", schema: "public", table: "pictogramas", filter: filtro },
          () => { if (activo) eventos.tablero?.(); });
        canal.on("postgres_changes", { event: "UPDATE", schema: "public", table: "tableros", filter: `id=eq.${id}` },
          () => { if (activo) eventos.tablero?.(); });
      }

      canal.on("system", {}, (sistema) => {
        if (activo && sistema.extension === "postgres_changes" && sistema.status === "ok") eventos.conectado();
      }).subscribe((estado) => {
        if (!activo) return;
        if (estado === "SUBSCRIBED") eventos.conectado();
        else eventos.desconectado();
      });
      return () => { activo = false; void cliente.removeChannel(canal); };
    },
  };
}

export function presenciaSupabase(cliente: SupabaseClient): Presencia {
  type Oyente = { miembro: Miembro | null; cambiar: (miembros: Miembro[]) => void };
  const salas = new Map<string, { agregar: (oyente: Oyente) => () => void }>();
  return {
    observar(id, miembro, cambiar) {
      if (!salas.has(id)) {
        const canal = cliente.channel(`disponibles:${id}`);
        const oyentes = new Set<Oyente>();
        let conectado = false;
        function publicar() {
          const presentes = new Map<string, Miembro>();
          for (const entradas of Object.values(canal.presenceState<Miembro>())) {
            for (const entrada of entradas) {
              if (typeof entrada.id === "string" && typeof entrada.nombre === "string" && Object.hasOwn(roles, entrada.rol)) {
                presentes.set(entrada.id, { id: entrada.id, nombre: entrada.nombre, rol: entrada.rol as Rol });
              }
            }
          }
          const lista = [...presentes.values()];
          for (const oyente of oyentes) oyente.cambiar(lista);
        }
        function anunciar() {
          if (!conectado) return;
          const miembro = [...oyentes].find((oyente) => oyente.miembro)?.miembro;
          if (miembro) void canal.track(miembro);
          else void canal.untrack();
        }
        canal.on("presence", { event: "sync" }, publicar).subscribe((estado) => {
          conectado = estado === "SUBSCRIBED";
          if (conectado) anunciar();
        });
        salas.set(id, {
          agregar(oyente) {
            oyentes.add(oyente);
            publicar();
            if (oyente.miembro) anunciar();
            return () => {
              oyentes.delete(oyente);
              queueMicrotask(() => {
                if (!oyentes.size) { salas.delete(id); void cliente.removeChannel(canal); }
                else if (oyente.miembro) anunciar();
              });
            };
          },
        });
      }
      return salas.get(id)!.agregar({ miembro, cambiar });
    },
  };
}
