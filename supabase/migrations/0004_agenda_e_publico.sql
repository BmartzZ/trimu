-- Trimu — Migration 0004: RPCs atômicas da agenda, link público e cancelamento por token
-- Execute no SQL Editor do Supabase (após 0001, 0002 e 0003).

-- ============================================================
-- 1) Criar agendamento pelo link público (chamada via service_role na API Route)
-- ============================================================
create or replace function public.criar_agendamento_publico(
  p_barbearia_id uuid,
  p_barbeiro_id uuid,
  p_servico_id uuid,
  p_inicio timestamptz,
  p_cliente_nome text,
  p_cliente_telefone_raw text,
  p_cliente_telefone_norm text,
  p_origem_cliente text,
  p_token_cancelamento_hash text,
  p_observacoes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_servico record;
  v_barbeiro record;
  v_cliente_id uuid;
  v_fim timestamptz;
  v_agendamento_id uuid;
  v_futuros_ativos integer;
  v_origem text;
begin
  -- Valida serviço ativo e online da própria barbearia
  select id, nome, duracao_min, preco_centavos
    into v_servico
  from public.servicos
  where id = p_servico_id
    and barbearia_id = p_barbearia_id
    and tipo = 'servico'
    and ativo = true
    and disponivel_online = true;

  if not found then
    raise exception 'SERVICO_INDISPONIVEL';
  end if;

  -- Valida barbeiro ativo e online da própria barbearia
  select id, nome, apelido
    into v_barbeiro
  from public.barbeiros
  where id = p_barbeiro_id
    and barbearia_id = p_barbearia_id
    and ativo = true
    and aceita_agendamento_online = true;

  if not found then
    raise exception 'BARBEIRO_INDISPONIVEL';
  end if;

  v_origem := case
    when p_origem_cliente in ('instagram', 'google', 'ads', 'porta', 'indicacao', 'nao_informada')
      then p_origem_cliente
    else 'nao_informada'
  end;

  -- Busca ou cria cliente sem sobrescrever nome/origem já conhecidos
  select id into v_cliente_id
  from public.clientes
  where barbearia_id = p_barbearia_id
    and telefone_normalizado = p_cliente_telefone_norm
  limit 1;

  if v_cliente_id is null then
    insert into public.clientes (
      barbearia_id, nome, telefone_whatsapp, telefone_normalizado, origem_inicial
    )
    values (
      p_barbearia_id,
      trim(p_cliente_nome),
      trim(p_cliente_telefone_raw),
      p_cliente_telefone_norm,
      v_origem
    )
    returning id into v_cliente_id;
  else
    -- Atualiza origem apenas se ainda não estava informada
    update public.clientes
    set origem_inicial = v_origem
    where id = v_cliente_id
      and origem_inicial = 'nao_informada'
      and v_origem <> 'nao_informada';
  end if;

  -- Proteção anti-spam: máximo de 5 agendamentos futuros ativos por telefone na loja
  select count(*) into v_futuros_ativos
  from public.agendamentos
  where barbearia_id = p_barbearia_id
    and cliente_id = v_cliente_id
    and status = 'agendado'
    and inicio > now();

  if v_futuros_ativos >= 5 then
    raise exception 'LIMITE_AGENDAMENTOS_FUTUROS';
  end if;

  v_fim := p_inicio + make_interval(mins => v_servico.duracao_min);

  begin
    insert into public.agendamentos (
      barbearia_id,
      barbeiro_id,
      cliente_id,
      servico_id,
      servico_nome_snapshot,
      preco_servico_centavos,
      duracao_min,
      inicio,
      fim,
      status,
      canal_agendamento,
      origem_cliente,
      token_cancelamento_hash,
      observacoes
    )
    values (
      p_barbearia_id,
      p_barbeiro_id,
      v_cliente_id,
      v_servico.id,
      v_servico.nome,
      v_servico.preco_centavos,
      v_servico.duracao_min,
      p_inicio,
      v_fim,
      'agendado',
      'link_publico',
      v_origem,
      p_token_cancelamento_hash,
      nullif(trim(coalesce(p_observacoes, '')), '')
    )
    returning id into v_agendamento_id;
  exception
    when exclusion_violation then
      raise exception 'HORARIO_OCUPADO';
  end;

  insert into public.agendamento_eventos (
    barbearia_id, agendamento_id, tipo, ator_tipo, detalhes
  )
  values (
    p_barbearia_id,
    v_agendamento_id,
    'criado',
    'cliente',
    jsonb_build_object(
      'canal', 'link_publico',
      'servico', v_servico.nome,
      'preco_centavos', v_servico.preco_centavos
    )
  );

  return jsonb_build_object(
    'id', v_agendamento_id,
    'inicio', p_inicio,
    'fim', v_fim,
    'duracao_min', v_servico.duracao_min,
    'servico_nome', v_servico.nome,
    'preco_servico_centavos', v_servico.preco_centavos,
    'barbeiro_id', v_barbeiro.id,
    'barbeiro_nome', coalesce(v_barbeiro.apelido, v_barbeiro.nome)
  );
end;
$$;

-- ============================================================
-- 2) Cancelar agendamento pelo token público (hash SHA-256)
-- ============================================================
create or replace function public.cancelar_agendamento_por_token(
  p_slug text,
  p_token_hash text,
  p_motivo text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ag record;
begin
  select a.id, a.barbearia_id, a.status, a.inicio, a.servico_nome_snapshot
    into v_ag
  from public.agendamentos a
  join public.barbearias b on b.id = a.barbearia_id
  where b.slug = lower(trim(p_slug))
    and b.ativo = true
    and a.token_cancelamento_hash = p_token_hash
  limit 1;

  if not found then
    raise exception 'AGENDAMENTO_NAO_ENCONTRADO';
  end if;

  if v_ag.status = 'cancelado' then
    return jsonb_build_object('ok', true, 'ja_cancelado', true, 'id', v_ag.id);
  end if;

  if v_ag.status <> 'agendado' then
    raise exception 'AGENDAMENTO_JA_ENCERRADO';
  end if;

  update public.agendamentos
  set status = 'cancelado',
      cancelado_por = 'cliente',
      cancelado_em = now(),
      motivo_cancelamento = nullif(trim(coalesce(p_motivo, '')), '')
  where id = v_ag.id;

  insert into public.agendamento_eventos (
    barbearia_id, agendamento_id, tipo, ator_tipo, detalhes
  )
  values (
    v_ag.barbearia_id,
    v_ag.id,
    'cancelado',
    'cliente',
    jsonb_build_object(
      'motivo', nullif(trim(coalesce(p_motivo, '')), ''),
      'via', 'link_publico'
    )
  );

  return jsonb_build_object('ok', true, 'ja_cancelado', false, 'id', v_ag.id);
end;
$$;

-- ============================================================
-- 3) Criar agendamento manual / encaixe pelo painel (dono ou barbeiro da própria cadeira)
-- ============================================================
create or replace function public.criar_agendamento_manual(
  p_barbeiro_id uuid,
  p_servico_id uuid,
  p_inicio timestamptz,
  p_cliente_id uuid default null,
  p_cliente_nome text default null,
  p_cliente_telefone_raw text default null,
  p_cliente_telefone_norm text default null,
  p_origem_cliente text default 'porta',
  p_token_cancelamento_hash text default null,
  p_observacoes text default null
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
  v_servico record;
  v_barbeiro record;
  v_cliente_id uuid;
  v_fim timestamptz;
  v_agendamento_id uuid;
  v_origem text;
begin
  v_barbearia_id := public.meu_barbearia_id();
  v_papel := public.meu_papel();
  v_meu_barbeiro_id := public.meu_barbeiro_id();

  if v_barbearia_id is null or v_papel is null then
    raise exception 'NAO_AUTENTICADO';
  end if;

  if v_papel <> 'dono' and p_barbeiro_id <> v_meu_barbeiro_id then
    raise exception 'SEM_PERMISSAO_BARBEIRO';
  end if;

  select id, nome, duracao_min, preco_centavos
    into v_servico
  from public.servicos
  where id = p_servico_id
    and barbearia_id = v_barbearia_id
    and tipo = 'servico'
    and ativo = true;

  if not found then
    raise exception 'SERVICO_INDISPONIVEL';
  end if;

  select id, nome, apelido
    into v_barbeiro
  from public.barbeiros
  where id = p_barbeiro_id
    and barbearia_id = v_barbearia_id
    and ativo = true;

  if not found then
    raise exception 'BARBEIRO_INDISPONIVEL';
  end if;

  v_origem := case
    when p_origem_cliente in ('instagram', 'google', 'ads', 'porta', 'indicacao', 'nao_informada')
      then p_origem_cliente
    else 'porta'
  end;

  if p_cliente_id is not null then
    select id into v_cliente_id
    from public.clientes
    where id = p_cliente_id
      and barbearia_id = v_barbearia_id;

    if not found then
      raise exception 'CLIENTE_NAO_ENCONTRADO';
    end if;
  else
    if p_cliente_telefone_norm is null or char_length(trim(coalesce(p_cliente_nome, ''))) < 2 then
      raise exception 'DADOS_CLIENTE_INVALIDOS';
    end if;

    select id into v_cliente_id
    from public.clientes
    where barbearia_id = v_barbearia_id
      and telefone_normalizado = p_cliente_telefone_norm
    limit 1;

    if v_cliente_id is null then
      insert into public.clientes (
        barbearia_id, nome, telefone_whatsapp, telefone_normalizado, origem_inicial
      )
      values (
        v_barbearia_id,
        trim(p_cliente_nome),
        trim(p_cliente_telefone_raw),
        p_cliente_telefone_norm,
        v_origem
      )
      returning id into v_cliente_id;
    end if;
  end if;

  v_fim := p_inicio + make_interval(mins => v_servico.duracao_min);

  begin
    insert into public.agendamentos (
      barbearia_id,
      barbeiro_id,
      cliente_id,
      servico_id,
      servico_nome_snapshot,
      preco_servico_centavos,
      duracao_min,
      inicio,
      fim,
      status,
      canal_agendamento,
      origem_cliente,
      token_cancelamento_hash,
      observacoes
    )
    values (
      v_barbearia_id,
      p_barbeiro_id,
      v_cliente_id,
      v_servico.id,
      v_servico.nome,
      v_servico.preco_centavos,
      v_servico.duracao_min,
      p_inicio,
      v_fim,
      'agendado',
      'manual_painel',
      v_origem,
      p_token_cancelamento_hash,
      nullif(trim(coalesce(p_observacoes, '')), '')
    )
    returning id into v_agendamento_id;
  exception
    when exclusion_violation then
      raise exception 'HORARIO_OCUPADO';
  end;

  insert into public.agendamento_eventos (
    barbearia_id, agendamento_id, tipo, ator_tipo, ator_perfil_id, detalhes
  )
  values (
    v_barbearia_id,
    v_agendamento_id,
    'criado',
    v_papel,
    auth.uid(),
    jsonb_build_object(
      'canal', 'manual_painel',
      'servico', v_servico.nome,
      'preco_centavos', v_servico.preco_centavos
    )
  );

  return jsonb_build_object(
    'id', v_agendamento_id,
    'inicio', p_inicio,
    'fim', v_fim
  );
end;
$$;

-- ============================================================
-- 4) Cancelar agendamento pelo painel (dono ou próprio barbeiro)
-- ============================================================
create or replace function public.cancelar_agendamento_interno(
  p_agendamento_id uuid,
  p_motivo text default null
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

  select id, barbeiro_id, status
    into v_ag
  from public.agendamentos
  where id = p_agendamento_id
    and barbearia_id = v_barbearia_id;

  if not found then
    raise exception 'AGENDAMENTO_NAO_ENCONTRADO';
  end if;

  if v_papel <> 'dono' and v_ag.barbeiro_id <> v_meu_barbeiro_id then
    raise exception 'SEM_PERMISSAO_BARBEIRO';
  end if;

  if v_ag.status <> 'agendado' then
    raise exception 'AGENDAMENTO_JA_ENCERRADO';
  end if;

  update public.agendamentos
  set status = 'cancelado',
      cancelado_por = v_papel,
      cancelado_em = now(),
      motivo_cancelamento = nullif(trim(coalesce(p_motivo, '')), '')
  where id = v_ag.id;

  insert into public.agendamento_eventos (
    barbearia_id, agendamento_id, tipo, ator_tipo, ator_perfil_id, detalhes
  )
  values (
    v_barbearia_id,
    v_ag.id,
    'cancelado',
    v_papel,
    auth.uid(),
    jsonb_build_object('motivo', nullif(trim(coalesce(p_motivo, '')), ''))
  );

  return jsonb_build_object('ok', true, 'id', v_ag.id);
end;
$$;

-- Permissões explícitas
revoke execute on function public.criar_agendamento_publico(uuid, uuid, uuid, timestamptz, text, text, text, text, text, text) from anon, public, authenticated;
grant execute on function public.criar_agendamento_publico(uuid, uuid, uuid, timestamptz, text, text, text, text, text, text) to service_role;

revoke execute on function public.cancelar_agendamento_por_token(text, text, text) from anon, public, authenticated;
grant execute on function public.cancelar_agendamento_por_token(text, text, text) to service_role;

revoke execute on function public.criar_agendamento_manual(uuid, uuid, timestamptz, uuid, text, text, text, text, text, text) from anon, public;
grant execute on function public.criar_agendamento_manual(uuid, uuid, timestamptz, uuid, text, text, text, text, text, text) to authenticated, service_role;

revoke execute on function public.cancelar_agendamento_interno(uuid, text) from anon, public;
grant execute on function public.cancelar_agendamento_interno(uuid, text) to authenticated, service_role;
