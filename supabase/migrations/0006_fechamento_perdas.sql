-- Trimu — Migration 0006: Fechamento rápido, extras com auditoria, falta, reabertura e comissões
-- Execute no SQL Editor do Supabase (após 0001–0005).

-- ============================================================
-- Helper: verifica se a semana da data já foi fechada/paga para o barbeiro
-- ============================================================
create or replace function public.semana_travada_para_barbeiro(
  p_barbearia_id uuid,
  p_barbeiro_id uuid,
  p_inicio timestamptz
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.fechamentos_comissao fc
    join public.barbearias b on b.id = fc.barbearia_id
    where fc.barbearia_id = p_barbearia_id
      and fc.barbeiro_id = p_barbeiro_id
      and (p_inicio at time zone b.fuso_horario)::date between fc.periodo_inicio and fc.periodo_fim
      and fc.status in ('fechado', 'pago')
  );
$$;

-- ============================================================
-- Helper interno: recalcula somas de extras e totais do agendamento
-- ============================================================
create or replace function public.recalcular_totais_agendamento(p_agendamento_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ag record;
  v_extras_valor integer;
  v_extras_comissao integer;
begin
  select id, status, preco_servico_centavos, comissao_servico_centavos
    into v_ag
  from public.agendamentos
  where id = p_agendamento_id;

  if not found then
    return;
  end if;

  select
    coalesce(sum(valor_centavos), 0)::int,
    coalesce(sum(comissao_centavos), 0)::int
    into v_extras_valor, v_extras_comissao
  from public.agendamento_extras
  where agendamento_id = p_agendamento_id;

  if v_ag.status = 'concluido' then
    update public.agendamentos
    set valor_extras_centavos = v_extras_valor,
        comissao_extras_centavos = v_extras_comissao,
        valor_total_centavos = v_ag.preco_servico_centavos + v_extras_valor,
        comissao_total_centavos = v_ag.comissao_servico_centavos + v_extras_comissao
    where id = p_agendamento_id;
  else
    update public.agendamentos
    set valor_extras_centavos = v_extras_valor,
        comissao_extras_centavos = v_extras_comissao,
        valor_total_centavos = 0,
        comissao_total_centavos = 0
    where id = p_agendamento_id;
  end if;
end;
$$;

-- ============================================================
-- 1) Concluir atendimento (grava snapshot imutável de comissão + pagamento + origem)
-- ============================================================
create or replace function public.concluir_agendamento(
  p_agendamento_id uuid,
  p_forma_pagamento text,
  p_origem_cliente text default null
)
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
  v_barb record;
  v_pct_servico numeric(5,2);
  v_pct_extra numeric(5,2);
  v_comissao_servico integer;
  v_origem_final text;
