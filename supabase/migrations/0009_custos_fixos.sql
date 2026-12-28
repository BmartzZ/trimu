-- Trimu — Migration 0009: Custos fixos mensais (cálculo de lucro líquido real)
-- Execute no SQL Editor do Supabase (após 0001–0008).

create table if not exists public.custos_fixos (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  nome text not null check (char_length(trim(nome)) >= 2),
  categoria text not null default 'outros' check (
    categoria in (
      'aluguel',
      'contas',
      'internet_sistemas',
      'produtos',
      'marketing',
      'impostos_contabilidade',
      'limpeza',
      'outros'
    )
  ),
  valor_mensal_centavos integer not null check (valor_mensal_centavos > 0),
  ativo boolean not null default true,
  observacao text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_custos_fixos_barbearia_ativo
  on public.custos_fixos (barbearia_id, ativo);

drop trigger if exists trg_custos_fixos_updated_at on public.custos_fixos;
create trigger trg_custos_fixos_updated_at
  before update on public.custos_fixos
  for each row execute function public.set_updated_at();

alter table public.custos_fixos enable row level security;

revoke all on table public.custos_fixos from anon;
grant select, insert, update, delete on table public.custos_fixos to authenticated;
grant all privileges on table public.custos_fixos to service_role;

drop policy if exists custos_fixos_select_dono on public.custos_fixos;
create policy custos_fixos_select_dono on public.custos_fixos
  for select to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

drop policy if exists custos_fixos_insert_dono on public.custos_fixos;
create policy custos_fixos_insert_dono on public.custos_fixos
  for insert to authenticated
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

drop policy if exists custos_fixos_update_dono on public.custos_fixos;
create policy custos_fixos_update_dono on public.custos_fixos
  for update to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono())
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

drop policy if exists custos_fixos_delete_dono on public.custos_fixos;
create policy custos_fixos_delete_dono on public.custos_fixos
  for delete to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono());
