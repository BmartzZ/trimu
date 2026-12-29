-- Trimu — Migration 0021 (Prompt 8 — Onda 2):
--   - Tabela metas_mensais (geral e por barbeiro, com RLS estrito e GRANTs explícitos)
--   - Coluna capa_url em barbearias (F7: foto de capa na página pública /slug)
--   - Buckets no Supabase Storage: capas-barbearias e fotos-barbeiros (com RLS por barbearia_id)
-- Execute no SQL Editor do Supabase após 0020_ajustes_jessica.sql.

-- ============================================================
-- 1) Tabela metas_mensais
-- ============================================================
create table if not exists public.metas_mensais (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  mes_ano text not null check (mes_ano ~ '^\d{4}-\d{2}$'),
  barbeiro_id uuid references public.barbeiros(id) on delete cascade,
  meta_servicos_centavos integer not null default 0 check (meta_servicos_centavos >= 0),
  meta_produtos_centavos integer not null default 0 check (meta_produtos_centavos >= 0),
  meta_produtos_qtd integer not null default 0 check (meta_produtos_qtd >= 0),
  meta_clubes_qtd integer not null default 0 check (meta_clubes_qtd >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_metas_mensais_geral_unique
  on public.metas_mensais (barbearia_id, mes_ano)
  where barbeiro_id is null;

create unique index if not exists idx_metas_mensais_barbeiro_unique
  on public.metas_mensais (barbearia_id, mes_ano, barbeiro_id)
  where barbeiro_id is not null;

create index if not exists idx_metas_mensais_barbearia_mes
  on public.metas_mensais (barbearia_id, mes_ano);

drop trigger if exists trg_metas_mensais_updated_at on public.metas_mensais;
create trigger trg_metas_mensais_updated_at
  before update on public.metas_mensais
  for each row execute function public.set_updated_at();

alter table public.metas_mensais enable row level security;

revoke all on table public.metas_mensais from anon, public;
grant select, insert, update, delete on table public.metas_mensais to authenticated;
grant all privileges on table public.metas_mensais to service_role;

drop policy if exists metas_mensais_select on public.metas_mensais;
create policy metas_mensais_select on public.metas_mensais
  for select to authenticated
  using (
    barbearia_id = public.meu_barbearia_id()
    and (
      public.sou_dono()
      or (barbeiro_id is not null and barbeiro_id = public.meu_barbeiro_id())
    )
  );

drop policy if exists metas_mensais_write_dono on public.metas_mensais;
create policy metas_mensais_write_dono on public.metas_mensais
  for all to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono())
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

-- ============================================================
-- 2) F7: Foto de capa da barbearia
-- ============================================================
alter table public.barbearias
  add column if not exists capa_url text;

-- ============================================================
-- 3) F7: Buckets no Supabase Storage (capas-barbearias e fotos-barbeiros)
--    Validação de tipo (jpeg/png/webp) e tamanho máximo + RLS por pasta barbearia_id
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'capas-barbearias',
  'capas-barbearias',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'fotos-barbeiros',
  'fotos-barbeiros',
  true,
  1048576,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Leitura pública das imagens (usadas em /slug)
drop policy if exists capas_barbearias_read_public on storage.objects;
create policy capas_barbearias_read_public on storage.objects
  for select to public
  using (bucket_id = 'capas-barbearias');

drop policy if exists fotos_barbeiros_read_public on storage.objects;
create policy fotos_barbeiros_read_public on storage.objects
  for select to public
  using (bucket_id = 'fotos-barbeiros');

-- Escrita/remoção restrita ao Dono da própria pasta barbearia_id
drop policy if exists capas_barbearias_write_dono on storage.objects;
create policy capas_barbearias_write_dono on storage.objects
  for all to authenticated
  using (
    bucket_id = 'capas-barbearias'
    and public.sou_dono()
    and (storage.foldername(name))[1] = public.meu_barbearia_id()::text
  )
  with check (
    bucket_id = 'capas-barbearias'
    and public.sou_dono()
    and (storage.foldername(name))[1] = public.meu_barbearia_id()::text
  );

drop policy if exists fotos_barbeiros_write_dono on storage.objects;
create policy fotos_barbeiros_write_dono on storage.objects
  for all to authenticated
  using (
    bucket_id = 'fotos-barbeiros'
    and public.sou_dono()
    and (storage.foldername(name))[1] = public.meu_barbearia_id()::text
  )
  with check (
    bucket_id = 'fotos-barbeiros'
    and public.sou_dono()
    and (storage.foldername(name))[1] = public.meu_barbearia_id()::text
  );
