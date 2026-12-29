-- Trimu — Migration 0014: Comanda editável (R$ 0,00 / desconto), motivo obrigatório, notas e remarcar interno
-- Execute no SQL Editor do Supabase (após 0013_fase2_fundacoes.sql).
-- Regras:
--   - Barbeiro PODE fechar comanda zerada ou com desconto, SEMPRE com motivo obrigatório.
--   - Motivo obrigatório quando valor_pago < valor_tabela (incluindo R$ 0,00).
--   - Se motivo = 'outro', observação (obs_comanda) é obrigatória (mín. 2 caracteres).
--   - Arredondamento monetário exato HALF-UP (nunca float).
--   - Remarcar interno respeita GiST anti-double-booking (S9) e registra remarcado_em + audit_logs.

-- ============================================================
-- 1) Helper exato HALF-UP em PostgreSQL (para inteiros em centavos)
-- ============================================================
create or replace function public.calcular_percentual_half_up(
  p_valor_centavos integer,
  p_pct numeric
)
returns integer
language sql
immutable
as $$
  select case
    when p_valor_centavos <= 0 or coalesce(p_pct, 0) <= 0 then 0
    else floor((p_valor_centavos::numeric * p_pct) / 100.0 + 0.5)::integer
  end;
$$;

-- ============================================================
-- 2) Atualiza recalcular_totais_agendamento para respeitar comanda com desconto/zerada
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
  v_tabela_centavos integer;
  v_pago_centavos integer;
  v_desconto_centavos integer;
  v_comissao_total integer;
begin
  select *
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

  v_tabela_centavos := greatest(0, v_ag.preco_servico_centavos + v_extras_valor);

  if v_ag.status = 'concluido' then
    -- Se foi fechada com ajuste explícito (motivo_ajuste preenchido ou valor_pago diferente da tabela)
    if v_ag.motivo_ajuste is not null
       or (coalesce(v_ag.desconto, 0) > 0)
    then
      v_pago_centavos := greatest(0, round(coalesce(v_ag.valor_pago, 0) * 100)::int);
      v_desconto_centavos := greatest(0, v_tabela_centavos - v_pago_centavos);
      v_comissao_total := greatest(0, v_ag.comissao_servico_centavos + v_extras_comissao);

      if v_ag.motivo_ajuste = 'voucher_cortesia' then
        v_comissao_total := 0;
      elsif v_ag.motivo_ajuste <> 'vale_presente' and v_pago_centavos = 0 then
        v_comissao_total := 0;
      end if;

      update public.agendamentos
      set valor_extras_centavos = v_extras_valor,
          comissao_extras_centavos = v_extras_comissao,
          valor_tabela = round(v_tabela_centavos / 100.0, 2),
          desconto = round(v_desconto_centavos / 100.0, 2),
          valor_total_centavos = v_pago_centavos,
          comissao_total_centavos = v_comissao_total,
          comissao_calculada = round(v_comissao_total / 100.0, 2)
      where id = p_agendamento_id;
    else
      v_comissao_total := greatest(0, v_ag.comissao_servico_centavos + v_extras_comissao);
      update public.agendamentos
      set valor_extras_centavos = v_extras_valor,
          comissao_extras_centavos = v_extras_comissao,
          valor_tabela = round(v_tabela_centavos / 100.0, 2),
          desconto = 0,
          valor_pago = round(v_tabela_centavos / 100.0, 2),
          valor_total_centavos = v_tabela_centavos,
          comissao_total_centavos = v_comissao_total,
          comissao_calculada = round(v_comissao_total / 100.0, 2)
      where id = p_agendamento_id;
    end if;
  else
    update public.agendamentos
    set valor_extras_centavos = v_extras_valor,
        comissao_extras_centavos = v_extras_comissao,
        valor_tabela = round(v_tabela_centavos / 100.0, 2),
        valor_total_centavos = 0,
        comissao_total_centavos = 0
    where id = p_agendamento_id;
  end if;
end;
$$;

