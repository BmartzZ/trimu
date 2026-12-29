-- Trimu — Migration 0017 (Onda 2 / Prompt 6):
--   - B3 + 5.2: Separa Serviço, Produto e Bebida, adiciona preco_custo, comissão por item HALF-UP e override auditado
--   - B12 + 5.5: Controle de estoque (estoque_atual, estoque_minimo, controlar_estoque, movimentacoes_estoque)
--   - B13: Pagamento dividido (pagamentos_comanda até 2 formas), gorjeta separada e fechamento de caixa diário (fechamentos_caixa)
-- Execute no SQL Editor do Supabase (após 0016_prompt5_seguranca_taxas.sql).

-- ============================================================
-- 1) servicos: tipo 'servico' | 'produto' | 'bebida', custo e estoque
-- ============================================================
alter table public.servicos
  add column if not exists preco_custo numeric(10,2) not null default 0 check (preco_custo >= 0),
  add column if not exists estoque_atual integer not null default 0,
  add column if not exists estoque_minimo integer not null default 0 check (estoque_minimo >= 0),
  add column if not exists controlar_estoque boolean not null default false;

-- Remove CHECKs antigos de tipo e duração com segurança
alter table public.servicos drop constraint if exists chk_servicos_duracao;
alter table public.servicos drop constraint if exists servicos_tipo_check;

do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.servicos'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%extra_produto%'
  loop
    execute format('alter table public.servicos drop constraint %I', r.conname);
  end loop;
end $$;

-- Migração segura dos extras existentes para 'produto' (dono pode reclassificar bebidas em 1 clique)
update public.servicos
set tipo = 'produto'
where tipo = 'extra_produto';

alter table public.servicos
  add constraint servicos_tipo_check
    check (tipo in ('servico', 'produto', 'bebida'));

alter table public.servicos
  add constraint chk_servicos_duracao check (
    (tipo = 'servico' and duracao_min between 5 and 480)
    or (tipo in ('produto', 'bebida') and duracao_min between 0 and 480)
  );

create index if not exists idx_servicos_barbearia_estoque
  on public.servicos (barbearia_id, tipo, controlar_estoque, ativo);

-- ============================================================
-- 2) agendamento_extras: snapshot de tipo, quantidade, custo e override manual
-- ============================================================
alter table public.agendamento_extras
  add column if not exists tipo_item text not null default 'produto'
    check (tipo_item in ('servico', 'produto', 'bebida')),
  add column if not exists quantidade integer not null default 1
    check (quantidade >= 1),
  add column if not exists preco_unitario_centavos integer,
  add column if not exists preco_custo_centavos_snapshot integer not null default 0
    check (preco_custo_centavos_snapshot >= 0),
  add column if not exists comissao_calculada_centavos integer,
  add column if not exists comissao_override boolean not null default false,
  add column if not exists comissao_override_motivo text;

update public.agendamento_extras
set preco_unitario_centavos = valor_centavos
where preco_unitario_centavos is null;

update public.agendamento_extras
set comissao_calculada_centavos = comissao_centavos
where comissao_calculada_centavos is null;

-- ============================================================
-- 3) agendamentos: gorjeta_forma e suporte a 'vale_presente' em forma_pagamento
-- ============================================================
alter table public.agendamentos
  add column if not exists gorjeta_forma text
    check (gorjeta_forma is null or gorjeta_forma in ('pix', 'credito', 'debito', 'dinheiro', 'outro'));

