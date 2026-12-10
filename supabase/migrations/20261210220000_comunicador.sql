create table public.tableros (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique check (codigo ~ '^[A-Z0-9]{4,8}$'),
  nombre text not null,
  nombre_persona text not null check (char_length(nombre_persona) between 1 and 40),
  forma_de_hablar text not null default '' check (char_length(forma_de_hablar) <= 300),
  voz_idioma text not null default 'es-AR' check (voz_idioma ~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
  voz_velocidad real not null default 1 check (voz_velocidad between 0.5 and 2),
  voz_tono real not null default 1 check (voz_tono between 0 and 2),
  voz_nombre text not null default '' check (char_length(voz_nombre) <= 200),
  creado_en timestamptz not null default now()
);

create table public.miembros (
  id uuid primary key default gen_random_uuid(),
  tablero_id uuid not null references public.tableros,
  usuario_id uuid references auth.users on delete set null,
  nombre text not null check (char_length(nombre) between 1 and 40),
  rol text not null check (rol in ('mama','papa','hermana','hermano','acompanante','maestra','familia','otro')),
  foto_url text,
  pictograma_url text,
  creado_en timestamptz not null default now(),
  unique (tablero_id, usuario_id),
  unique (tablero_id, id)
);

create table public.pictogramas (
  id uuid primary key default gen_random_uuid(),
  tablero_id uuid not null references public.tableros,
  zona text not null check (zona in ('nucleo','contenido','emocion')),
  posicion smallint not null check (posicion between 0 and 11),
  etiqueta text not null check (char_length(etiqueta) between 1 and 40),
  frase text not null check (char_length(frase) between 1 and 120),
  imagen_url text,
  foto_origen_url text,
  catalogo_id integer,
  origen text not null check (origen in ('catalogo','foto')),
  estado text not null check (estado in ('listo','generando','error')),
  urgente boolean not null default false,
  franja text not null default 'siempre' check (franja in ('siempre','manana','tarde','noche')),
  creado_por uuid,
  error text,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (tablero_id, zona, posicion),
  foreign key (tablero_id, creado_por) references public.miembros (tablero_id, id),
  check (zona = 'contenido' or franja = 'siempre'),
  check (estado <> 'listo' or imagen_url is not null)
);

create table public.pedidos (
  id bigint generated always as identity primary key,
  tablero_id uuid not null references public.tableros,
  pictograma_ids uuid[] not null,
  etiquetas text[] not null,
  frase text not null check (char_length(frase) between 1 and 200),
  fuente_frase text not null check (
    (cardinality(pictograma_ids) = 1 and fuente_frase = 'pictograma') or
    (cardinality(pictograma_ids) between 2 and 3 and fuente_frase in ('modelo','palabras'))
  ),
  urgente boolean not null,
  origen text not null check (origen in ('tablero','placa')),
  estado text not null default 'enviado' check (estado in ('enviado','visto','voy')),
  visto_en timestamptz,
  visto_por uuid,
  tomado_por uuid,
  tomado_nombre text,
  tomado_pictograma_url text,
  tomado_en timestamptz,
  creado_en timestamptz not null default now(),
  foreign key (tablero_id, visto_por) references public.miembros (tablero_id, id),
  foreign key (tablero_id, tomado_por) references public.miembros (tablero_id, id),
  check (cardinality(etiquetas) = cardinality(pictograma_ids)),
  check ((estado = 'enviado' and visto_en is null and visto_por is null)
      or (estado <> 'enviado' and visto_en is not null and visto_por is not null)),
  check ((estado = 'voy' and tomado_en is not null and tomado_por is not null and tomado_nombre is not null)
      or (estado <> 'voy' and tomado_en is null and tomado_por is null and tomado_nombre is null and tomado_pictograma_url is null))
);

create table public.mensajes (
  id bigint generated always as identity primary key,
  tablero_id uuid not null references public.tableros,
  miembro_id uuid not null,
  texto text not null check (char_length(texto) between 1 and 300),
  conceptos jsonb not null check (jsonb_typeof(conceptos) = 'array' and jsonb_array_length(conceptos) between 2 and 5),
  creado_en timestamptz not null default now(),
  foreign key (tablero_id, miembro_id) references public.miembros (tablero_id, id)
);

create index on public.pedidos (tablero_id, id desc);
create index on public.pedidos (tablero_id, creado_en desc);
create index on public.pedidos (tablero_id, tomado_en) where estado = 'voy';
create index on public.pedidos (tablero_id, id desc) where urgente and estado <> 'voy';
create index on public.mensajes (tablero_id, id desc);

alter table public.tableros enable row level security;
alter table public.pictogramas enable row level security;
alter table public.miembros enable row level security;
alter table public.pedidos enable row level security;
alter table public.mensajes enable row level security;

revoke all on public.tableros, public.pictogramas, public.miembros, public.pedidos, public.mensajes from public, anon, authenticated;
grant select on public.tableros, public.pictogramas, public.pedidos, public.mensajes to anon, authenticated;
grant select on public.miembros to authenticated;
grant all on public.tableros, public.pictogramas, public.miembros, public.pedidos, public.mensajes to service_role;
grant usage on sequence public.mensajes_id_seq to service_role;

create policy leer_tableros on public.tableros for select to anon, authenticated using (true);
create policy leer_pictogramas on public.pictogramas for select to anon, authenticated using (true);
create policy leer_pedidos on public.pedidos for select to anon, authenticated using (true);
create policy leer_mensajes on public.mensajes for select to anon, authenticated using (true);
create policy leer_miembro_propio on public.miembros for select to authenticated using (usuario_id = (select auth.uid()));

create function public.sumarse(p_tablero uuid, p_nombre text, p_rol text)
returns public.miembros language plpgsql security definer set search_path = '' as $$
declare
  v_miembro public.miembros;
  v_usuario uuid := auth.uid();
  v_nombre text := coalesce(nullif(btrim(p_nombre), ''), 'Familia');
begin
  if v_usuario is null then return null; end if;

  -- Serializa el alta para ocupar un lugar inicial y conservar ese mismo id al editar.
  perform 1 from public.tableros where id = p_tablero for update;
  if not found then return null; end if;

  update public.miembros set nombre = v_nombre, rol = p_rol
    where tablero_id = p_tablero and usuario_id = v_usuario returning * into v_miembro;
  if found then return v_miembro; end if;

  update public.miembros set usuario_id = v_usuario
    where id = (
      select id from public.miembros
      where tablero_id = p_tablero and usuario_id is null and nombre = v_nombre and rol = p_rol
      order by creado_en, id limit 1
    ) returning * into v_miembro;
  if found then return v_miembro; end if;

  insert into public.miembros (tablero_id, usuario_id, nombre, rol)
    values (p_tablero, v_usuario, v_nombre, p_rol) returning * into v_miembro;
  return v_miembro;
end;
$$;

create function public.crear_pedido(p_tablero uuid, p_ids uuid[], p_origen text, p_modelo text default null)
returns public.pedidos language plpgsql security definer set search_path = '' as $$
declare
  v_cantidad integer := cardinality(p_ids);
  v_etiquetas text[];
  v_frases text[];
  v_urgente boolean;
  v_pedido public.pedidos;
begin
  if v_cantidad is null or v_cantidad not between 1 and 3 or array_ndims(p_ids) <> 1
    or (select count(distinct id) from unnest(p_ids) as ids(id)) <> v_cantidad
    or p_origen is null or p_origen not in ('tablero', 'placa')
    or (p_origen = 'placa' and coalesce(auth.role(), '') <> 'service_role')
  then return null; end if;

  select array_agg(p.etiqueta order by ids.orden), array_agg(p.frase order by ids.orden), bool_or(p.urgente)
    into v_etiquetas, v_frases, v_urgente
    from unnest(p_ids) with ordinality as ids(id, orden)
    join (
      select id, etiqueta, frase, urgente from public.pictogramas
      where tablero_id = p_tablero and estado = 'listo' and id = any(p_ids)
      order by id for share
    ) p on p.id = ids.id;

  if cardinality(v_etiquetas) is distinct from v_cantidad then return null; end if;
  p_modelo := nullif(btrim(p_modelo), '');
  if char_length(p_modelo) > 200 then p_modelo := null; end if;

  insert into public.pedidos (tablero_id, pictograma_ids, etiquetas, frase, fuente_frase, urgente, origen)
    values (
      p_tablero, p_ids, v_etiquetas,
      case when v_cantidad = 1 then v_frases[1] else coalesce(p_modelo, array_to_string(v_etiquetas, ' ')) end,
      case when v_cantidad = 1 then 'pictograma' when p_modelo is not null then 'modelo' else 'palabras' end,
      v_urgente, p_origen
    ) returning * into v_pedido;
  return v_pedido;
end;
$$;

create function public.avanzar_pedido(p_tablero uuid, p_pedido bigint, p_tomar boolean)
returns public.pedidos language plpgsql security definer set search_path = '' as $$
declare
  v_miembro public.miembros;
  v_pedido public.pedidos;
  v_instante timestamptz := now();
begin
  select * into v_miembro from public.miembros where tablero_id = p_tablero and usuario_id = auth.uid();
  if not found then return null; end if;

  if p_tomar then
    update public.pedidos
      set estado = 'voy', tomado_por = v_miembro.id, tomado_nombre = v_miembro.nombre,
        tomado_pictograma_url = coalesce(v_miembro.pictograma_url, v_miembro.foto_url), tomado_en = v_instante,
        visto_en = coalesce(visto_en, v_instante), visto_por = coalesce(visto_por, v_miembro.id)
      where id = p_pedido and tablero_id = p_tablero and tomado_por is null returning * into v_pedido;
  else
    update public.pedidos set estado = 'visto', visto_en = v_instante, visto_por = v_miembro.id
      where id = p_pedido and tablero_id = p_tablero and estado = 'enviado' returning * into v_pedido;
  end if;

  if not found then select * into v_pedido from public.pedidos where id = p_pedido and tablero_id = p_tablero; end if;
  return v_pedido;
end;
$$;

create function public.usos_recientes(p_tablero uuid, p_desde timestamptz, p_hasta timestamptz)
returns table (pictograma_id uuid, usos bigint) language sql stable set search_path = '' as $$
  select ids.id, count(*)
  from public.pedidos p cross join lateral unnest(p.pictograma_ids) as ids(id)
  where p.tablero_id = p_tablero and p.creado_en between p_desde and p_hasta
  group by ids.id;
$$;

revoke execute on function public.sumarse(uuid,text,text), public.avanzar_pedido(uuid,bigint,boolean),
  public.crear_pedido(uuid,uuid[],text,text), public.usos_recientes(uuid,timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function public.sumarse(uuid,text,text), public.avanzar_pedido(uuid,bigint,boolean) to authenticated;
grant execute on function public.crear_pedido(uuid,uuid[],text,text), public.usos_recientes(uuid,timestamptz,timestamptz) to anon, authenticated, service_role;

alter publication supabase_realtime add table public.tableros, public.pedidos, public.mensajes, public.pictogramas, public.miembros;

insert into public.tableros (codigo, nombre, nombre_persona, forma_de_hablar)
values ('DEMO', 'Tablero de Juli', 'Juli', 'Habla con su mamá, empieza con "Ma," y usa frases cortas y cariñosas, de voseo.');

insert into public.miembros (tablero_id, nombre, rol)
select t.id, m.nombre, m.rol from public.tableros t cross join (values
  ('Mamá','mama'), ('Papá','papa'), ('Sofi','hermana'), ('Caro','acompanante'), ('Seño Laura','maestra')
) m(nombre,rol) where t.codigo = 'DEMO';

insert into public.pictogramas (tablero_id, zona, posicion, etiqueta, frase, catalogo_id, imagen_url, origen, estado, urgente, franja)
select t.id, p.zona, p.posicion, p.etiqueta, p.frase, p.catalogo_id,
  format('https://static.arasaac.org/pictograms/%s/%s_300.png', p.catalogo_id, p.catalogo_id),
  'catalogo', 'listo', p.urgente, p.franja
from public.tableros t cross join (values
  ('nucleo', 0, 'Sí', 'Sí', 5584, false, 'siempre'),
  ('nucleo', 1, 'No', 'No', 5526, false, 'siempre'),
  ('nucleo', 2, 'Ayuda', 'Necesito ayuda', 12252, true, 'siempre'),
  ('nucleo', 3, 'Más', 'Quiero más', 3220, false, 'siempre'),
  ('contenido', 0, 'Agua', 'Tengo sed', 32464, false, 'siempre'),
  ('contenido', 1, 'Comer', 'Quiero comer', 6456, false, 'siempre'),
  ('contenido', 2, 'Baño', 'Quiero ir al baño', 2430, false, 'siempre'),
  ('contenido', 3, 'Me duele', 'Me duele', 2367, true, 'siempre'),
  ('contenido', 4, 'Dormir', 'Quiero dormir', 6479, false, 'noche'),
  ('emocion', 0, 'Feliz', 'Estoy feliz', 9907, false, 'siempre'),
  ('emocion', 1, 'Triste', 'Estoy triste', 35545, false, 'siempre'),
  ('emocion', 2, 'Enojado', 'Estoy enojado', 2374, false, 'siempre')
) p(zona,posicion,etiqueta,frase,catalogo_id,urgente,franja) where t.codigo = 'DEMO';