-- ============================================================
-- 3) Concluir comanda com valor editável, motivo obrigatório e notas (B1, 5.1, 5.6 parcial, F3)
-- ============================================================
create or replace function public.concluir_agendamento_v2(
  p_agendamento_id uuid,
  p_forma_pagamento text,
  p_origem_cliente text default null,
  p_valor_pago_centavos integer default null,
  p_motivo_ajuste text default null,
  p_obs_comanda text default null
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
  v_extras_valor integer;
  v_extras_comissao integer;
  v_tabela_centavos integer;
  v_pago_centavos integer;
  v_desconto_centavos integer;
  v_pago_serv integer;
  v_pago_extras integer;
  v_comissao_servico integer;
  v_comissao_extras integer;
  v_comissao_total integer;
  v_motivo_limpo text;
  v_obs_limpa text;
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

  select
    coalesce(sum(valor_centavos), 0)::int,
    coalesce(sum(comissao_centavos), 0)::int
    into v_extras_valor, v_extras_comissao
  from public.agendamento_extras
  where agendamento_id = v_ag.id;

  v_pct_servico := coalesce(v_barb.comissao_servico_pct, 0);
  v_pct_extra := coalesce(v_barb.comissao_extra_pct, v_pct_servico);

  v_tabela_centavos := greatest(0, v_ag.preco_servico_centavos + v_extras_valor);
  v_pago_centavos := coalesce(p_valor_pago_centavos, v_tabela_centavos);

  if v_pago_centavos < 0 then
    raise exception 'VALOR_PAGO_INVALIDO';
  end if;

  v_desconto_centavos := greatest(0, v_tabela_centavos - v_pago_centavos);
  v_motivo_limpo := nullif(trim(coalesce(p_motivo_ajuste, '')), '');
  v_obs_limpa := nullif(trim(coalesce(p_obs_comanda, '')), '');

  -- Regra bloqueante (UI + Banco): desconto ou comanda zerada exige motivo estruturado!
  if v_pago_centavos < v_tabela_centavos then
    if v_motivo_limpo is null or v_motivo_limpo not in (
      'visita_clube',
      'cliente_modelo',
      'voucher_cortesia',
      'vale_presente',
      'fidelidade',
      'desconto',
      'outro'
    ) then
      raise exception 'MOTIVO_AJUSTE_OBRIGATORIO';
    end if;

    if v_motivo_limpo = 'outro' and (v_obs_limpa is null or char_length(v_obs_limpa) < 2) then
      raise exception 'OBS_OBRIGATORIA_OUTRO';
    end if;
  else
    -- Quando valor pago >= valor tabela, limpa motivo de desconto (a menos que seja vale_presente)
    if v_motivo_limpo is not null and v_motivo_limpo not in (
      'visita_clube',
      'cliente_modelo',
      'voucher_cortesia',
      'vale_presente',
      'fidelidade',
      'desconto',
      'outro'
    ) then
      raise exception 'MOTIVO_AJUSTE_INVALIDO';
    end if;
    if v_motivo_limpo is distinct from 'vale_presente' then
      v_motivo_limpo := null;
    end if;
  end if;

  -- Cálculo exato HALF-UP da comissão (5.6 parcial)
  if v_motivo_limpo = 'voucher_cortesia' then
    v_comissao_servico := 0;
    v_comissao_extras := 0;
  elsif v_motivo_limpo = 'vale_presente' then
    -- Vale-presente pago gera comissão sobre o valor de tabela
    v_comissao_servico := public.calcular_percentual_half_up(v_ag.preco_servico_centavos, v_pct_servico);
    v_comissao_extras := v_extras_comissao;
  elsif v_pago_centavos = 0 then
    v_comissao_servico := 0;
    v_comissao_extras := 0;
  elsif v_pago_centavos < v_tabela_centavos then
    -- Desconto: comissão sobre o valor efetivamente pago (rateio proporcional HALF-UP se houver extras)
    if v_extras_valor <= 0 then
      v_comissao_servico := public.calcular_percentual_half_up(v_pago_centavos, v_pct_servico);
      v_comissao_extras := 0;
    else
      v_pago_serv := floor((v_pago_centavos::numeric * v_ag.preco_servico_centavos::numeric) / v_tabela_centavos::numeric + 0.5)::int;
      v_pago_extras := greatest(0, v_pago_centavos - v_pago_serv);
      v_comissao_servico := public.calcular_percentual_half_up(v_pago_serv, v_pct_servico);
      v_comissao_extras := public.calcular_percentual_half_up(v_pago_extras, v_pct_extra);
    end if;
  else
    -- Valor cheio ou superior: serviço + eventual acréscimo + extras integrais
    v_comissao_servico := public.calcular_percentual_half_up(
      v_ag.preco_servico_centavos + (v_pago_centavos - v_tabela_centavos),
      v_pct_servico
    );
    v_comissao_extras := v_extras_comissao;
  end if;

  v_comissao_total := greatest(0, v_comissao_servico + v_comissao_extras);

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
      valor_extras_centavos = v_extras_valor,
      comissao_extras_centavos = v_comissao_extras,
      valor_total_centavos = v_pago_centavos,
      comissao_total_centavos = v_comissao_total,
      valor_tabela = round(v_tabela_centavos / 100.0, 2),
      desconto = round(v_desconto_centavos / 100.0, 2),
      valor_pago = round(v_pago_centavos / 100.0, 2),
      comissao_calculada = round(v_comissao_total / 100.0, 2),
      motivo_ajuste = v_motivo_limpo,
      obs_comanda = coalesce(v_obs_limpa, obs_comanda),
      fechado_em = now(),
      concluido_em = now(),
      concluido_por_perfil_id = auth.uid()
  where id = v_ag.id;

  -- Mantém compatibilidade com a soma de origem inicial do cliente
  if v_origem_final <> 'nao_informada' then
    update public.clientes
    set origem_inicial = v_origem_final
    where id = v_ag.cliente_id
      and barbearia_id = v_barbearia_id
      and origem_inicial = 'nao_informada';
  end if;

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
      'valor_tabela_centavos', v_tabela_centavos,
      'desconto_centavos', v_desconto_centavos,
      'valor_pago_centavos', v_pago_centavos,
      'motivo_ajuste', v_motivo_limpo,
      'comissao_servico_pct', v_pct_servico,
      'comissao_total_centavos', v_comissao_total
    )
  );

  return jsonb_build_object(
    'ok', true,
    'id', v_ag.id,
    'valor_tabela_centavos', v_tabela_centavos,
    'desconto_centavos', v_desconto_centavos,
    'valor_pago_centavos', v_pago_centavos,
    'comissao_total_centavos', v_comissao_total
  );
