-- Trimu — Migration 0023 (Prompt 10 — Onda 2):
--   - S8: Tabela system_errors para monitoramento de erros sem dados pessoais de clientes
--   - S12: Tabela rate_limits + RPC check_rate_limit_db para rate limit persistente no Postgres
-- Execute no SQL Editor do Supabase após 0022_prompt9_agenda_e_publico.sql.

-- ============================================================
-- 1) S8: Tabela system_errors
-- ============================================================
create table if not exists public.system_errors (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid references public.barbearias(id) on delete set null,
  usuario_id uuid references auth.users(id) on delete set null,
  origem text not null default 'client'
    check (origem in ('client', 'server', 'api')),
  rota text not null,
  mensagem text not null,
  digest text,
  resolvido boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_system_errors_barbearia_created
  on public.system_errors (barbearia_id, resolvido, created_at desc);

alter table public.system_errors enable row level security;

revoke all on table public.system_errors from anon, public;
grant select, update on table public.system_errors to authenticated;
grant all privileges on table public.system_errors to service_role;

drop policy if exists system_errors_select_dono on public.system_errors;
create policy system_errors_select_dono on public.system_errors
  for select to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

drop policy if exists system_errors_update_dono on public.system_errors;
create policy system_errors_update_dono on public.system_errors
  for update to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono())
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

-- ============================================================
-- 2) S12: Rate limit persistente no Postgres (cold-start safe)
-- ============================================================
create table if not exists public.rate_limits (
  key text primary key,
  count integer not null default 1,
  reset_at timestamptz not null
);

create index if not exists idx_rate_limits_reset_at
  on public.rate_limits (reset_at);

alter table public.rate_limits enable row level security;

revoke all on table public.rate_limits from anon, public, authenticated;
grant all privileges on table public.rate_limits to service_role;

create or replace function public.check_rate_limit_db(
  p_key text,
  p_max integer,
  p_window_sec integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_row public.rate_limits%rowtype;
  v_retry integer := 0;
begin
  -- Limpeza oportuna de buckets expirados (mantém tabela pequena)
  if random() < 0.05 then
    delete from public.rate_limits where reset_at <= v_now;
  end if;

  select * into v_row
  from public.rate_limits
  where key = p_key
  for update;

  if not found or v_row.reset_at <= v_now then
    insert into public.rate_limits (key, count, reset_at)
    values (p_key, 1, v_now + make_interval(secs => greatest(1, p_window_sec)))
    on conflict (key) do update
      set count = 1,
          reset_at = v_now + make_interval(secs => greatest(1, p_window_sec));

    return jsonb_build_object('ok', true, 'retryAfterSec', 0);
  end if;

  if v_row.count >= greatest(1, p_max) then
    v_retry := greatest(1, ceil(extract(epoch from (v_row.reset_at - v_now)))::integer);
    return jsonb_build_object('ok', false, 'retryAfterSec', v_retry);
  end if;

  update public.rate_limits
  set count = count + 1
  where key = p_key;

  return jsonb_build_object('ok', true, 'retryAfterSec', 0);
end;
$$;

revoke execute on function public.check_rate_limit_db(text, integer, integer) from anon, public, authenticated;
grant execute on function public.check_rate_limit_db(text, integer, integer) to service_role;