begin
  v_barbearia_id := public.meu_barbearia_id();
  v_papel := public.meu_papel();
  v_meu_barbeiro_id := public.meu_barbeiro_id();

  if v_barbearia_id is null or v_papel is null then
    raise exception 'NAO_AUTENTICADO';
  end if;

  if p_forma_pagamento not in ('pix', 'cartao_credito', 'cartao_debito', 'dinheiro', 'outro') then
    raise exception 'FORMA_PAGAMENTO_INVALIDA';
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

  if v_papel <> 'dono' and public.semana_travada_para_barbeiro(v_barbearia_id, v_ag.barbeiro_id, v_ag.inicio) then
    raise exception 'SEMANA_FECHADA';
  end if;

  if v_ag.status <> 'agendado' then
    raise exception 'STATUS_INVALIDO';
  end if;

  select comissao_servico_pct, comissao_extra_pct
    into v_barb
  from public.barbeiros
  where id = v_ag.barbeiro_id
    and barbearia_id = v_barbearia_id;

  v_pct_servico := coalesce(v_barb.comissao_servico_pct, 0);
  v_pct_extra := coalesce(v_barb.comissao_extra_pct, v_pct_servico);
  v_comissao_servico := round((v_ag.preco_servico_centavos * v_pct_servico) / 100.0)::int;

  v_origem_final := case
    when p_origem_cliente in ('instagram', 'google', 'ads', 'porta', 'indicacao', 'nao_informada')
      then p_origem_cliente
    else v_ag.origem_cliente
  end;

  update public.agendamentos
  set status = 'concluido',
      forma_pagamento = p_forma_pagamento,
      origem_cliente = v_origem_final,
      comissao_servico_pct_snapshot = v_pct_servico,
      comissao_extra_pct_snapshot = v_pct_extra,
      comissao_servico_centavos = v_comissao_servico,
      concluido_em = now(),
      concluido_por_perfil_id = auth.uid()
  where id = v_ag.id;

  -- Atualiza origem inicial do cliente apenas se ainda não conhecida
  if v_origem_final <> 'nao_informada' then
    update public.clientes
    set origem_inicial = v_origem_final
    where id = v_ag.cliente_id
      and barbearia_id = v_barbearia_id
      and origem_inicial = 'nao_informada';
  end if;

  perform public.recalcular_totais_agendamento(v_ag.id);

  insert into public.agendamento_eventos (
    barbearia_id, agendamento_id, tipo, ator_tipo, ator_perfil_id, detalhes
  )
  values (
    v_barbearia_id,
    v_ag.id,
    'concluido',
    v_papel,
    auth.uid(),
    jsonb_build_object(
      'forma_pagamento', p_forma_pagamento,
      'origem_cliente', v_origem_final,
      'comissao_servico_pct', v_pct_servico,
      'comissao_servico_centavos', v_comissao_servico
    )
  );

  return jsonb_build_object('ok', true, 'id', v_ag.id);
end;
$$;

-- ============================================================
-- 2) Marcar falta (no-show)
-- ============================================================
create or replace function public.marcar_falta(
  p_agendamento_id uuid,
  p_observacao text default null
)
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

  if v_papel <> 'dono' and public.semana_travada_para_barbeiro(v_barbearia_id, v_ag.barbeiro_id, v_ag.inicio) then
    raise exception 'SEMANA_FECHADA';
  end if;

  if v_ag.status <> 'agendado' then
    raise exception 'STATUS_INVALIDO';
  end if;

  update public.agendamentos
  set status = 'falta',
      falta_marcada_em = now(),
      comissao_servico_centavos = 0,
      valor_total_centavos = 0,
      comissao_total_centavos = 0
  where id = v_ag.id;

  insert into public.agendamento_eventos (
    barbearia_id, agendamento_id, tipo, ator_tipo, ator_perfil_id, detalhes
  )
  values (
    v_barbearia_id,
    v_ag.id,
    'falta',
    v_papel,
    auth.uid(),
    jsonb_build_object(
      'perda_centavos', v_ag.preco_servico_centavos,
      'observacao', nullif(trim(coalesce(p_observacao, '')), '')
    )
  );

  return jsonb_build_object('ok', true, 'id', v_ag.id);
end;
$$;