end;
$$;

-- ============================================================
-- 4) Salvar notas da comanda (F3)
-- ============================================================
create or replace function public.salvar_obs_comanda(
  p_agendamento_id uuid,
  p_obs_comanda text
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
  v_obs_limpa text;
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

  v_obs_limpa := nullif(trim(coalesce(p_obs_comanda, '')), '');

  update public.agendamentos
  set obs_comanda = v_obs_limpa
  where id = v_ag.id;

  insert into public.agendamento_eventos (
    barbearia_id, agendamento_id, tipo, ator_tipo, ator_perfil_id, detalhes
  )
  values (
    v_barbearia_id,
    v_ag.id,
    'nota_atualizada',
    v_papel,
    auth.uid(),
    jsonb_build_object('obs_comanda', v_obs_limpa)
  );

  return jsonb_build_object('ok', true, 'id', v_ag.id, 'obs_comanda', v_obs_limpa);
end;
$$;

-- ============================================================
-- 5) Remarcar agendamento dentro da própria comanda (F2 + S9 + audit_logs)
-- ============================================================
create or replace function public.remarcar_agendamento_interno(
  p_agendamento_id uuid,
  p_novo_barbeiro_id uuid,
  p_novo_inicio timestamptz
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
  v_barb_id uuid;
  v_novo_fim timestamptz;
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

  v_barb_id := case
    when v_papel = 'dono' and p_novo_barbeiro_id is not null then p_novo_barbeiro_id
    else v_ag.barbeiro_id
  end;

  -- Garante que o barbeiro pertence à mesma barbearia e está ativo
  if not exists (
    select 1
    from public.barbeiros
    where id = v_barb_id
      and barbearia_id = v_barbearia_id
      and ativo = true
  ) then
    raise exception 'BARBEIRO_INVALIDO';
  end if;

  v_novo_fim := p_novo_inicio + make_interval(mins => v_ag.duracao_min);

  begin
    update public.agendamentos
    set barbeiro_id = v_barb_id,
        inicio = p_novo_inicio,
        fim = v_novo_fim,
        remarcado_em = now()
    where id = v_ag.id;
  exception
    when exclusion_violation then
      raise exception 'HORARIO_OCUPADO';
  end;

  insert into public.agendamento_eventos (
    barbearia_id, agendamento_id, tipo, ator_tipo, ator_perfil_id, detalhes
  )
  values (
    v_barbearia_id,
    v_ag.id,
    'remarcado',
    v_papel,
    auth.uid(),
    jsonb_build_object(
      'inicio_anterior', v_ag.inicio,
      'inicio_novo', p_novo_inicio,
      'barbeiro_anterior', v_ag.barbeiro_id,
      'barbeiro_novo', v_barb_id
    )
  );

  return jsonb_build_object(
    'ok', true,
    'id', v_ag.id,
    'inicio', p_novo_inicio,
    'fim', v_novo_fim,
    'barbeiro_id', v_barb_id
  );
end;
$$;

-- ============================================================
-- 6) Atualiza reabrir_agendamento para limpar campos financeiros de ajuste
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

