-- ============================================================================
-- YÜITO · 004 · Yüito Nails: pedidos y medidas, insumos y cajita de tips
--
-- Ejecutar DESPUÉS de 001 y 002 (usa la función public.is_admin()).
-- Es idempotente: se puede correr más de una vez sin dañar nada.
--
-- Todo lo de esta migración es PRIVADO: solo la cuenta administradora puede
-- leer o escribir. Las fotos van en un bucket privado (no tienen URL pública).
-- ============================================================================

-- Pedidos de clientas con sus medidas, foto de referencia y cotización
create table if not exists public.nails_pedidos (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null check (char_length(nombre) between 1 and 80),
  telefono    text not null default '' check (char_length(telefono) <= 30),
  entrega     date,
  estado      text not null default 'midiendo' check (estado in ('midiendo', 'proceso', 'entregado')),
  dedos       jsonb not null default '["","","","",""]'::jsonb,   -- diseño por dedo: pulgar → meñique
  tallas      jsonb not null default '{}'::jsonb,                  -- {"Mano derecha": ["0","6",...], "Mano izquierda": [...]}
  notas       text not null default '' check (char_length(notas) <= 2000),
  ref_path    text,                                                -- foto de referencia en el bucket nails-privado
  medicion    jsonb not null default '{}'::jsonb,                  -- estado del medidor por mano, para retomarlo
  cotizacion  jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Insumos con precio y rendimiento, para calcular el costo por set
create table if not exists public.nails_insumos (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null check (char_length(nombre) between 1 and 120),
  tipo        text not null default 'Gel' check (tipo in ('Tips', 'Gel', 'Esmalte', 'Decoración', 'Kit', 'Empaque')),
  precio      integer not null default 0 check (precio >= 0),
  rinde       numeric not null default 1 check (rinde > 0),
  unidad      text not null default 'sets' check (unidad in ('sets', 'unidades')),
  nota        text not null default '' check (char_length(nota) <= 200),
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Cajita de tips del medidor (una fila por talla)
create table if not exists public.nails_tips (
  talla       integer primary key check (talla between 0 and 20),
  rec         jsonb not null,
  path        text not null,
  updated_at  timestamptz not null default now()
);

create or replace function public.nails_touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists nails_pedidos_touch on public.nails_pedidos;
create trigger nails_pedidos_touch before update on public.nails_pedidos for each row execute function public.nails_touch();
drop trigger if exists nails_insumos_touch on public.nails_insumos;
create trigger nails_insumos_touch before update on public.nails_insumos for each row execute function public.nails_touch();
drop trigger if exists nails_tips_touch on public.nails_tips;
create trigger nails_tips_touch before update on public.nails_tips for each row execute function public.nails_touch();

revoke all on public.nails_pedidos, public.nails_insumos, public.nails_tips from anon, authenticated;
grant select, insert, update, delete on public.nails_pedidos, public.nails_insumos, public.nails_tips to authenticated;

alter table public.nails_pedidos enable row level security;
alter table public.nails_insumos enable row level security;
alter table public.nails_tips    enable row level security;

drop policy if exists nails_pedidos_admin on public.nails_pedidos;
create policy nails_pedidos_admin on public.nails_pedidos for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists nails_insumos_admin on public.nails_insumos;
create policy nails_insumos_admin on public.nails_insumos for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists nails_tips_admin on public.nails_tips;
create policy nails_tips_admin on public.nails_tips for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Bucket privado para fotos de manos, referencias y tips recortados
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nails-privado', 'nails-privado', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "nails privado: admin lee" on storage.objects;
create policy "nails privado: admin lee" on storage.objects for select to authenticated
  using (bucket_id = 'nails-privado' and public.is_admin());
drop policy if exists "nails privado: admin sube" on storage.objects;
create policy "nails privado: admin sube" on storage.objects for insert to authenticated
  with check (bucket_id = 'nails-privado' and public.is_admin());
drop policy if exists "nails privado: admin reemplaza" on storage.objects;
create policy "nails privado: admin reemplaza" on storage.objects for update to authenticated
  using (bucket_id = 'nails-privado' and public.is_admin()) with check (bucket_id = 'nails-privado' and public.is_admin());
drop policy if exists "nails privado: admin borra" on storage.objects;
create policy "nails privado: admin borra" on storage.objects for delete to authenticated
  using (bucket_id = 'nails-privado' and public.is_admin());