-- ============================================================
-- 3) Adicionar extra / produto na hora (com timestamp e autor auditáveis)
-- ============================================================
create or replace function public.adicionar_extra_agendamento(
  p_agendamento_id uuid,
  p_servico_id uuid default null,
  p_descricao text default null,
  p_valor_centavos integer default null
)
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
  v_barb record;
  v_srv record;
  v_descricao text;
  v_valor integer;
  v_pct numeric(5,2);
  v_comissao integer;
  v_extra_id uuid;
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

  if v_papel <> 'dono' and public.semana_travada_para_barbeiro(v_barbearia_id, v_ag.barbeiro_id, v_ag.inicio) then
    raise exception 'SEMANA_FECHADA';
  end if;

  if v_ag.status not in ('agendado', 'concluido') then
    raise exception 'STATUS_INVALIDO';
  end if;

  if p_servico_id is not null then
    select id, nome, preco_centavos
      into v_srv
    from public.servicos
    where id = p_servico_id
      and barbearia_id = v_barbearia_id
      and ativo = true;

    if not found then
      raise exception 'EXTRA_NAO_ENCONTRADO';
    end if;

    v_descricao := v_srv.nome;
    v_valor := v_srv.preco_centavos;
  else
    v_descricao := trim(coalesce(p_descricao, ''));
    v_valor := coalesce(p_valor_centavos, 0);
    if char_length(v_descricao) < 2 or v_valor <= 0 then
      raise exception 'EXTRA_INVALIDO';
    end if;
  end if;

  select comissao_servico_pct, comissao_extra_pct
    into v_barb
  from public.barbeiros
  where id = v_ag.barbeiro_id
    and barbearia_id = v_barbearia_id;

  -- Se o agendamento já tem snapshot (concluído), respeita a % travada dele
  v_pct := coalesce(
    v_ag.comissao_extra_pct_snapshot,
    v_barb.comissao_extra_pct,
    v_barb.comissao_servico_pct,
    0
  );
  v_comissao := round((v_valor * v_pct) / 100.0)::int;

  insert into public.agendamento_extras (
    barbearia_id,
    agendamento_id,
    barbeiro_id,
    servico_id,
    descricao,
    valor_centavos,
    comissao_pct_snapshot,
    comissao_centavos,
    registrado_por_perfil_id
  )
  values (
    v_barbearia_id,
    v_ag.id,
    v_ag.barbeiro_id,
    p_servico_id,
    v_descricao,
    v_valor,
    v_pct,
    v_comissao,
    auth.uid()
  )
  returning id into v_extra_id;

  perform public.recalcular_totais_agendamento(v_ag.id);

  insert into public.agendamento_eventos (
    barbearia_id, agendamento_id, tipo, ator_tipo, ator_perfil_id, detalhes
  )
  values (
    v_barbearia_id,
    v_ag.id,
    'extra_adicionado',
    v_papel,
    auth.uid(),
    jsonb_build_object(
      'extra_id', v_extra_id,
      'descricao', v_descricao,
      'valor_centavos', v_valor,
      'comissao_pct', v_pct,
      'comissao_centavos', v_comissao
    )
  );

  return jsonb_build_object('ok', true, 'id', v_extra_id);
end;
$$;