-- ============================================================
-- 7) Garante audit_logs.motivo preenchido também no fechamento (status = 'concluido')
-- ============================================================
create or replace function public.auditar_agendamentos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_acao text := null;
  v_motivo text := null;
begin
  if tg_op = 'INSERT' then
    if new.agendado_em is null then
      new.agendado_em := coalesce(new.created_at, now());
    end if;
    return new;
  end if;

  if new.status <> old.status then
    if new.status = 'cancelado' then
      new.cancelado_em := coalesce(new.cancelado_em, now());
      v_acao := 'cancelado';
      v_motivo := new.motivo_cancelamento;
    elsif new.status = 'falta' then
      new.faltou_em := coalesce(new.faltou_em, now());
      new.falta_marcada_em := coalesce(new.falta_marcada_em, new.faltou_em);
      v_acao := 'falta';
    elsif new.status = 'concluido' then
      new.fechado_em := coalesce(new.fechado_em, now());
      new.concluido_em := coalesce(new.concluido_em, new.fechado_em);
      v_acao := 'fechado';
      v_motivo := coalesce(new.motivo_ajuste, new.obs_comanda);
    elsif new.status = 'agendado' and old.status in ('concluido', 'falta', 'cancelado') then
      new.reaberto_em := now();
      v_acao := 'reaberto';
    end if;
  end if;

  if new.inicio is distinct from old.inicio or new.fim is distinct from old.fim then
    new.remarcado_em := now();
    if v_acao is null then
      v_acao := 'remarcado';
    end if;
  end if;

  if v_acao is null and (
    new.comissao_ajustada is distinct from old.comissao_ajustada
    or new.desconto is distinct from old.desconto
    or new.valor_pago is distinct from old.valor_pago
    or new.motivo_ajuste is distinct from old.motivo_ajuste
  ) then
    v_acao := 'financeiro_ajustado';
    v_motivo := coalesce(new.motivo_ajuste, new.obs_comanda);
  end if;

  if v_acao is not null then
    insert into public.audit_logs (
      barbearia_id,
      usuario_id,
      entidade,
      entidade_id,
      acao,
      antes,
      depois,
      motivo
    ) values (
      new.barbearia_id,
      auth.uid(),
      'agendamentos',
      new.id,
      v_acao,
      jsonb_build_object(
        'status', old.status,
        'inicio', old.inicio,
        'fim', old.fim,
        'valor_tabela', old.valor_tabela,
        'desconto', old.desconto,
        'valor_pago', old.valor_pago,
        'gorjeta', old.gorjeta,
        'comissao_calculada', old.comissao_calculada,
        'comissao_ajustada', old.comissao_ajustada,
        'motivo_ajuste', old.motivo_ajuste
      ),
      jsonb_build_object(
        'status', new.status,
        'inicio', new.inicio,
        'fim', new.fim,
        'valor_tabela', new.valor_tabela,
        'desconto', new.desconto,
        'valor_pago', new.valor_pago,
        'gorjeta', new.gorjeta,
        'comissao_calculada', new.comissao_calculada,
        'comissao_ajustada', new.comissao_ajustada,
        'motivo_ajuste', new.motivo_ajuste
      ),
      v_motivo
    );
  end if;

  return new;
end;
$$;

-- Permissões explícitas
revoke execute on function public.calcular_percentual_half_up(integer, numeric) from anon, public;
grant execute on function public.calcular_percentual_half_up(integer, numeric) to authenticated, service_role;

revoke execute on function public.concluir_agendamento_v2(uuid, text, text, integer, text, text) from anon, public;
grant execute on function public.concluir_agendamento_v2(uuid, text, text, integer, text, text) to authenticated, service_role;

revoke execute on function public.salvar_obs_comanda(uuid, text) from anon, public;
grant execute on function public.salvar_obs_comanda(uuid, text) to authenticated, service_role;

revoke execute on function public.remarcar_agendamento_interno(uuid, uuid, timestamptz) from anon, public;
grant execute on function public.remarcar_agendamento_interno(uuid, uuid, timestamptz) to authenticated, service_role;

revoke execute on function public.reabrir_agendamento(uuid) from anon, public;
grant execute on function public.reabrir_agendamento(uuid) to authenticated, service_role;
