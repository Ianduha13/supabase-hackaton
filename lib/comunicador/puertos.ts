import type { Frase, Mensaje, Miembro, Origen, Pedido, Pictograma, Rol, Tablero } from "./dominio";

export type Repositorio = {
  tablero(codigo: string): Promise<Tablero | null>;
  pictogramas(tableroId: string): Promise<Pictograma[]>;
  usos(tableroId: string, desde: Date, hasta: Date): Promise<Map<string, number>>;
  pedidos(tableroId: string): Promise<Pedido[]>;
  pedido(tableroId: string, pedidoId: number): Promise<Pedido | null>;
  respondidos(tableroId: string, desde: Date, hasta: Date): Promise<number>;
  mensajes(tableroId: string, desde?: number): Promise<Mensaje[]>;
  crearPedido(tableroId: string, ids: string[], origen: Origen, frase: Frase, urgente: boolean): Promise<Pedido | null>;
  miembro(tableroId: string, usuarioId: string): Promise<Miembro | null>;
  sumarse(tableroId: string, nombre: string, rol: Rol): Promise<Miembro | null>;
  avanzar(tableroId: string, pedidoId: number, tomar: boolean): Promise<Pedido | null>;
};

export type Identidad = {
  usuario(): Promise<string | null>;
  entrar(): Promise<string | null>;
};

export type Cambios = {
  observar(tableroId: string, eventos: {
    pedido?: (pedido: Pedido) => void;
    mensaje?: (mensaje: Mensaje) => void;
    tablero?: () => void;
    conectado: () => void;
    desconectado: () => void;
  }): () => void;
};

export type Presencia = {
  observar(tableroId: string, miembro: Miembro | null, cambiar: (miembros: Miembro[]) => void): () => void;
};

export type Compositor = (etiquetas: string[], estilo: string, signal: AbortSignal, seleccion: { codigo: string; ids: string[] }) => Promise<string | null>;
export type Presupuesto = <T>(milisegundos: number, tarea: (signal: AbortSignal) => Promise<T>) => Promise<T | null>;