alter table public.agendamentos drop constraint if exists agendamentos_forma_pagamento_check;
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.agendamentos'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%forma_pagamento%'
  loop
    execute format('alter table public.agendamentos drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.agendamentos
  add constraint agendamentos_forma_pagamento_check check (
    forma_pagamento is null
    or forma_pagamento in ('pix', 'cartao_credito', 'cartao_debito', 'dinheiro', 'vale_presente', 'outro')
  );

-- ============================================================
-- 4) movimentacoes_estoque (B12 + 5.5)
-- ============================================================
create table if not exists public.movimentacoes_estoque (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete restrict,
  item_id uuid not null,
  comanda_id uuid,
  tipo text not null check (
    tipo in ('entrada', 'venda', 'estorno', 'ajuste_contagem', 'reserva', 'liberacao_reserva')
  ),
  quantidade integer not null check (quantidade <> 0),
  estoque_antes integer not null,
  estoque_depois integer not null,
  observacao text,
  usuario_id uuid references public.perfis(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (item_id, barbearia_id) references public.servicos(id, barbearia_id) on delete restrict,
  foreign key (comanda_id, barbearia_id) references public.agendamentos(id, barbearia_id) on delete restrict,
  constraint chk_mov_estoque_delta check (estoque_antes + quantidade = estoque_depois)
);

create index if not exists idx_mov_estoque_barbearia_item
  on public.movimentacoes_estoque (barbearia_id, item_id, created_at desc);

create index if not exists idx_mov_estoque_comanda
  on public.movimentacoes_estoque (comanda_id, item_id)
  where comanda_id is not null;

alter table public.movimentacoes_estoque enable row level security;

revoke all on table public.movimentacoes_estoque from anon, public;
grant select, insert on table public.movimentacoes_estoque to authenticated;
grant all privileges on table public.movimentacoes_estoque to service_role;

drop policy if exists mov_estoque_select_dono on public.movimentacoes_estoque;
create policy mov_estoque_select_dono
  on public.movimentacoes_estoque for select
  using (
    barbearia_id = public.meu_barbearia_id()
    and public.meu_papel() = 'dono'
  );

drop policy if exists mov_estoque_insert_dono on public.movimentacoes_estoque;
create policy mov_estoque_insert_dono
  on public.movimentacoes_estoque for insert
  with check (
    barbearia_id = public.meu_barbearia_id()
    and public.meu_papel() = 'dono'
  );

-- ============================================================
-- 5) pagamentos_comanda (B13: até 2 formas por comanda)
-- ============================================================
create table if not exists public.pagamentos_comanda (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete restrict,
  comanda_id uuid not null,
  forma text not null check (
    forma in ('pix', 'credito', 'debito', 'dinheiro', 'vale_presente', 'outro')
  ),
  valor numeric(10,2) not null check (valor > 0),
  created_at timestamptz not null default now(),
  foreign key (comanda_id, barbearia_id) references public.agendamentos(id, barbearia_id) on delete cascade
);

create index if not exists idx_pagamentos_comanda_comanda
  on public.pagamentos_comanda (comanda_id);

create index if not exists idx_pagamentos_comanda_barbearia
  on public.pagamentos_comanda (barbearia_id, created_at desc);

create or replace function public.enforce_pagamentos_comanda_max_2()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  select count(*)::int into v_count
  from public.pagamentos_comanda
  where comanda_id = new.comanda_id
    and id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);

  if v_count >= 2 then
    raise exception 'MAXIMO_2_FORMAS_PAGAMENTO';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_pagamentos_comanda_max_2 on public.pagamentos_comanda;
create trigger trg_pagamentos_comanda_max_2
  before insert or update on public.pagamentos_comanda
  for each row execute function public.enforce_pagamentos_comanda_max_2();

alter table public.pagamentos_comanda enable row level security;

revoke all on table public.pagamentos_comanda from anon, public;
grant select on table public.pagamentos_comanda to authenticated;
grant all privileges on table public.pagamentos_comanda to service_role;

drop policy if exists pagamentos_comanda_select on public.pagamentos_comanda;
create policy pagamentos_comanda_select
  on public.pagamentos_comanda for select
  using (
    barbearia_id = public.meu_barbearia_id()
    and (
      public.meu_papel() = 'dono'
      or exists (
        select 1
        from public.agendamentos a
        where a.id = pagamentos_comanda.comanda_id
          and a.barbearia_id = public.meu_barbearia_id()
          and a.barbeiro_id = public.meu_barbeiro_id()
      )
    )
  );