-- ============================================================
-- 4) Remover extra
-- ============================================================
create or replace function public.remover_extra_agendamento(p_extra_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_barbearia_id uuid;
  v_papel text;
  v_meu_barbeiro_id uuid;
  v_extra record;
  v_ag record;
begin
  v_barbearia_id := public.meu_barbearia_id();
  v_papel := public.meu_papel();
  v_meu_barbeiro_id := public.meu_barbeiro_id();

  if v_barbearia_id is null or v_papel is null then
    raise exception 'NAO_AUTENTICADO';
  end if;

  select * into v_extra
  from public.agendamento_extras
  where id = p_extra_id
    and barbearia_id = v_barbearia_id;

  if not found then
    raise exception 'EXTRA_NAO_ENCONTRADO';
  end if;

  select * into v_ag
  from public.agendamentos
  where id = v_extra.agendamento_id
    and barbearia_id = v_barbearia_id;

  if v_papel <> 'dono' and v_extra.barbeiro_id <> v_meu_barbeiro_id then
    raise exception 'SEM_PERMISSAO_BARBEIRO';
  end if;

  if v_papel <> 'dono' and public.semana_travada_para_barbeiro(v_barbearia_id, v_ag.barbeiro_id, v_ag.inicio) then
    raise exception 'SEMANA_FECHADA';
  end if;

  delete from public.agendamento_extras
  where id = v_extra.id;

  perform public.recalcular_totais_agendamento(v_extra.agendamento_id);

  insert into public.agendamento_eventos (
    barbearia_id, agendamento_id, tipo, ator_tipo, ator_perfil_id, detalhes
  )
  values (
    v_barbearia_id,
    v_extra.agendamento_id,
    'extra_removido',
    v_papel,
    auth.uid(),
    jsonb_build_object(
      'descricao', v_extra.descricao,
      'valor_centavos', v_extra.valor_centavos
    )
  );

  return jsonb_build_object('ok', true);
end;
$$;

-- ============================================================
-- 5) Atualizar pagamento/origem de atendimento já concluído (sem precisar reabrir)
-- ============================================================
create or replace function public.atualizar_pagamento_origem(
  p_agendamento_id uuid,
  p_forma_pagamento text,
  p_origem_cliente text
)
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
begin
  v_barbearia_id := public.meu_barbearia_id();
  v_papel := public.meu_papel();
  v_meu_barbeiro_id := public.meu_barbeiro_id();

  if v_barbearia_id is null or v_papel is null then
    raise exception 'NAO_AUTENTICADO';
  end if;

  if p_forma_pagamento not in ('pix', 'cartao_credito', 'cartao_debito', 'dinheiro', 'outro') then
    raise exception 'FORMA_PAGAMENTO_INVALIDA';
  end if;

  if p_origem_cliente not in ('instagram', 'google', 'ads', 'porta', 'indicacao', 'nao_informada') then
    raise exception 'ORIGEM_INVALIDA';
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

  if v_papel <> 'dono' and public.semana_travada_para_barbeiro(v_barbearia_id, v_ag.barbeiro_id, v_ag.inicio) then
    raise exception 'SEMANA_FECHADA';
  end if;

  if v_ag.status <> 'concluido' then
    raise exception 'STATUS_INVALIDO';
  end if;

  update public.agendamentos
  set forma_pagamento = p_forma_pagamento,
      origem_cliente = p_origem_cliente
  where id = v_ag.id;

  insert into public.agendamento_eventos (
    barbearia_id, agendamento_id, tipo, ator_tipo, ator_perfil_id, detalhes
  )
  values (
    v_barbearia_id,
    v_ag.id,
    'editado',
    v_papel,
    auth.uid(),
    jsonb_build_object(
      'forma_pagamento', p_forma_pagamento,
      'origem_cliente', p_origem_cliente
    )
  );

  return jsonb_build_object('ok', true);
end;
$$;

-- ============================================================
-- 6) Reabrir atendimento (com auditoria e trava de semana fechada p/ barbeiro)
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
        concluido_por_perfil_id = null,
        falta_marcada_em = null,
        cancelado_em = null,
        cancelado_por = null,
        comissao_servico_pct_snapshot = null,
        comissao_extra_pct_snapshot = null,
        comissao_servico_centavos = 0,
        valor_total_centavos = 0,
        comissao_total_centavos = 0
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

-- Permissões explícitas
revoke execute on function public.semana_travada_para_barbeiro(uuid, uuid, timestamptz) from anon, public;
revoke execute on function public.recalcular_totais_agendamento(uuid) from anon, public, authenticated;

revoke execute on function public.concluir_agendamento(uuid, text, text) from anon, public;
revoke execute on function public.marcar_falta(uuid, text) from anon, public;
revoke execute on function public.adicionar_extra_agendamento(uuid, uuid, text, integer) from anon, public;
revoke execute on function public.remover_extra_agendamento(uuid) from anon, public;
revoke execute on function public.atualizar_pagamento_origem(uuid, text, text) from anon, public;
revoke execute on function public.reabrir_agendamento(uuid) from anon, public;

grant execute on function public.semana_travada_para_barbeiro(uuid, uuid, timestamptz) to authenticated, service_role;
grant execute on function public.recalcular_totais_agendamento(uuid) to service_role;
grant execute on function public.concluir_agendamento(uuid, text, text) to authenticated, service_role;
grant execute on function public.marcar_falta(uuid, text) to authenticated, service_role;
grant execute on function public.adicionar_extra_agendamento(uuid, uuid, text, integer) to authenticated, service_role;
grant execute on function public.remover_extra_agendamento(uuid) to authenticated, service_role;
grant execute on function public.atualizar_pagamento_origem(uuid, text, text) to authenticated, service_role;
grant execute on function public.reabrir_agendamento(uuid) to authenticated, service_role;
