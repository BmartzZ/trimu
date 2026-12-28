-- Trimu — Migration 0008: Fechamento semanal de comissões e travamento de semanas pagas
-- Execute no SQL Editor do Supabase (após 0001–0007).

-- ============================================================
-- 1) Fechar semana de um barbeiro (somente dono)
--    Consolida todos os atendimentos 'concluido' do período no fuso da loja.
-- ============================================================
create or replace function public.fechar_semana_comissao(
  p_barbeiro_id uuid,
  p_periodo_inicio date,
  p_periodo_fim date,
  p_observacoes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_barbearia_id uuid;
  v_fuso text;
  v_existente record;
  v_agg record;
  v_fechamento_id uuid;
begin
  v_barbearia_id := public.meu_barbearia_id();
  if v_barbearia_id is null or not public.sou_dono() then
    raise exception 'APENAS_DONO';
  end if;

  if p_periodo_inicio > p_periodo_fim then
    raise exception 'PERIODO_INVALIDO';
  end if;

  select fuso_horario into v_fuso
  from public.barbearias
  where id = v_barbearia_id;

  if not exists (
    select 1 from public.barbeiros
    where id = p_barbeiro_id and barbearia_id = v_barbearia_id
  ) then
    raise exception 'BARBEIRO_NAO_ENCONTRADO';
  end if;

  select id, status into v_existente
  from public.fechamentos_comissao
  where barbearia_id = v_barbearia_id
    and barbeiro_id = p_barbeiro_id
    and periodo_inicio = p_periodo_inicio
    and periodo_fim = p_periodo_fim;

  if found and v_existente.status = 'pago' then
    raise exception 'SEMANA_JA_PAGA';
  end if;

  select
    count(*)::int as qtd_atendimentos,
    coalesce(sum(preco_servico_centavos), 0)::int as total_servicos_centavos,
    coalesce(sum(valor_extras_centavos), 0)::int as total_extras_centavos,
    coalesce(sum(comissao_servico_centavos), 0)::int as comissao_servicos_centavos,
    coalesce(sum(comissao_extras_centavos), 0)::int as comissao_extras_centavos,
    coalesce(sum(comissao_total_centavos), 0)::int as comissao_total_centavos
    into v_agg
  from public.agendamentos
  where barbearia_id = v_barbearia_id
    and barbeiro_id = p_barbeiro_id
    and status = 'concluido'
    and (inicio at time zone v_fuso)::date between p_periodo_inicio and p_periodo_fim;

  insert into public.fechamentos_comissao (
    barbearia_id,
    barbeiro_id,
    periodo_inicio,
    periodo_fim,
    qtd_atendimentos,
    total_servicos_centavos,
    total_extras_centavos,
    comissao_servicos_centavos,
    comissao_extras_centavos,
    comissao_total_centavos,
    status,
    fechado_por_perfil_id,
    fechado_em,
    observacoes
  )
  values (
    v_barbearia_id,
    p_barbeiro_id,
    p_periodo_inicio,
    p_periodo_fim,
    v_agg.qtd_atendimentos,
    v_agg.total_servicos_centavos,
    v_agg.total_extras_centavos,
    v_agg.comissao_servicos_centavos,
    v_agg.comissao_extras_centavos,
    v_agg.comissao_total_centavos,
    'fechado',
    auth.uid(),
    now(),
    nullif(trim(coalesce(p_observacoes, '')), '')
  )
  on conflict (barbearia_id, barbeiro_id, periodo_inicio, periodo_fim)
  do update set
    qtd_atendimentos = excluded.qtd_atendimentos,
    total_servicos_centavos = excluded.total_servicos_centavos,
    total_extras_centavos = excluded.total_extras_centavos,
    comissao_servicos_centavos = excluded.comissao_servicos_centavos,
    comissao_extras_centavos = excluded.comissao_extras_centavos,
    comissao_total_centavos = excluded.comissao_total_centavos,
    status = 'fechado',
    fechado_por_perfil_id = auth.uid(),
    fechado_em = now(),
    observacoes = excluded.observacoes
  returning id into v_fechamento_id;

  return jsonb_build_object(
    'id', v_fechamento_id,
    'status', 'fechado',
    'comissao_total_centavos', v_agg.comissao_total_centavos
  );
end;
$$;

-- ============================================================
-- 2) Marcar fechamento como pago (somente dono)
-- ============================================================
create or replace function public.marcar_fechamento_pago(p_fechamento_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_barbearia_id uuid;
begin
  v_barbearia_id := public.meu_barbearia_id();
  if v_barbearia_id is null or not public.sou_dono() then
    raise exception 'APENAS_DONO';
  end if;

  update public.fechamentos_comissao
  set status = 'pago',
      pago_em = now()
  where id = p_fechamento_id
    and barbearia_id = v_barbearia_id;

  if not found then
    raise exception 'FECHAMENTO_NAO_ENCONTRADO';
  end if;

  return jsonb_build_object('ok', true, 'status', 'pago');
end;
$$;

-- ============================================================
-- 3) Reabrir / destravar fechamento ainda não pago (somente dono)
-- ============================================================
create or replace function public.reabrir_fechamento_semana(p_fechamento_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_barbearia_id uuid;
  v_status text;
begin
  v_barbearia_id := public.meu_barbearia_id();
  if v_barbearia_id is null or not public.sou_dono() then
    raise exception 'APENAS_DONO';
  end if;

  select status into v_status
  from public.fechamentos_comissao
  where id = p_fechamento_id
    and barbearia_id = v_barbearia_id;

  if not found then
    raise exception 'FECHAMENTO_NAO_ENCONTRADO';
  end if;

  if v_status = 'pago' then
    raise exception 'SEMANA_JA_PAGA';
  end if;

  delete from public.fechamentos_comissao
  where id = p_fechamento_id
    and barbearia_id = v_barbearia_id;

  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.fechar_semana_comissao(uuid, date, date, text) from anon, public;
revoke execute on function public.marcar_fechamento_pago(uuid) from anon, public;
revoke execute on function public.reabrir_fechamento_semana(uuid) from anon, public;

grant execute on function public.fechar_semana_comissao(uuid, date, date, text) to authenticated, service_role;
grant execute on function public.marcar_fechamento_pago(uuid) to authenticated, service_role;
grant execute on function public.reabrir_fechamento_semana(uuid) to authenticated, service_role;
