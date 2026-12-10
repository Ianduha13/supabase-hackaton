insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('fotos-originales', 'fotos-originales', false, 4194304, array['image/jpeg', 'image/png', 'image/webp']),
  ('pictogramas-generados', 'pictogramas-generados', true, 10485760, array['image/png']);

alter table public.tableros add column avatar_cambio_en timestamptz;

alter table public.miembros
  add column foto_privada text,
  add column avatar_encargo uuid,
  add column avatar_etiqueta text check (char_length(avatar_etiqueta) between 1 and 40),
  add column avatar_estado text check (avatar_estado in ('generando','listo','error')),
  add column avatar_catalogo_id integer check (avatar_catalogo_id > 0),
  add column avatar_actualizado_en timestamptz;

create function public.encargar_pictograma(
  p_tablero uuid, p_miembro uuid, p_id uuid, p_etiqueta text, p_foto text
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_posicion smallint;
begin
  -- Las reservas de posiciones del mismo tablero se serializan en esta fila.
  perform 1 from public.tableros where id = p_tablero for update;
  if not found then return null; end if;

  select disponible into v_posicion
    from generate_series(0, 11) as disponibles(disponible)
    where not exists (
      select 1 from public.pictogramas
        where tablero_id = p_tablero and zona = 'contenido' and posicion = disponible
    )
    order by disponible
    limit 1;

  if v_posicion is null then return null; end if;
  insert into public.pictogramas (id, tablero_id, zona, posicion, etiqueta, frase, origen, estado, foto_origen_url, creado_por)
    values (p_id, p_tablero, 'contenido', v_posicion, p_etiqueta, p_etiqueta, 'foto', 'generando', p_foto, p_miembro);
  return p_id;
end;
$$;

revoke execute on function public.encargar_pictograma(uuid,uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.encargar_pictograma(uuid,uuid,uuid,text,text) to service_role;

create function public.encargar_avatar(
  p_tablero uuid, p_miembro uuid, p_encargo uuid, p_etiqueta text, p_foto text
)
returns uuid
language sql
set search_path = ''
as $$
  update public.miembros
    set foto_privada = p_foto, avatar_encargo = p_encargo, avatar_etiqueta = p_etiqueta,
      avatar_estado = 'generando', avatar_actualizado_en = now()
    where tablero_id = p_tablero and id = p_miembro and avatar_estado is distinct from 'generando'
    returning id;
$$;

revoke execute on function public.encargar_avatar(uuid,uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.encargar_avatar(uuid,uuid,uuid,text,text) to service_role;
