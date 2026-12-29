-- Trimu — Migration 0016 (Onda 2 / Prompt 5):
--   - S6: tabela server-only admin_pins (hash scrypt, 5 tentativas, bloqueio configurável)
--   - B9: pin_bloqueio_min em configuracoes_barbearia
--   - B2: bloqueia barbeiros de reabrirem comandas já concluídas (somente Dono com PIN)
-- Execute no SQL Editor do Supabase (após 0015_onda1_quickwins.sql).

-- ============================================================
-- 1) Tabela server-only admin_pins (ZERO policies para anon/authenticated!)
--    Acesso exclusivo via service_role nas API Routes.
-- ============================================================
create table if not exists public.admin_pins (
  perfil_id uuid primary key references public.perfis(id) on delete cascade,
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  pin_hash text not null,
  tentativas_erradas integer not null default 0 check (tentativas_erradas >= 0),
  bloqueado_ate timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists idx_admin_pins_barbearia
  on public.admin_pins (barbearia_id);

alter table public.admin_pins enable row level security;

-- Revoga acesso direto para evitar qualquer exposição via PostgREST
revoke all on table public.admin_pins from anon, authenticated, public;
grant all on table public.admin_pins to service_role;

-- ============================================================
-- 2) Tempo de bloqueio configurável do PIN em configuracoes_barbearia
-- ============================================================
alter table public.configuracoes_barbearia
  add column if not exists pin_bloqueio_min integer not null default 15
  check (pin_bloqueio_min between 1 and 1440);

-- ============================================================
-- 3) Atualiza reabrir_agendamento: SOMENTE DONO pode reabrir comanda concluída (B2)
-- ============================================================
create or replace function public.reabrir_agendamento(p_agendamento_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_barbearia_id uuid;
  v_papel text;
  v_meu_barbeiro_id uuid;
  v_ag record;
  v_status_anterior text;
begin
  v_barbearia_id := public.meu_barbearia_id();
  v_papel := public.meu_papel();
  v_meu_barbeiro_id := public.meu_barbeiro_id();

  if v_barbearia_id is null or v_papel is null then
    raise exception 'NAO_AUTENTICADO';
  end if;

  select * into v_ag
  from public.agendamentos
  where id = p_agendamento_id
    and barbearia_id = v_barbearia_id;

  if not found then
    raise exception 'AGENDAMENTO_NAO_ENCONTRADO';
  end if;

  if v_papel <> 'dono' and v_ag.barbeiro_id <> v_meu_barbeiro_id then
    raise exception 'SEM_PERMISSAO_BARBEIRO';
  end if;

  -- B2 + S6: barbeiro NUNCA pode reabrir comanda já concluída
  if v_ag.status = 'concluido' and v_papel <> 'dono' then
    raise exception 'SOMENTE_DONO_REABRE';
  end if;

  if v_papel <> 'dono' and public.semana_travada_para_barbeiro(v_barbearia_id, v_ag.barbeiro_id, v_ag.inicio) then
    raise exception 'SEMANA_FECHADA';
  end if;

  if v_ag.status = 'agendado' then
    return jsonb_build_object('ok', true, 'id', v_ag.id);
  end if;

  v_status_anterior := v_ag.status;

  begin
    update public.agendamentos
    set status = 'agendado',
        concluido_em = null,
        fechado_em = null,
        reaberto_em = now(),
        concluido_por_perfil_id = null,
        falta_marcada_em = null,
        cancelado_em = null,
        cancelado_por = null,
        comissao_servico_pct_snapshot = null,
        comissao_extra_pct_snapshot = null,
        comissao_servico_centavos = 0,
        comissao_extras_centavos = 0,
        valor_total_centavos = 0,
        comissao_total_centavos = 0,
        desconto = 0,
        valor_pago = valor_tabela,
        comissao_calculada = 0,
        motivo_ajuste = null
    where id = v_ag.id;
  exception
    when exclusion_violation then
      raise exception 'HORARIO_OCUPADO';
  end;

  perform public.recalcular_totais_agendamento(v_ag.id);

  insert into public.agendamento_eventos (
    barbearia_id, agendamento_id, tipo, ator_tipo, ator_perfil_id, detalhes
  )
  values (
    v_barbearia_id,
    v_ag.id,
    'reaberto',
    v_papel,
    auth.uid(),
    jsonb_build_object('status_anterior', v_status_anterior)
  );

  return jsonb_build_object('ok', true, 'id', v_ag.id);
end;
$$;

revoke execute on function public.reabrir_agendamento(uuid) from anon, public;
grant execute on function public.reabrir_agendamento(uuid) to authenticated, service_role;

-- ============================================================
-- 4) Índice auxiliar para listagem/transferência de agenda futura (S10)
-- ============================================================
create index if not exists idx_agendamentos_futuros_barbeiro
  on public.agendamentos (barbearia_id, barbeiro_id, inicio)
  where status = 'agendado';
