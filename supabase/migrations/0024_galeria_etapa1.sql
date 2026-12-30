-- Trimu — Migration 0024 (Galerias — Etapa 1 do documento da Jessica):
--   - Tabela public.galeria_fotos (barbearia "Nossos trabalhos" + galeria por barbeiro)
--   - Travas LGPD no banco (CHECK autorizacao_trimu = true e sem_menor_idade = true)
--   - Flag galeria_ativa em configuracoes_barbearia (default false — sem espaço vazio quando desligado)
--   - Colunas foto_url / foto_storage_path opcionais em servicos (ex.: visagismo, luzes, nevou)
--   - Bucket Supabase Storage: galerias-barbearias (com RLS por pasta barbearia_id)
-- Execute no SQL Editor do Supabase após 0023_prompt10_seguranca_e_contingencia.sql.

-- ============================================================
-- 1) Tabela public.galeria_fotos
-- ============================================================
create table if not exists public.galeria_fotos (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  barbeiro_id uuid references public.barbeiros(id) on delete cascade,
  url text not null,
  thumb_url text not null,
  storage_path text not null,
  thumb_storage_path text not null,
  imagem_antes_url text,
  imagem_antes_storage_path text,
  categoria text not null default 'corte'
    check (categoria in ('corte', 'degrade', 'barba', 'coloracao', 'visagismo', 'ambiente', 'outro')),
  legenda text,
  ordem integer not null default 0,
  status text not null default 'pendente'
    check (status in ('pendente', 'aprovada', 'recusada')),
  enviado_por uuid references auth.users(id) on delete set null,
  aprovado_por uuid references auth.users(id) on delete set null,
  aprovado_em timestamptz,
  motivo_recusa text,
  -- Travas LGPD obrigatórias no banco
  autorizacao_trimu boolean not null check (autorizacao_trimu = true),
  autorizacao_redes boolean not null default false,
  sem_menor_idade boolean not null default true check (sem_menor_idade = true),
  autorizacao_registrada_em timestamptz not null default now(),
  autorizacao_registrada_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_galeria_fotos_barbearia_status
  on public.galeria_fotos (barbearia_id, status, barbeiro_id, ordem, created_at desc);

drop trigger if exists trg_galeria_fotos_updated_at on public.galeria_fotos;
create trigger trg_galeria_fotos_updated_at
  before update on public.galeria_fotos
  for each row execute function public.set_updated_at();

alter table public.galeria_fotos enable row level security;

revoke all on table public.galeria_fotos from anon, public;
grant select, insert, update, delete on table public.galeria_fotos to authenticated;
grant all privileges on table public.galeria_fotos to service_role;

-- Dono vê todas da loja; barbeiro vê aprovadas da loja + todas as próprias
drop policy if exists galeria_fotos_select_membros on public.galeria_fotos;
create policy galeria_fotos_select_membros on public.galeria_fotos
  for select to authenticated
  using (
    barbearia_id = public.meu_barbearia_id()
    and (
      public.sou_dono()
      or status = 'aprovada'
      or (barbeiro_id is not null and barbeiro_id = public.meu_barbeiro_id())
    )
  );

-- Dono insere qualquer foto da loja; barbeiro só pode inserir para si mesmo como 'pendente'
drop policy if exists galeria_fotos_insert_membros on public.galeria_fotos;
create policy galeria_fotos_insert_membros on public.galeria_fotos
  for insert to authenticated
  with check (
    barbearia_id = public.meu_barbearia_id()
    and (
      public.sou_dono()
      or (
        barbeiro_id is not null
        and barbeiro_id = public.meu_barbeiro_id()
        and status = 'pendente'
      )
    )
  );

-- Apenas dono aprova, recusa e reordena
drop policy if exists galeria_fotos_update_dono on public.galeria_fotos;
create policy galeria_fotos_update_dono on public.galeria_fotos
  for update to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono())
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

-- Dono pode excluir qualquer foto da loja; barbeiro pode excluir a própria foto
drop policy if exists galeria_fotos_delete_membros on public.galeria_fotos;
create policy galeria_fotos_delete_membros on public.galeria_fotos
  for delete to authenticated
  using (
    barbearia_id = public.meu_barbearia_id()
    and (
      public.sou_dono()
      or (barbeiro_id is not null and barbeiro_id = public.meu_barbeiro_id())
    )
  );

-- ============================================================
-- 2) Flag liga/desliga galeria_ativa em configuracoes_barbearia
-- ============================================================
alter table public.configuracoes_barbearia
  add column if not exists galeria_ativa boolean not null default false;

-- ============================================================
-- 3) Foto opcional de exemplo em servicos (visagismo, luzes, nevou)
-- ============================================================
alter table public.servicos
  add column if not exists foto_url text,
  add column if not exists foto_storage_path text;

-- ============================================================
-- 4) Bucket no Supabase Storage: galerias-barbearias (3 MB máx. por arquivo otimizado)
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'galerias-barbearias',
  'galerias-barbearias',
  true,
  3145728,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists galerias_barbearias_read_public on storage.objects;
create policy galerias_barbearias_read_public on storage.objects
  for select to public
  using (bucket_id = 'galerias-barbearias');

drop policy if exists galerias_barbearias_insert_membros on storage.objects;
create policy galerias_barbearias_insert_membros on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'galerias-barbearias'
    and (storage.foldername(name))[1] = public.meu_barbearia_id()::text
  );

drop policy if exists galerias_barbearias_delete_dono on storage.objects;
create policy galerias_barbearias_delete_dono on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'galerias-barbearias'
    and public.sou_dono()
    and (storage.foldername(name))[1] = public.meu_barbearia_id()::text
  );