-- Backfill seguro dos pagamentos históricos concluídos (> R$ 0,00)
insert into public.pagamentos_comanda (barbearia_id, comanda_id, forma, valor, created_at)
select
  a.barbearia_id,
  a.id,
  case a.forma_pagamento
    when 'cartao_credito' then 'credito'
    when 'cartao_debito' then 'debito'
    when 'pix' then 'pix'
    when 'dinheiro' then 'dinheiro'
    when 'vale_presente' then 'vale_presente'
    else 'outro'
  end,
  round(a.valor_total_centavos / 100.0, 2),
  coalesce(a.concluido_em, a.created_at)
from public.agendamentos a
where a.status = 'concluido'
  and a.valor_total_centavos > 0
  and not exists (
    select 1
    from public.pagamentos_comanda pc
    where pc.comanda_id = a.id
  );

-- ============================================================
-- 6) fechamentos_caixa (B13: conferência diária esperado vs. conferido)
-- ============================================================
create table if not exists public.fechamentos_caixa (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete restrict,
  data date not null,
  valores_esperados jsonb not null default '{}'::jsonb,
  valores_conferidos jsonb not null default '{}'::jsonb,
  diferenca_total numeric(10,2) not null default 0,
  observacoes text,
  conferido_por_perfil_id uuid references public.perfis(id) on delete set null,
  conferido_em timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (barbearia_id, data)
);

drop trigger if exists trg_fechamentos_caixa_updated_at on public.fechamentos_caixa;
create trigger trg_fechamentos_caixa_updated_at
  before update on public.fechamentos_caixa
  for each row execute function public.set_updated_at();

alter table public.fechamentos_caixa enable row level security;

revoke all on table public.fechamentos_caixa from anon, public;
grant select, insert, update, delete on table public.fechamentos_caixa to authenticated;
grant all privileges on table public.fechamentos_caixa to service_role;

drop policy if exists fechamentos_caixa_dono_all on public.fechamentos_caixa;
create policy fechamentos_caixa_dono_all
  on public.fechamentos_caixa for all
  using (
    barbearia_id = public.meu_barbearia_id()
    and public.meu_papel() = 'dono'
  )
  with check (
    barbearia_id = public.meu_barbearia_id()
    and public.meu_papel() = 'dono'
  );

-- ============================================================
-- 7) Helper HALF-UP de comissão por item (B3 + 5.2)
-- ============================================================
create or replace function public.calcular_comissao_item_half_up(
  p_tipo_item text,
  p_preco_venda_total_centavos integer,
  p_preco_custo_total_centavos integer,
  p_pct numeric
)
returns integer
language sql
immutable
as $$
  select case
    when p_tipo_item = 'bebida' then 0
    when p_tipo_item = 'produto' then
      public.calcular_percentual_half_up(
        greatest(0, coalesce(p_preco_venda_total_centavos, 0) - greatest(0, coalesce(p_preco_custo_total_centavos, 0))),
        p_pct
      )
    else
      public.calcular_percentual_half_up(
        greatest(0, coalesce(p_preco_venda_total_centavos, 0)),
        p_pct
      )
  end;
$$;

