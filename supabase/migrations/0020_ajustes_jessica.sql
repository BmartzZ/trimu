-- Trimu — Migration 0020 (Ajustes pós-validação VOSS / Jessica):
--   - #4 e #5: Atualiza agendamento_eventos_tipo_check para incluir 'remarcado' e 'nota_atualizada'
--   - #1: Bloqueia adicionar/remover itens em comanda JÁ FECHADA (status <> 'agendado') no banco!
--   - #6: Campo opcional comissao_valor_fixo NUMERIC(10,2) em servicos (comissão fixa em R$ por unidade)
--   - #11: Campo ativo boolean em clientes (arquivar cliente preservando histórico)
--   - Pedido novo (Auditoria): snapshot usuario_nome_snapshot / usuario_email_snapshot em audit_logs
--     + trava append-only (bloqueia UPDATE e DELETE mesmo pelo admin)
-- Execute no SQL Editor do Supabase (após 0019_grants_tabelas_0017_0018.sql).

-- ============================================================
-- 1) #4 e #5: Atualiza CHECK de agendamento_eventos.tipo
-- ============================================================
alter table public.agendamento_eventos drop constraint if exists agendamento_eventos_tipo_check;
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.agendamento_eventos'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%tipo%'
  loop
    execute format('alter table public.agendamento_eventos drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.agendamento_eventos
  add constraint agendamento_eventos_tipo_check check (
    tipo in (
      'criado',
      'concluido',
      'falta',
      'cancelado',
      'extra_adicionado',
      'extra_removido',
      'editado',
      'reaberto',
      'remarcado',
      'nota_atualizada'
    )
  );

-- ============================================================
-- 2) #6: Comissão fixa opcional em R$ por unidade no produto
-- ============================================================
alter table public.servicos
  add column if not exists comissao_valor_fixo numeric(10,2)
    check (comissao_valor_fixo is null or comissao_valor_fixo >= 0);

-- ============================================================
-- 3) #11: Arquivar cliente sem apagar histórico
-- ============================================================
alter table public.clientes
  add column if not exists ativo boolean not null default true;

create index if not exists idx_clientes_barbearia_ativo
  on public.clientes (barbearia_id, ativo, lower(nome));

-- ============================================================
-- 4) Auditoria imutável: snapshot de nome/e-mail da época + trava append-only
-- ============================================================
alter table public.audit_logs
  add column if not exists usuario_nome_snapshot text,
  add column if not exists usuario_email_snapshot text;

-- Backfill seguro dos registros antigos com o nome atual (se ainda não preenchido)
update public.audit_logs al
set usuario_nome_snapshot = p.nome,
    usuario_email_snapshot = p.email
from public.perfis p
where al.usuario_id = p.id
  and al.usuario_nome_snapshot is null;

create or replace function public.snapshot_usuario_audit_logs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nome text;
  v_email text;
begin
  if new.usuario_id is not null and new.usuario_nome_snapshot is null then
    select nome, email into v_nome, v_email
    from public.perfis
    where id = new.usuario_id;
    new.usuario_nome_snapshot := v_nome;
    new.usuario_email_snapshot := v_email;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_audit_logs_snapshot_usuario on public.audit_logs;
create trigger trg_audit_logs_snapshot_usuario
  before insert on public.audit_logs
  for each row execute function public.snapshot_usuario_audit_logs();

create or replace function public.block_audit_logs_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'AUDIT_LOGS_IMUTAVEL';
end;
$$;

drop trigger if exists trg_audit_logs_no_update on public.audit_logs;
create trigger trg_audit_logs_no_update
  before update on public.audit_logs
  for each row execute function public.block_audit_logs_mutation();

drop trigger if exists trg_audit_logs_no_delete on public.audit_logs;
create trigger trg_audit_logs_no_delete
  before delete on public.audit_logs
  for each row execute function public.block_audit_logs_mutation();

