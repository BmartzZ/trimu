-- Trimu — Migration 0011: Tela "Minha conta" (avatar_url, telefone_whatsapp, RLS próprio e bucket de avatares)
-- Execute no SQL Editor do Supabase (idempotente: pode rodar mais de uma vez com segurança).

-- 1. Novas colunas opcionais no perfil do usuário
alter table public.perfis
  add column if not exists avatar_url text,
  add column if not exists telefone_whatsapp text;

-- 2. Reforça o trigger para impedir alteração de id, barbearia_id, papel, ativo ou email por usuários authenticated
create or replace function public.proteger_campos_perfil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() = 'authenticated' then
    if new.barbearia_id <> old.barbearia_id
       or new.papel <> old.papel
       or new.id <> old.id
       or new.ativo <> old.ativo
       or new.email <> old.email then
      raise exception 'Não é permitido alterar papel, barbearia, status ou e-mail do perfil diretamente.';
    end if;
  end if;
  return new;
end;
$$;

-- 3. Política RLS para cada usuário (dono ou barbeiro) atualizar apenas o próprio perfil
drop policy if exists perfis_update_proprio on public.perfis;
create policy perfis_update_proprio on public.perfis
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- 4. Bucket de Storage para fotos de perfil (limite 512 KB — otimizadas para 256x256 WebP no envio)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatares-usuarios',
  'avatares-usuarios',
  true,
  524288,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Leitura publica avatares usuarios" on storage.objects;
create policy "Leitura publica avatares usuarios"
  on storage.objects for select
  to public
  using (bucket_id = 'avatares-usuarios');