-- ============================================================
-- 8) Helper: recalcular_totais_agendamento (respeita override, desconto, gorjeta separada)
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
  v_pc_count integer;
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

      -- Mantém pagamentos_comanda alinhado quando houver exatamente 1 forma e sem desconto
      select count(*)::int into v_pc_count
      from public.pagamentos_comanda
      where comanda_id = p_agendamento_id;

      if v_pc_count = 1 and v_tabela_centavos > 0 then
        update public.pagamentos_comanda
        set valor = round(v_tabela_centavos / 100.0, 2)
        where comanda_id = p_agendamento_id;
      elsif v_pc_count = 0 and v_tabela_centavos > 0 then
        insert into public.pagamentos_comanda (barbearia_id, comanda_id, forma, valor)
        values (
          v_ag.barbearia_id,
          v_ag.id,
          case v_ag.forma_pagamento
            when 'cartao_credito' then 'credito'
            when 'cartao_debito' then 'debito'
            when 'pix' then 'pix'
            when 'dinheiro' then 'dinheiro'
            when 'vale_presente' then 'vale_presente'
            else 'outro'
          end,
          round(v_tabela_centavos / 100.0, 2)
        );
      end if;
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
-- 9) RPC adicionar_extra_agendamento (tipo produto/bebida, custo, qtd e baixa se já concluído)
-- ============================================================
drop function if exists public.adicionar_extra_agendamento(uuid, uuid, text, integer);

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
  v_valor integer;
  v_tipo_item text := 'produto';
  v_pct numeric(5,2);
  v_comissao integer;
  v_extra_id uuid;
  v_estoque_ativo boolean := false;
  v_est_antes integer;
  v_est_depois integer;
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

  if v_papel <> 'dono' and public.semana_travada_para_barbeiro(v_barbearia_id, v_ag.barbeiro_id, v_ag.inicio) then
    raise exception 'SEMANA_FECHADA';
  end if;

  if v_ag.status not in ('agendado', 'concluido') then
    raise exception 'STATUS_INVALIDO';
  end if;

  if p_servico_id is not null then
    select id, nome, preco_centavos, preco_custo, tipo, controlar_estoque, estoque_atual
      into v_srv
    from public.servicos
    where id = p_servico_id
      and barbearia_id = v_barbearia_id
      and ativo = true
    for update;

    if not found then
      raise exception 'EXTRA_NAO_ENCONTRADO';
    end if;

    v_descricao := v_srv.nome;
    v_preco_unit := v_srv.preco_centavos;
    v_custo_unit := greatest(0, round(coalesce(v_srv.preco_custo, 0) * 100)::int);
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

  v_comissao := public.calcular_comissao_item_half_up(
    v_tipo_item,
    v_valor,
    v_custo_unit * v_qtd,
    v_pct
  );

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

  -- Se a comanda já está concluída e o estoque estiver ativo, baixa imediatamente
  if v_ag.status = 'concluido' and p_servico_id is not null and v_srv.controlar_estoque then
    select coalesce(estoque_ativo, false)
      into v_estoque_ativo
    from public.configuracoes_barbearia
    where barbearia_id = v_barbearia_id;

    if v_estoque_ativo then
      v_est_antes := v_srv.estoque_atual;
      v_est_depois := v_est_antes - v_qtd;

      update public.servicos
      set estoque_atual = v_est_depois
      where id = v_srv.id
        and barbearia_id = v_barbearia_id;

      insert into public.movimentacoes_estoque (
        barbearia_id, item_id, comanda_id, tipo, quantidade,
        estoque_antes, estoque_depois, observacao, usuario_id
      ) values (
        v_barbearia_id, v_srv.id, v_ag.id, 'venda', -v_qtd,
        v_est_antes, v_est_depois,
        'Baixa em item adicionado após fechamento',
        auth.uid()
      );
    end if;
  end if;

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
      'preco_unitario_centavos', v_preco_unit,
      'preco_custo_centavos', v_custo_unit,
      'valor_centavos', v_valor,
      'comissao_pct', case when v_tipo_item = 'bebida' then 0 else v_pct end,
      'comissao_centavos', v_comissao
    )
  );

  return jsonb_build_object('ok', true, 'id', v_extra_id);
end;
$$;