-- Permissões explícitas de audit_logs (dono lê e insere via app; ninguém altera/apaga)
grant select, insert on table public.audit_logs to authenticated;
grant all privileges on table public.audit_logs to service_role;

-- ============================================================
-- 5) #1: Bloqueia adicionar/remover itens em comanda FECHADA no banco!
--    #6: Respeita comissao_valor_fixo (R$ por unidade) se configurado no produto.
-- ============================================================
create or replace function public.adicionar_extra_agendamento(
  p_agendamento_id uuid,
  p_servico_id uuid default null,
  p_descricao text default null,
  p_valor_centavos integer default null,
  p_quantidade integer default 1,
  p_tipo_item text default null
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
  v_qtd integer;
  v_descricao text;
  v_preco_unit integer;
  v_custo_unit integer := 0;
  v_com_fixa_unit integer := null;
  v_valor integer;
  v_tipo_item text := 'produto';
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

  v_qtd := greatest(1, least(coalesce(p_quantidade, 1), 99));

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

  -- Trava absoluta (#1): comanda fechada/cancelada/falta NUNCA pode receber item sem reabrir com PIN!
  if v_ag.status = 'concluido' then
    raise exception 'COMANDA_FECHADA';
  end if;
  if v_ag.status <> 'agendado' then
    raise exception 'STATUS_INVALIDO';
  end if;

  if v_papel <> 'dono' and public.semana_travada_para_barbeiro(v_barbearia_id, v_ag.barbeiro_id, v_ag.inicio) then
    raise exception 'SEMANA_FECHADA';
  end if;

  if p_servico_id is not null then
    select id, nome, preco_centavos, preco_custo, comissao_valor_fixo, tipo
      into v_srv
    from public.servicos
    where id = p_servico_id
      and barbearia_id = v_barbearia_id
      and ativo = true;

    if not found then
      raise exception 'EXTRA_NAO_ENCONTRADO';
    end if;

    v_descricao := v_srv.nome;
    v_preco_unit := v_srv.preco_centavos;
    v_custo_unit := greatest(0, round(coalesce(v_srv.preco_custo, 0) * 100)::int);
    v_com_fixa_unit := case
      when v_srv.comissao_valor_fixo is not null then greatest(0, round(v_srv.comissao_valor_fixo * 100)::int)
      else null
    end;
    v_tipo_item := case
      when v_srv.tipo = 'bebida' then 'bebida'
      when v_srv.tipo = 'servico' then 'servico'
      else 'produto'
    end;
    v_valor := v_preco_unit * v_qtd;
  else
    v_descricao := trim(coalesce(p_descricao, ''));
    v_preco_unit := coalesce(p_valor_centavos, 0);
    if char_length(v_descricao) < 2 or v_preco_unit <= 0 then
      raise exception 'EXTRA_INVALIDO';
    end if;
    v_tipo_item := case
      when p_tipo_item = 'bebida' then 'bebida'
      else 'produto'
    end;
    v_custo_unit := 0;
    v_com_fixa_unit := null;
    v_valor := v_preco_unit * v_qtd;
  end if;

  select comissao_servico_pct, comissao_extra_pct
    into v_barb
  from public.barbeiros
  where id = v_ag.barbeiro_id
    and barbearia_id = v_barbearia_id;

  v_pct := coalesce(
    v_ag.comissao_extra_pct_snapshot,
    v_barb.comissao_extra_pct,
    v_barb.comissao_servico_pct,
    0
  );

  if v_tipo_item = 'bebida' then
    v_comissao := 0;
  elsif v_tipo_item = 'produto' and v_com_fixa_unit is not null then
    v_comissao := v_com_fixa_unit * v_qtd;
  else
    v_comissao := public.calcular_comissao_item_half_up(
      v_tipo_item,
      v_valor,
      v_custo_unit * v_qtd,
      v_pct
    );
  end if;

  insert into public.agendamento_extras (
    barbearia_id,
    agendamento_id,
    barbeiro_id,
    servico_id,
    descricao,
    tipo_item,
    quantidade,
    preco_unitario_centavos,
    preco_custo_centavos_snapshot,
    valor_centavos,
    comissao_pct_snapshot,
    comissao_calculada_centavos,
    comissao_centavos,
    comissao_override,
    registrado_por_perfil_id
  )
  values (
    v_barbearia_id,
    v_ag.id,
    v_ag.barbeiro_id,
    p_servico_id,
    v_descricao,
    v_tipo_item,
    v_qtd,
    v_preco_unit,
    v_custo_unit,
    v_valor,
    case when v_tipo_item = 'bebida' then 0 else v_pct end,
    v_comissao,
    v_comissao,
    false,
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
      'tipo_item', v_tipo_item,
      'quantidade', v_qtd,
      'valor_centavos', v_valor,
      'comissao_centavos', v_comissao
    )
  );

  insert into public.audit_logs (
    barbearia_id, usuario_id, entidade, entidade_id, acao, antes, depois, motivo
  ) values (
    v_barbearia_id,
    auth.uid(),
    'agendamento_extras',
    v_extra_id,
    'item_adicionado',
    null,
    jsonb_build_object(
      'agendamento_id', v_ag.id,
      'descricao', v_descricao,
      'tipo_item', v_tipo_item,
      'quantidade', v_qtd,
      'valor_centavos', v_valor,
      'comissao_centavos', v_comissao
    ),
    'Item adicionado na comanda'
  );

  return jsonb_build_object('ok', true, 'id', v_extra_id);
end;
$$;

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

  -- Trava absoluta (#1): comanda fechada NUNCA pode perder item sem reabrir com PIN!
  if v_ag.status = 'concluido' then
    raise exception 'COMANDA_FECHADA';
  end if;
  if v_ag.status <> 'agendado' then
    raise exception 'STATUS_INVALIDO';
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
      'quantidade', coalesce(v_extra.quantidade, 1),
      'valor_centavos', v_extra.valor_centavos
    )
  );

  insert into public.audit_logs (
    barbearia_id, usuario_id, entidade, entidade_id, acao, antes, depois, motivo
  ) values (
    v_barbearia_id,
    auth.uid(),
    'agendamento_extras',
    v_extra.id,
    'item_removido',
    jsonb_build_object(
      'agendamento_id', v_extra.agendamento_id,
      'descricao', v_extra.descricao,
      'quantidade', coalesce(v_extra.quantidade, 1),
      'valor_centavos', v_extra.valor_centavos,
      'comissao_centavos', v_extra.comissao_centavos
    ),
    null,
    'Item removido da comanda'
  );

  return jsonb_build_object('ok', true);
