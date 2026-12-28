-- Trimu — Migration 0007: Bucket de Storage para logos das barbearias (limite enxuto de 512 KB)
-- A coluna barbearias.logo_url já existe desde a migration 0001.
-- Execute no SQL Editor do Supabase (idempotente: pode rodar novamente para atualizar o limite).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'logos-barbearias',
  'logos-barbearias',
  true,
  524288, -- 512 KB máximo (logos são redimensionadas para 256x256 WebP no envio)
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Leitura publica logos barbearias" on storage.objects;
create policy "Leitura publica logos barbearias"
  on storage.objects for select
  to public
  using (bucket_id = 'logos-barbearias');
