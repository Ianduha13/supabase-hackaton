import type { SupabaseClient } from "@supabase/supabase-js";
import type { Miembro, Tablero } from "./dominio";
import type { Avatar, PersistenciaPersonalizacion } from "./personalizacion";
import type { Repositorio } from "./puertos";

const vencimientoMs = 150_000;

type FilaAvatar = {
  id: string;
  nombre: string;
  rol: Miembro["rol"];
  pictograma_url: string | null;
  avatar_estado: Avatar["estado"];
  avatar_etiqueta: string | null;
  avatar_encargo: string | null;
};

export function personalizacionSupabase(cliente: SupabaseClient, repo: Repositorio, tablero: Tablero, miembro: Miembro) {
  const originales = cliente.storage.from("fotos-originales");
  const pngs = cliente.storage.from("pictogramas-generados");
  const id = tablero.id;
  const ahora = () => new Date().toISOString();

  async function publicarCambioAvatar() {
    const { error } = await cliente.from("tableros").update({ avatar_cambio_en: ahora() }).eq("id", id);
    if (error) console.error("No se pudo anunciar el cambio de avatar.", error.code);
  }

  const persistencia: PersistenciaPersonalizacion = {
    async leer() {
      const [pictogramas, { data, error }] = await Promise.all([
        repo.pictogramas(id),
        cliente.from("miembros").select("id,nombre,rol,pictograma_url,avatar_estado,avatar_etiqueta,avatar_encargo")
          .eq("tablero_id", id).order("nombre"),
      ]);
      if (error) throw error;
      const avatares = (data ?? []).map((fila: FilaAvatar) => ({
        id: fila.id, nombre: fila.nombre, rol: fila.rol, imagen: fila.pictograma_url, estado: fila.avatar_estado,
        etiqueta: fila.avatar_etiqueta, encargo: fila.avatar_encargo,
      }));
      return { pictogramas, avatares };
    },
    async vencerPendientes() {
      const vencido = new Date(Date.now() - vencimientoMs).toISOString();
      const [pictogramas, avatares] = await Promise.all([
        cliente.from("pictogramas").update({ estado: "error", error: "Generación interrumpida", actualizado_en: ahora() })
          .eq("tablero_id", id).eq("estado", "generando").lt("creado_en", vencido),
        cliente.from("miembros").update({ avatar_estado: "error", avatar_actualizado_en: ahora() })
          .eq("tablero_id", id).eq("avatar_estado", "generando").lt("avatar_actualizado_en", vencido).select("id"),
      ]);
      if (pictogramas.error) throw pictogramas.error;
      if (avatares.error) throw avatares.error;
      if (avatares.data.length) await publicarCambioAvatar();
    },
    async reservar(encargo, etiqueta) {
      if (encargo.destino.tipo === "tablero") {
        const { data, error } = await cliente.rpc("encargar_pictograma", {
          p_tablero: id, p_miembro: miembro.id, p_id: encargo.id, p_etiqueta: etiqueta, p_foto: encargo.path,
        });
        if (error) throw error;
        return Boolean(data);
      }
      const { data, error } = await cliente.rpc("encargar_avatar", {
        p_tablero: id, p_miembro: encargo.destino.id, p_encargo: encargo.id, p_etiqueta: etiqueta, p_foto: encargo.path,
      });
      if (error) throw error;
      if (data) await publicarCambioAvatar();
      return Boolean(data);
    },
    async leerEtiqueta(destino) {
      if (destino.tipo === "tablero") {
        const { data, error } = await cliente.from("pictogramas").select("etiqueta").eq("tablero_id", id)
          .eq("id", destino.id).eq("zona", "contenido").eq("estado", "error").maybeSingle();
        if (error) throw error;
        return data?.etiqueta ?? null;
      }
      const { data, error } = await cliente.from("miembros").select("avatar_etiqueta").eq("tablero_id", id)
        .eq("id", destino.id).eq("avatar_encargo", destino.encargo).eq("avatar_estado", "error").maybeSingle();
      if (error) throw error;
      return data?.avatar_etiqueta ?? null;
    },
    async terminar(destino, estadoAnterior, valor) {
      if (destino.tipo === "tablero") {
        const campos = valor.estado === "listo" ? {
          estado: valor.estado, imagen_url: valor.imagen, origen: valor.catalogo ? "catalogo" : "foto",
          catalogo_id: valor.catalogo ?? null, error: null,
        } : { estado: valor.estado, error: "No se pudo generar la imagen" };

        const { data, error } = await cliente.from("pictogramas").update({ ...campos, actualizado_en: ahora() })
          .eq("id", destino.id).eq("tablero_id", id).eq("zona", "contenido").eq("estado", estadoAnterior).select("id").maybeSingle();
        if (error) throw error;
        return Boolean(data);
      }
      const campos = valor.estado === "listo" ? {
        avatar_estado: valor.estado, pictograma_url: valor.imagen, avatar_catalogo_id: valor.catalogo ?? null,
      } : { avatar_estado: valor.estado };

      const { data, error } = await cliente.from("miembros").update({ ...campos, avatar_actualizado_en: ahora() })
        .eq("tablero_id", id).eq("id", destino.id).eq("avatar_encargo", destino.encargo)
        .eq("avatar_estado", estadoAnterior).select("id").maybeSingle();
      if (error) throw error;
      if (data) await publicarCambioAvatar();
      return Boolean(data);
    },
    async guardarVoz(voz) {
      const { error } = await cliente.from("tableros").update({
        voz_idioma: voz.idioma, voz_nombre: voz.nombre, voz_velocidad: voz.velocidad, voz_tono: voz.tono,
      }).eq("id", id);
      if (error) throw error;
    },
    async guardarEstilo(estilo) {
      const { error } = await cliente.from("tableros").update({ forma_de_hablar: estilo }).eq("id", id);
      if (error) throw error;
    },
    async guardarFranja(picto, franja) {
      const { data, error } = await cliente.from("pictogramas").update({ franja, actualizado_en: ahora() })
        .eq("tablero_id", id).eq("id", picto).eq("zona", "contenido").select("id").maybeSingle();
      if (error) throw error;
      return Boolean(data);
    },
  };

  return {
    persistencia,
    archivos: {
      async guardarOriginal(path: string, foto: File) {
        const { error } = await originales.upload(path, foto, { contentType: foto.type });
        if (error) throw error;
      },
      async quitarOriginal(path: string) {
        const { error } = await originales.remove([path]);
        if (error) throw error;
      },
      async publicarPng(path: string, imagen: Uint8Array) {
        const { error } = await pngs.upload(path, new Uint8Array(imagen), { contentType: "image/png", cacheControl: "31536000" });
        if (error) throw error;
        return pngs.getPublicUrl(path).data.publicUrl;
      },
      async quitarPng(path: string) {
        const { error } = await pngs.remove([path]);
        if (error) throw error;
      },
    },
  };
}
