-- Trimu — Migration 0005: E-mail do cliente no agendamento público
-- Execute no SQL Editor do Supabase (após 0001–0004).

alter table public.clientes
  add column if not exists email text;

-- Atualiza RPC criar_agendamento_publico para aceitar e salvar p_cliente_email
drop function if exists public.criar_agendamento_publico(
  uuid, uuid, uuid, timestamptz, text, text, text, text, text, text
);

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
  p_observacoes text default null,
  p_cliente_email text default null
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
  v_email text;
begin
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

  v_email := nullif(lower(trim(coalesce(p_cliente_email, ''))), '');

  select id into v_cliente_id
  from public.clientes
  where barbearia_id = p_barbearia_id
    and telefone_normalizado = p_cliente_telefone_norm
  limit 1;

  if v_cliente_id is null then
    insert into public.clientes (
      barbearia_id, nome, telefone_whatsapp, telefone_normalizado, email, origem_inicial
    )
    values (
      p_barbearia_id,
      trim(p_cliente_nome),
      trim(p_cliente_telefone_raw),
      p_cliente_telefone_norm,
      v_email,
      v_origem
    )
    returning id into v_cliente_id;
  else
    update public.clientes
    set origem_inicial = case
          when origem_inicial = 'nao_informada' and v_origem <> 'nao_informada'
            then v_origem
          else origem_inicial
        end,
        email = case
          when v_email is not null and (email is null or trim(email) = '')
            then v_email
          else email
        end
    where id = v_cliente_id;
  end if;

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
      'preco_centavos', v_servico.preco_centavos,
      'email', v_email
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
    'barbeiro_nome', coalesce(v_barbeiro.apelido, v_barbeiro.nome),
    'cliente_email', v_email
  );
end;
$$;

revoke execute on function public.criar_agendamento_publico(
  uuid, uuid, uuid, timestamptz, text, text, text, text, text, text, text
) from anon, public, authenticated;

grant execute on function public.criar_agendamento_publico(
  uuid, uuid, uuid, timestamptz, text, text, text, text, text, text, text
) to service_role;