-- ============================================================
-- 10) RPC remover_extra_agendamento (com estorno de estoque se concluído)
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
  v_net_sold integer;
  v_devolver integer;
  v_est_antes integer;
  v_est_depois integer;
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

  -- Estorna estoque se houve baixa registrada para esta comanda/item
  if v_ag.status = 'concluido' and v_extra.servico_id is not null then
    select coalesce(sum(quantidade), 0)::int
      into v_net_sold
    from public.movimentacoes_estoque
    where barbearia_id = v_barbearia_id
      and comanda_id = v_ag.id
      and item_id = v_extra.servico_id
      and tipo in ('venda', 'estorno');

    if v_net_sold < 0 then
      v_devolver := least(coalesce(v_extra.quantidade, 1), abs(v_net_sold));
      if v_devolver > 0 then
        select estoque_atual into v_est_antes
        from public.servicos
        where id = v_extra.servico_id
          and barbearia_id = v_barbearia_id
        for update;

        v_est_depois := v_est_antes + v_devolver;

        update public.servicos
        set estoque_atual = v_est_depois
        where id = v_extra.servico_id
          and barbearia_id = v_barbearia_id;

        insert into public.movimentacoes_estoque (
          barbearia_id, item_id, comanda_id, tipo, quantidade,
          estoque_antes, estoque_depois, observacao, usuario_id
        ) values (
          v_barbearia_id, v_extra.servico_id, v_ag.id, 'estorno', v_devolver,
          v_est_antes, v_est_depois,
          'Estorno por remoção do item da comanda',
          auth.uid()
        );
      end if;
    end if;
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

  return jsonb_build_object('ok', true);
end;
$$;

-- ============================================================
-- 11) RPC ajustar_comissao_extra (override manual item a item, somente DONO, audit_logs)
-- ============================================================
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

-- ============================================================
-- 12) RPC concluir_agendamento_v2 (pagamento dividido até 2 formas, gorjeta separada, baixa de estoque)
-- ============================================================
drop function if exists public.concluir_agendamento_v2(uuid, text, text, integer, text, text);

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

  -- Validação de pagamentos divididos (B13: até 2 formas; soma == valor_pago)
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

  -- Cálculo exato HALF-UP da comissão (serviço + produtos (venda-custo)*% + bebidas 0% + overrides)
  if v_motivo_limpo = 'voucher_cortesia' then
    v_comissao_servico := 0;
    v_comissao_extras := 0;
  elsif v_motivo_limpo = 'vale_presente' then
    v_comissao_servico := public.calcular_percentual_half_up(v_ag.preco_servico_centavos, v_pct_servico);
    v_comissao_extras := v_extras_comissao;
  elsif v_pago_centavos = 0 then
    v_comissao_servico := 0;
    v_comissao_extras := 0;
  elsif v_pago_centavos < v_tabela_centavos then
    -- Desconto proporcional apenas sobre itens comissionáveis (serviço + não-bebidas)
    if v_non_bebida_extras <= 0 then
      v_pago_serv := least(v_pago_centavos, v_ag.preco_servico_centavos);
      if v_extras_valor <= 0 then
        v_pago_serv := v_pago_centavos;
      else
        v_pago_serv := floor((v_pago_centavos::numeric * v_ag.preco_servico_centavos::numeric) / greatest(1, v_tabela_centavos)::numeric + 0.5)::int;
      end if;
      v_comissao_servico := public.calcular_percentual_half_up(v_pago_serv, v_pct_servico);
      -- Mantém eventuais overrides manuais; bebidas seguem 0
      select coalesce(sum(case when comissao_override then comissao_centavos else 0 end), 0)::int
        into v_comissao_extras
      from public.agendamento_extras
      where agendamento_id = v_ag.id;
    else
      v_pago_serv := floor((v_pago_centavos::numeric * v_ag.preco_servico_centavos::numeric) / greatest(1, v_tabela_centavos)::numeric + 0.5)::int;
      v_pago_extras := greatest(0, v_pago_centavos - v_pago_serv);
      v_comissao_servico := public.calcular_percentual_half_up(v_pago_serv, v_pct_servico);

      if v_has_override_extras then
        -- Recalcula apenas linhas sem override; preserva linhas com override
        v_comissao_extras := 0;
        v_rem_pago_extras := v_pago_extras;
        v_rem_non_bebida := v_non_bebida_extras;
        for v_ex in
          select id, tipo_item, valor_centavos, preco_custo_centavos_snapshot, quantidade, comissao_centavos, comissao_override
          from public.agendamento_extras
          where agendamento_id = v_ag.id
          order by registrado_em asc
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
            v_linha_com := public.calcular_comissao_item_half_up(
              v_ex.tipo_item,
              v_linha_pago,
              v_ex.preco_custo_centavos_snapshot * coalesce(v_ex.quantidade, 1),
              v_pct_extra
            );
            v_comissao_extras := v_comissao_extras + v_linha_com;
          end if;
        end loop;
      else
        v_comissao_extras := 0;
        v_rem_pago_extras := v_pago_extras;
        v_rem_non_bebida := v_non_bebida_extras;
        for v_ex in
          select id, tipo_item, valor_centavos, preco_custo_centavos_snapshot, quantidade
          from public.agendamento_extras
          where agendamento_id = v_ag.id
          order by registrado_em asc
        loop
          if v_ex.tipo_item = 'bebida' then
            v_comissao_extras := v_comissao_extras + 0;
          else
            v_linha_pago := least(
              v_rem_pago_extras,
              floor((v_rem_pago_extras::numeric * v_ex.valor_centavos::numeric) / greatest(1, v_rem_non_bebida)::numeric + 0.5)::int
            );
            v_rem_pago_extras := greatest(0, v_rem_pago_extras - v_linha_pago);
            v_rem_non_bebida := greatest(0, v_rem_non_bebida - v_ex.valor_centavos);
            v_linha_com := public.calcular_comissao_item_half_up(
              v_ex.tipo_item,
              v_linha_pago,
              v_ex.preco_custo_centavos_snapshot * coalesce(v_ex.quantidade, 1),
              v_pct_extra
            );
            v_comissao_extras := v_comissao_extras + v_linha_com;
          end if;
        end loop;
      end if;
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

  -- Grava pagamentos_comanda (limpa anteriores caso haja re-fechamento)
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

  -- Baixa automática de estoque (B12 + 5.5) quando estoque_ativo = true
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