end;
$$;

-- Também trava ajuste manual de comissão em comanda fechada (#1)
create or replace function public.ajustar_comissao_extra(
  p_extra_id uuid,
  p_comissao_centavos integer default null,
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
  v_extra record;
  v_ag_status text;
  v_motivo_limpo text;
  v_nova_comissao integer;
  v_override boolean;
begin
  v_barbearia_id := public.meu_barbearia_id();
  v_papel := public.meu_papel();

  if v_barbearia_id is null or v_papel is null then
    raise exception 'NAO_AUTENTICADO';
  end if;

  if v_papel <> 'dono' then
    raise exception 'SOMENTE_DONO';
  end if;

  select * into v_extra
  from public.agendamento_extras
  where id = p_extra_id
    and barbearia_id = v_barbearia_id;

  if not found then
    raise exception 'EXTRA_NAO_ENCONTRADO';
  end if;

  select status into v_ag_status
  from public.agendamentos
  where id = v_extra.agendamento_id
    and barbearia_id = v_barbearia_id;

  if v_ag_status = 'concluido' then
    raise exception 'COMANDA_FECHADA';
  end if;

  v_motivo_limpo := nullif(trim(coalesce(p_motivo, '')), '');

  if p_comissao_centavos is null then
    v_nova_comissao := coalesce(v_extra.comissao_calculada_centavos, 0);
    v_override := false;
    v_motivo_limpo := coalesce(v_motivo_limpo, 'Restaurado para cálculo automático');
  else
    if p_comissao_centavos < 0 then
      raise exception 'COMISSAO_INVALIDA';
    end if;
    if v_motivo_limpo is null or char_length(v_motivo_limpo) < 2 then
      raise exception 'MOTIVO_OBRIGATORIO';
    end if;
    v_nova_comissao := p_comissao_centavos;
    v_override := true;
  end if;

  update public.agendamento_extras
  set comissao_centavos = v_nova_comissao,
      comissao_override = v_override,
      comissao_override_motivo = case when v_override then v_motivo_limpo else null end
  where id = v_extra.id;

  perform public.recalcular_totais_agendamento(v_extra.agendamento_id);

  insert into public.audit_logs (
    barbearia_id, usuario_id, entidade, entidade_id, acao, antes, depois, motivo
  ) values (
    v_barbearia_id,
    auth.uid(),
    'agendamento_extras',
    v_extra.id,
    case when v_override then 'comissao_override' else 'comissao_override_restaurada' end,
    jsonb_build_object(
      'agendamento_id', v_extra.agendamento_id,
      'descricao', v_extra.descricao,
      'tipo_item', v_extra.tipo_item,
      'comissao_centavos', v_extra.comissao_centavos,
      'comissao_override', v_extra.comissao_override
    ),
    jsonb_build_object(
      'agendamento_id', v_extra.agendamento_id,
      'descricao', v_extra.descricao,
      'tipo_item', v_extra.tipo_item,
      'comissao_centavos', v_nova_comissao,
      'comissao_override', v_override
    ),
    v_motivo_limpo
  );

  return jsonb_build_object(
    'ok', true,
    'id', v_extra.id,
    'comissao_centavos', v_nova_comissao,
    'comissao_override', v_override
  );
end;
$$;

revoke execute on function public.adicionar_extra_agendamento(uuid, uuid, text, integer, integer, text) from anon, public;
grant execute on function public.adicionar_extra_agendamento(uuid, uuid, text, integer, integer, text) to authenticated, service_role;

revoke execute on function public.remover_extra_agendamento(uuid) from anon, public;
grant execute on function public.remover_extra_agendamento(uuid) to authenticated, service_role;

revoke execute on function public.ajustar_comissao_extra(uuid, integer, text) from anon, public;
grant execute on function public.ajustar_comissao_extra(uuid, integer, text) to authenticated, service_role;

-- ============================================================
-- 6) #3 e #6: Corrige concluir_agendamento_v2 para:
--    a) Em visita_clube com produtos/extras, alocar o valor pago PRIMEIRO nos extras
--       (serviço fica R$ 0,00 e produto mantém comissão integral!).
--    b) Respeitar servicos.comissao_valor_fixo (R$ fixo por unidade) mesmo em comanda ajustada.
-- ============================================================
create or replace function public.concluir_agendamento_v2(
  p_agendamento_id uuid,
  p_forma_pagamento text,
  p_origem_cliente text default null,
  p_valor_pago_centavos integer default null,
  p_motivo_ajuste text default null,
  p_obs_comanda text default null,
  p_pagamentos jsonb default null,
  p_gorjeta_centavos integer default 0,
  p_gorjeta_forma text default null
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
  v_ex record;
  v_pct_servico numeric(5,2);
  v_pct_extra numeric(5,2);
  v_extras_valor integer;
  v_extras_comissao integer := 0;
  v_tabela_centavos integer;
  v_pago_centavos integer;
  v_desconto_centavos integer;
  v_pago_serv integer;
  v_pago_extras integer;
  v_comissao_servico integer := 0;
  v_comissao_extras integer := 0;
  v_comissao_total integer := 0;
  v_motivo_limpo text;
  v_obs_limpa text;
  v_origem_final text;
  v_gorjeta_cent integer;
  v_gorjeta_forma_limpa text;
  v_forma_principal text;
  v_pag_len integer;
  v_pag_sum integer := 0;
  v_pag_item jsonb;
  v_pag_forma text;
  v_pag_valor integer;
  v_maior_valor integer := -1;
  v_maior_forma text := null;
  v_estoque_ativo boolean := false;
  v_est_antes integer;
  v_est_depois integer;
  v_non_bebida_extras integer := 0;
  v_rem_pago_extras integer := 0;
  v_rem_non_bebida integer := 0;
  v_linha_pago integer;
  v_linha_com integer;
  v_has_override_extras boolean := false;
  v_com_fixa_cent integer;
begin
  v_barbearia_id := public.meu_barbearia_id();
  v_papel := public.meu_papel();
  v_meu_barbeiro_id := public.meu_barbeiro_id();

  if v_barbearia_id is null or v_papel is null then
    raise exception 'NAO_AUTENTICADO';
  end if;

  if p_forma_pagamento not in ('pix', 'cartao_credito', 'cartao_debito', 'dinheiro', 'vale_presente', 'outro') then
    raise exception 'FORMA_PAGAMENTO_INVALIDA';
  end if;

  v_gorjeta_cent := coalesce(p_gorjeta_centavos, 0);
  if v_gorjeta_cent < 0 then
    raise exception 'GORJETA_INVALIDA';
  end if;

  v_gorjeta_forma_limpa := nullif(trim(coalesce(p_gorjeta_forma, '')), '');
  if v_gorjeta_forma_limpa is not null and v_gorjeta_forma_limpa not in ('pix', 'credito', 'debito', 'dinheiro', 'outro') then
    raise exception 'GORJETA_FORMA_INVALIDA';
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
    coalesce(sum(comissao_centavos), 0)::int,
    coalesce(sum(case when tipo_item <> 'bebida' then valor_centavos else 0 end), 0)::int,
    coalesce(bool_or(comissao_override), false)
    into v_extras_valor, v_extras_comissao, v_non_bebida_extras, v_has_override_extras
  from public.agendamento_extras
  where agendamento_id = v_ag.id;

  v_pct_servico := coalesce(v_barb.comissao_servico_pct, 0);
  v_pct_extra := coalesce(v_barb.comissao_extra_pct, v_pct_servico);

  v_tabela_centavos := greatest(0, v_ag.preco_servico_centavos + v_extras_valor);
  v_pago_centavos := coalesce(p_valor_pago_centavos, v_tabela_centavos);

  if v_pago_centavos < 0 then
    raise exception 'VALOR_PAGO_INVALIDO';
  end if;

  -- Validação de pagamentos divididos (até 2 formas; soma == valor_pago)
  v_forma_principal := p_forma_pagamento;
  if v_pago_centavos > 0 and p_pagamentos is not null then
    if jsonb_typeof(p_pagamentos) <> 'array' then
      raise exception 'PAGAMENTOS_INVALIDOS';
    end if;
    v_pag_len := jsonb_array_length(p_pagamentos);
    if v_pag_len < 1 or v_pag_len > 2 then
      raise exception 'MAXIMO_2_FORMAS_PAGAMENTO';
    end if;

    v_pag_sum := 0;
    for v_pag_item in select * from jsonb_array_elements(p_pagamentos)
    loop
      v_pag_forma := coalesce(v_pag_item->>'forma', '');
      v_pag_valor := coalesce((v_pag_item->>'valor_centavos')::int, 0);
      if v_pag_forma not in ('pix', 'credito', 'debito', 'dinheiro', 'vale_presente', 'outro') then
        raise exception 'FORMA_PAGAMENTO_INVALIDA';
      end if;
      if v_pag_valor <= 0 then
        raise exception 'PAGAMENTOS_INVALIDOS';
      end if;
      v_pag_sum := v_pag_sum + v_pag_valor;
      if v_pag_valor > v_maior_valor then
        v_maior_valor := v_pag_valor;
        v_maior_forma := v_pag_forma;
      end if;
    end loop;

    if v_pag_sum <> v_pago_centavos then
      raise exception 'PAGAMENTOS_SOMA_INVALIDA';
    end if;

    v_forma_principal := case v_maior_forma
      when 'credito' then 'cartao_credito'
      when 'debito' then 'cartao_debito'
      else coalesce(v_maior_forma, p_forma_pagamento)
    end;
  end if;

  v_desconto_centavos := greatest(0, v_tabela_centavos - v_pago_centavos);
  v_motivo_limpo := nullif(trim(coalesce(p_motivo_ajuste, '')), '');
  v_obs_limpa := nullif(trim(coalesce(p_obs_comanda, '')), '');

  -- Regra bloqueante (UI + Banco): desconto ou comanda zerada exige motivo estruturado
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

  -- Cálculo exato HALF-UP da comissão
  if v_motivo_limpo = 'voucher_cortesia' then
    v_comissao_servico := 0;
    v_comissao_extras := 0;
  elsif v_motivo_limpo = 'vale_presente' then
    v_comissao_servico := public.calcular_percentual_half_up(v_ag.preco_servico_centavos, v_pct_servico);
    v_comissao_extras := v_extras_comissao;
  elsif v_pago_centavos = 0 then
    v_comissao_servico := 0;
    v_comissao_extras := 0;
  elsif v_motivo_limpo = 'visita_clube' and v_pago_centavos < v_tabela_centavos then
    -- #3: Na visita do Clube, o serviço é coberto pela assinatura (R$ 0,00).
    -- O valor pago quita PRIMEIRO os produtos/bebidas/extras pelo preço integral!
    v_pago_extras := least(v_pago_centavos, v_extras_valor);
    v_pago_serv := greatest(0, v_pago_centavos - v_pago_extras);
    v_comissao_servico := case
      when v_pago_serv > 0 then public.calcular_percentual_half_up(v_pago_serv, v_pct_servico)
      else 0
    end;

    if v_pago_extras >= v_extras_valor then
      v_comissao_extras := v_extras_comissao;
    else
      v_comissao_extras := 0;
      v_rem_pago_extras := v_pago_extras;
      v_rem_non_bebida := v_non_bebida_extras;
      for v_ex in
        select
          ex.id,
          ex.tipo_item,
          ex.valor_centavos,
          ex.preco_custo_centavos_snapshot,
          ex.quantidade,
          ex.comissao_centavos,
          ex.comissao_override,
          s.comissao_valor_fixo
        from public.agendamento_extras ex
        left join public.servicos s on s.id = ex.servico_id and s.barbearia_id = v_barbearia_id
        where ex.agendamento_id = v_ag.id
        order by ex.registrado_em asc
      loop
        if v_ex.comissao_override then
          v_comissao_extras := v_comissao_extras + v_ex.comissao_centavos;
        elsif v_ex.tipo_item = 'bebida' then
          v_comissao_extras := v_comissao_extras + 0;
        else
          if v_rem_non_bebida <= 0 then
            v_linha_pago := 0;
          else
            v_linha_pago := least(
              v_rem_pago_extras,
              floor((v_rem_pago_extras::numeric * v_ex.valor_centavos::numeric) / v_rem_non_bebida::numeric + 0.5)::int
            );
          end if;
          v_rem_pago_extras := greatest(0, v_rem_pago_extras - v_linha_pago);
          v_rem_non_bebida := greatest(0, v_rem_non_bebida - v_ex.valor_centavos);
          v_com_fixa_cent := case
            when v_ex.tipo_item = 'produto' and v_ex.comissao_valor_fixo is not null
              then greatest(0, round(v_ex.comissao_valor_fixo * 100)::int) * coalesce(v_ex.quantidade, 1)
            else null
          end;
          if v_com_fixa_cent is not null then
            if v_linha_pago >= v_ex.valor_centavos then
              v_linha_com := v_com_fixa_cent;
            else
              v_linha_com := floor((v_com_fixa_cent::numeric * v_linha_pago::numeric) / greatest(1, v_ex.valor_centavos)::numeric + 0.5)::int;
            end if;
          else
            v_linha_com := public.calcular_comissao_item_half_up(
              v_ex.tipo_item,
              v_linha_pago,
              v_ex.preco_custo_centavos_snapshot * coalesce(v_ex.quantidade, 1),
              v_pct_extra
            );
          end if;
          v_comissao_extras := v_comissao_extras + v_linha_com;
        end if;
      end loop;
    end if;
  elsif v_pago_centavos < v_tabela_centavos then
    -- Desconto geral proporcional sobre itens comissionáveis
    if v_non_bebida_extras <= 0 then
      if v_extras_valor <= 0 then
        v_pago_serv := v_pago_centavos;
      else
        v_pago_serv := floor((v_pago_centavos::numeric * v_ag.preco_servico_centavos::numeric) / greatest(1, v_tabela_centavos)::numeric + 0.5)::int;
      end if;
      v_comissao_servico := public.calcular_percentual_half_up(v_pago_serv, v_pct_servico);
      select coalesce(sum(case when comissao_override then comissao_centavos else 0 end), 0)::int
        into v_comissao_extras
      from public.agendamento_extras
      where agendamento_id = v_ag.id;
    else
      v_pago_serv := floor((v_pago_centavos::numeric * v_ag.preco_servico_centavos::numeric) / greatest(1, v_tabela_centavos)::numeric + 0.5)::int;
      v_pago_extras := greatest(0, v_pago_centavos - v_pago_serv);
      v_comissao_servico := public.calcular_percentual_half_up(v_pago_serv, v_pct_servico);

      v_comissao_extras := 0;
      v_rem_pago_extras := v_pago_extras;
      v_rem_non_bebida := v_non_bebida_extras;
      for v_ex in
        select
          ex.id,
          ex.tipo_item,
          ex.valor_centavos,
          ex.preco_custo_centavos_snapshot,
          ex.quantidade,
          ex.comissao_centavos,
          ex.comissao_override,
          s.comissao_valor_fixo
        from public.agendamento_extras ex
        left join public.servicos s on s.id = ex.servico_id and s.barbearia_id = v_barbearia_id
        where ex.agendamento_id = v_ag.id
        order by ex.registrado_em asc
      loop
        if v_ex.comissao_override and v_has_override_extras then
          v_comissao_extras := v_comissao_extras + v_ex.comissao_centavos;
        elsif v_ex.tipo_item = 'bebida' then
          v_comissao_extras := v_comissao_extras + 0;
        else
          if v_rem_non_bebida <= 0 then
            v_linha_pago := 0;
          else
            v_linha_pago := least(
              v_rem_pago_extras,
              floor((v_rem_pago_extras::numeric * v_ex.valor_centavos::numeric) / v_rem_non_bebida::numeric + 0.5)::int
            );
          end if;
          v_rem_pago_extras := greatest(0, v_rem_pago_extras - v_linha_pago);
          v_rem_non_bebida := greatest(0, v_rem_non_bebida - v_ex.valor_centavos);
          v_com_fixa_cent := case
            when v_ex.tipo_item = 'produto' and v_ex.comissao_valor_fixo is not null
              then greatest(0, round(v_ex.comissao_valor_fixo * 100)::int) * coalesce(v_ex.quantidade, 1)
            else null
          end;
          if v_com_fixa_cent is not null then
            if v_linha_pago >= v_ex.valor_centavos then
              v_linha_com := v_com_fixa_cent;
            else
              v_linha_com := floor((v_com_fixa_cent::numeric * v_linha_pago::numeric) / greatest(1, v_ex.valor_centavos)::numeric + 0.5)::int;
            end if;
          else
            v_linha_com := public.calcular_comissao_item_half_up(
              v_ex.tipo_item,
              v_linha_pago,
              v_ex.preco_custo_centavos_snapshot * coalesce(v_ex.quantidade, 1),
              v_pct_extra
            );
          end if;
          v_comissao_extras := v_comissao_extras + v_linha_com;
        end if;
      end loop;
    end if;
  else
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

  delete from public.pagamentos_comanda
  where comanda_id = v_ag.id;

  if v_pago_centavos > 0 then
    if p_pagamentos is not null then
      for v_pag_item in select * from jsonb_array_elements(p_pagamentos)
      loop
        insert into public.pagamentos_comanda (barbearia_id, comanda_id, forma, valor)
        values (
          v_barbearia_id,
          v_ag.id,
          v_pag_item->>'forma',
          round(((v_pag_item->>'valor_centavos')::int) / 100.0, 2)
        );
      end loop;
    else
      insert into public.pagamentos_comanda (barbearia_id, comanda_id, forma, valor)
      values (
        v_barbearia_id,
        v_ag.id,
        case v_forma_principal
          when 'cartao_credito' then 'credito'
          when 'cartao_debito' then 'debito'
          else v_forma_principal
        end,
        round(v_pago_centavos / 100.0, 2)
      );
    end if;
  end if;

  update public.agendamentos
  set status = 'concluido',
      forma_pagamento = v_forma_principal,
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
      gorjeta = round(v_gorjeta_cent / 100.0, 2),
      gorjeta_forma = case when v_gorjeta_cent > 0 then coalesce(v_gorjeta_forma_limpa, case v_forma_principal when 'cartao_credito' then 'credito' when 'cartao_debito' then 'debito' when 'vale_presente' then 'outro' else v_forma_principal end) else null end,
      comissao_calculada = round(v_comissao_total / 100.0, 2),
      motivo_ajuste = v_motivo_limpo,
      obs_comanda = coalesce(v_obs_limpa, obs_comanda),
      fechado_em = now(),
      concluido_em = now(),
      concluido_por_perfil_id = auth.uid()
  where id = v_ag.id;

  select coalesce(estoque_ativo, false)
    into v_estoque_ativo
  from public.configuracoes_barbearia
  where barbearia_id = v_barbearia_id;

  if v_estoque_ativo then
    for v_ex in
      select ex.servico_id, sum(coalesce(ex.quantidade, 1))::int as total_qtd
      from public.agendamento_extras ex
      join public.servicos s on s.id = ex.servico_id and s.barbearia_id = v_barbearia_id
      where ex.agendamento_id = v_ag.id
        and ex.servico_id is not null
        and s.controlar_estoque = true
      group by ex.servico_id
      order by ex.servico_id asc
    loop
      select estoque_atual into v_est_antes
      from public.servicos
      where id = v_ex.servico_id
        and barbearia_id = v_barbearia_id
      for update;

      v_est_depois := v_est_antes - v_ex.total_qtd;

      update public.servicos
      set estoque_atual = v_est_depois
      where id = v_ex.servico_id
        and barbearia_id = v_barbearia_id;

      insert into public.movimentacoes_estoque (
        barbearia_id, item_id, comanda_id, tipo, quantidade,
        estoque_antes, estoque_depois, observacao, usuario_id
      ) values (
        v_barbearia_id, v_ex.servico_id, v_ag.id, 'venda', -v_ex.total_qtd,
        v_est_antes, v_est_depois,
        'Baixa automática no fechamento da comanda',
        auth.uid()
      );
    end loop;
  end if;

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
      'forma_pagamento', v_forma_principal,
      'pagamentos', p_pagamentos,
      'gorjeta_centavos', v_gorjeta_cent,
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
    'gorjeta_centavos', v_gorjeta_cent,
    'comissao_total_centavos', v_comissao_total
  );
end;
$$;

revoke execute on function public.concluir_agendamento_v2(uuid, text, text, integer, text, text, jsonb, integer, text) from anon, public;
grant execute on function public.concluir_agendamento_v2(uuid, text, text, integer, text, text, jsonb, integer, text) to authenticated, service_role;
