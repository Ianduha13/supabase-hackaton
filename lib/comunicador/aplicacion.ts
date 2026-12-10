import {
  codigoValido, esUrgente, inicioDiaLocal, normalizarCodigo, ordenarTablero, resolverFrase, roles, seleccionar, seleccionValida,
  type Miembro, type Origen, type Pedido, type Pictograma, type Rol, type Tablero,
} from "./dominio";
import type { Cambios, Compositor, Identidad, Presencia, Presupuesto, Repositorio } from "./puertos";

const unaHora = 60 * 60 * 1000;
const cuatroSegundos = 4000;

export function crearCasos(
  repo: Repositorio,
  reloj: () => Date,
  compositor?: Compositor,
  presupuesto?: Presupuesto,
  identidad?: Identidad,
) {
  async function buscarTablero(codigo: string) {
    const normalizado = normalizarCodigo(codigo);
    return codigoValido(normalizado) ? repo.tablero(normalizado) : null;
  }

  async function leerZonas(tableroId: string) {
    const ahora = reloj();
    const [pictogramas, usos] = await Promise.all([
      repo.pictogramas(tableroId), repo.usos(tableroId, new Date(+ahora - unaHora), ahora),
    ]);
    return ordenarTablero(pictogramas, ahora, usos);
  }

  async function componerFrase(pictogramas: Pictograma[], tablero: Tablero) {
    const modelo = pictogramas.length > 1 && compositor && presupuesto
      ? await presupuesto(cuatroSegundos, (signal) => compositor(pictogramas.map((picto) => picto.etiqueta), tablero.estilo, signal, { codigo: tablero.codigo, ids: pictogramas.map((picto) => picto.id) }))
      : null;
    return resolverFrase(pictogramas, modelo);
  }

  async function enviarPedido(codigo: string, ids: unknown, origen: Origen) {
    if (!seleccionValida(ids)) return { estado: "seleccion_invalida" } as const;
    try {
      const tablero = await buscarTablero(codigo);
      if (!tablero) return { estado: "tablero_inexistente" } as const;
      const pictogramas = seleccionar(ids, await repo.pictogramas(tablero.id));
      if (!pictogramas) return { estado: "seleccion_invalida" } as const;
      const frase = await componerFrase(pictogramas, tablero);
      const pedido = await repo.crearPedido(tablero.id, ids, origen, frase, esUrgente(pictogramas));
      return pedido
        ? { estado: "enviado", pedido, voz: tablero.voz } as const
        : { estado: "seleccion_invalida" } as const;
    } catch {
      return { estado: "no_se_pudo_enviar" } as const;
    }
  }

  async function miembroActual(tablero: Tablero) {
    const usuario = await identidad?.usuario();
    return usuario ? repo.miembro(tablero.id, usuario) : null;
  }

  async function sumarse(codigo: string, nombre: string, rol: Rol) {
    const tablero = await buscarTablero(codigo);
    if (!tablero) return { estado: "tablero_inexistente" } as const;
    const nombreLimpio = nombre.trim() || "Familia";
    if ([...nombreLimpio].length > 40 || !Object.hasOwn(roles, rol)) return { estado: "datos_invalidos" } as const;
    if (!await identidad?.entrar()) return { estado: "sin_sesion" } as const;
    const miembro = await repo.sumarse(tablero.id, nombreLimpio, rol);
    return miembro ? { estado: "miembro", miembro } as const : { estado: "sin_sesion" } as const;
  }

  async function avanzarPedido(tablero: Tablero, pedidoId: number, tomar: boolean) {
    const usuario = await identidad?.usuario();
    if (!usuario) return { estado: "sin_sesion" } as const;
    const miembro = await repo.miembro(tablero.id, usuario);
    if (!miembro) return { estado: "no_es_del_circulo" } as const;
    const pedido = await repo.avanzar(tablero.id, pedidoId, tomar);
    if (!pedido) return { estado: "pedido_inexistente" } as const;
    return { estado: tomar ? (pedido.tomadoPor === miembro.id ? "tomado" : "ya_tomado") : "visto", pedido } as const;
  }

  return {
    buscarTablero,
    async leerTablero(codigo: string) {
      const tablero = await buscarTablero(codigo);
      return tablero ? { tablero, zonas: await leerZonas(tablero.id) } : null;
    },
    enviarPedido,
    miembroActual,
    sumarse,
    marcarVisto: (tablero: Tablero, id: number) => avanzarPedido(tablero, id, false),
    tomarPedido: (tablero: Tablero, id: number) => avanzarPedido(tablero, id, true),
    leerPedido: (tablero: Tablero, id: number) => repo.pedido(tablero.id, id),
    leerMensajes: (tablero: Tablero, desde?: number) => repo.mensajes(tablero.id, desde),
    async leerPortada(codigo = "DEMO", miembros: Miembro[] = []) {
      const tablero = await buscarTablero(codigo);
      if (!tablero) return null;
      const ahora = reloj();
      return {
        persona: tablero.persona, rutaCirculo: `/c/${tablero.codigo}`, rutaTablero: `/d/${tablero.codigo}`,
        personasConectadas: new Set(miembros.map((miembro) => miembro.id)).size,
        pedidosRespondidosHoy: await repo.respondidos(tablero.id, inicioDiaLocal(ahora), ahora),
      };
    },
  };
}

export function crearObservacion(repo: Repositorio, cambios: Cambios, presencia: Presencia) {
  return {
    observarPedidos(tablero: Tablero, eventos: Parameters<Cambios["observar"]>[1] & {
      lista: (pedidos: Pedido[]) => void;
      error: () => void;
    }) {
      let activo = true;
      const cargar = () => {
        void repo.pedidos(tablero.id).then((pedidos) => {
          if (activo) eventos.lista(pedidos);
        }).catch(() => { if (activo) eventos.error(); });
        if (eventos.mensaje) {
          void repo.mensajes(tablero.id).then(([mensaje]) => {
            if (activo && mensaje) eventos.mensaje?.(mensaje);
          }).catch(() => { if (activo) eventos.error(); });
        }
      };
      const parar = cambios.observar(tablero.id, {
        ...eventos,
        conectado() { eventos.conectado(); cargar(); },
      });
      cargar();
      return () => { activo = false; parar(); };
    },
    anunciarPresencia: (tablero: Tablero, miembro: Miembro | null, cambiar: (miembros: Miembro[]) => void) =>
      presencia.observar(tablero.id, miembro, cambiar),
  };
}