-- ============================================================
-- 13) RPC reabrir_agendamento (mantém trava Dono + estorno automático de estoque + limpa pagamentos)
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
  v_mov record;
  v_est_antes integer;
  v_est_depois integer;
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

  -- Estorna estoque de forma idempotente se houve vendas líquidas nesta comanda
  if v_status_anterior = 'concluido' then
    for v_mov in
      select item_id, sum(quantidade)::int as saldo_mov
      from public.movimentacoes_estoque
      where barbearia_id = v_barbearia_id
        and comanda_id = v_ag.id
        and tipo in ('venda', 'estorno')
      group by item_id
      having sum(quantidade) < 0
      order by item_id asc
    loop
      select estoque_atual into v_est_antes
      from public.servicos
      where id = v_mov.item_id
        and barbearia_id = v_barbearia_id
      for update;

      v_est_depois := v_est_antes + abs(v_mov.saldo_mov);

      update public.servicos
      set estoque_atual = v_est_depois
      where id = v_mov.item_id
        and barbearia_id = v_barbearia_id;

      insert into public.movimentacoes_estoque (
        barbearia_id, item_id, comanda_id, tipo, quantidade,
        estoque_antes, estoque_depois, observacao, usuario_id
      ) values (
        v_barbearia_id, v_mov.item_id, v_ag.id, 'estorno', abs(v_mov.saldo_mov),
        v_est_antes, v_est_depois,
        'Estorno automático ao reabrir comanda',
        auth.uid()
      );
    end loop;

    delete from public.pagamentos_comanda
    where comanda_id = v_ag.id;
  end if;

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
        gorjeta = 0,
        gorjeta_forma = null,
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
-- 14) RPC movimentar_estoque (entrada e ajuste/contagem pelo Dono)
-- ============================================================
create or replace function public.movimentar_estoque(
  p_item_id uuid,
  p_tipo text,
  p_quantidade integer,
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
  v_srv record;
  v_est_antes integer;
  v_est_depois integer;
  v_delta integer;
  v_obs text;
begin
  v_barbearia_id := public.meu_barbearia_id();
  v_papel := public.meu_papel();

  if v_barbearia_id is null or v_papel is null then
    raise exception 'NAO_AUTENTICADO';
  end if;

  if v_papel <> 'dono' then
    raise exception 'SOMENTE_DONO';
  end if;

  if p_tipo not in ('entrada', 'ajuste_contagem') then
    raise exception 'TIPO_MOVIMENTACAO_INVALIDO';
  end if;

  select id, nome, tipo, estoque_atual, controlar_estoque
    into v_srv
  from public.servicos
  where id = p_item_id
    and barbearia_id = v_barbearia_id
  for update;

  if not found then
    raise exception 'ITEM_NAO_ENCONTRADO';
  end if;

  v_est_antes := v_srv.estoque_atual;
  if p_tipo = 'entrada' then
    if coalesce(p_quantidade, 0) <= 0 then
      raise exception 'QUANTIDADE_INVALIDA';
    end if;
    v_delta := p_quantidade;
    v_est_depois := v_est_antes + v_delta;
  else
    -- ajuste_contagem: p_quantidade é o novo saldo contado (>= 0)
    if coalesce(p_quantidade, -1) < 0 then
      raise exception 'QUANTIDADE_INVALIDA';
    end if;
    v_est_depois := p_quantidade;
    v_delta := v_est_depois - v_est_antes;
  end if;

  v_obs := nullif(trim(coalesce(p_observacao, '')), '');

  if v_delta <> 0 then
    update public.servicos
    set estoque_atual = v_est_depois,
        controlar_estoque = true
    where id = v_srv.id
      and barbearia_id = v_barbearia_id;

    insert into public.movimentacoes_estoque (
      barbearia_id, item_id, comanda_id, tipo, quantidade,
      estoque_antes, estoque_depois, observacao, usuario_id
    ) values (
      v_barbearia_id, v_srv.id, null, p_tipo, v_delta,
      v_est_antes, v_est_depois,
      coalesce(v_obs, case when p_tipo = 'entrada' then 'Entrada de mercadoria' else 'Ajuste / contagem' end),
      auth.uid()
    );

    insert into public.audit_logs (
      barbearia_id, usuario_id, entidade, entidade_id, acao, antes, depois, motivo
    ) values (
      v_barbearia_id,
      auth.uid(),
      'servicos_estoque',
      v_srv.id,
      p_tipo,
      jsonb_build_object('nome', v_srv.nome, 'estoque_atual', v_est_antes),
      jsonb_build_object('nome', v_srv.nome, 'estoque_atual', v_est_depois, 'delta', v_delta),
      coalesce(v_obs, p_tipo)
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'item_id', v_srv.id,
    'estoque_antes', v_est_antes,
    'estoque_depois', v_est_depois,
    'delta', v_delta
  );
end;
$$;

-- Permissões explícitas
revoke execute on function public.calcular_comissao_item_half_up(text, integer, integer, numeric) from anon, public;
grant execute on function public.calcular_comissao_item_half_up(text, integer, integer, numeric) to authenticated, service_role;

revoke execute on function public.adicionar_extra_agendamento(uuid, uuid, text, integer, integer, text) from anon, public;
grant execute on function public.adicionar_extra_agendamento(uuid, uuid, text, integer, integer, text) to authenticated, service_role;

revoke execute on function public.remover_extra_agendamento(uuid) from anon, public;
grant execute on function public.remover_extra_agendamento(uuid) to authenticated, service_role;

revoke execute on function public.ajustar_comissao_extra(uuid, integer, text) from anon, public;
grant execute on function public.ajustar_comissao_extra(uuid, integer, text) to authenticated, service_role;

revoke execute on function public.concluir_agendamento_v2(uuid, text, text, integer, text, text, jsonb, integer, text) from anon, public;
grant execute on function public.concluir_agendamento_v2(uuid, text, text, integer, text, text, jsonb, integer, text) to authenticated, service_role;

revoke execute on function public.reabrir_agendamento(uuid) from anon, public;
grant execute on function public.reabrir_agendamento(uuid) to authenticated, service_role;

revoke execute on function public.movimentar_estoque(uuid, text, integer, text) from anon, public;
grant execute on function public.movimentar_estoque(uuid, text, integer, text) to authenticated, service_role;
