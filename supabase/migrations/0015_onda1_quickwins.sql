-- Trimu — Migration 0015: Quick Wins Onda 1 (B5: cliente sem contato + nullable telefone_normalizado)
-- Execute no SQL Editor do Supabase (após 0014_comanda_editavel_remarcar.sql).

-- ============================================================
-- 1) Adiciona flag sem_contato em clientes e permite telefone_normalizado NULL
-- ============================================================
alter table public.clientes
  add column if not exists sem_contato boolean not null default false;

alter table public.clientes
  alter column telefone_normalizado drop not null;

-- Remove check antigo que não previa NULL (procura pelo nome padrão ou explícito)
do $$
declare
  v_con text;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.clientes'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%telefone_normalizado%'
  loop
    execute format('alter table public.clientes drop constraint if exists %I', v_con);
  end loop;
end $$;

alter table public.clientes
  add constraint chk_clientes_telefone_normalizado check (
    telefone_normalizado is null
    or telefone_normalizado ~ '^[0-9]{10,15}$'
  );

-- ============================================================
-- 2) Atualiza RPC criar_agendamento_manual para suportar p_sem_contato (B5)
--    (Mantém compatibilidade com chamadas antigas via default false)
-- ============================================================
drop function if exists public.criar_agendamento_manual(
  uuid, uuid, timestamptz, uuid, text, text, text, text, text, text
);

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
  p_observacoes text default null,
  p_sem_contato boolean default false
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
  v_tel_norm text;
  v_tel_raw text;
  v_sem_contato boolean;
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
    if char_length(trim(coalesce(p_cliente_nome, ''))) < 2 then
      raise exception 'DADOS_CLIENTE_INVALIDOS';
    end if;

    v_sem_contato := coalesce(p_sem_contato, false);
    v_tel_norm := nullif(trim(coalesce(p_cliente_telefone_norm, '')), '');
    v_tel_raw := trim(coalesce(p_cliente_telefone_raw, ''));

    if not v_sem_contato and v_tel_norm is null then
      raise exception 'DADOS_CLIENTE_INVALIDOS';
    end if;

    if not v_sem_contato and v_tel_norm is not null then
      select id into v_cliente_id
      from public.clientes
      where barbearia_id = v_barbearia_id
        and telefone_normalizado = v_tel_norm
      limit 1;
    end if;

    if v_cliente_id is null then
      insert into public.clientes (
        barbearia_id, nome, telefone_whatsapp, telefone_normalizado, origem_inicial, sem_contato
      )
      values (
        v_barbearia_id,
        trim(p_cliente_nome),
        case when v_sem_contato then '' else v_tel_raw end,
        case when v_sem_contato then null else v_tel_norm end,
        v_origem,
        v_sem_contato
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
      'preco_centavos', v_servico.preco_centavos,
      'sem_contato', coalesce(p_sem_contato, false)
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

revoke execute on function public.criar_agendamento_manual(
  uuid, uuid, timestamptz, uuid, text, text, text, text, text, text, boolean
) from anon, public;
grant execute on function public.criar_agendamento_manual(
  uuid, uuid, timestamptz, uuid, text, text, text, text, text, text, boolean
) to authenticated, service_role;
