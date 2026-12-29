-- Trimu — Migration 0018 (Onda 2 / Prompt 7):
--   - B4 + 5.3: Mínimo garantido mensal por barbearia (padrão servicos_produtos_clube) e por barbeiro
--   - 5.4 + 5.6: Clube de assinatura (planos_clube, assinaturas_clube, visitas_clube)
--   - Ajuste em concluir_agendamento_v2 (aloca extras sem distorção em Visita do Clube + grava visitas_clube)
--   - Ajuste em reabrir_agendamento (remove visitas_clube vinculada)
-- Execute no SQL Editor do Supabase (após 0017_prompt6_produtos_estoque_caixa.sql).

-- ============================================================
-- 1) configuracoes_barbearia: base do mínimo garantido e regras do Clube
-- ============================================================
alter table public.configuracoes_barbearia
  add column if not exists minimo_garantido_base text not null default 'servicos_produtos_clube'
    check (minimo_garantido_base in ('so_servicos', 'servicos_produtos_clube')),
  add column if not exists clube_divisao_por_visitas boolean not null default false,
  add column if not exists clube_dias_alerta_vencimento integer not null default 5
    check (clube_dias_alerta_vencimento between 1 and 30),
  add column if not exists clube_comissao_pct_padrao numeric(5,2)
    check (clube_comissao_pct_padrao is null or clube_comissao_pct_padrao between 0 and 100);

-- ============================================================
-- 2) barbeiros: campos individuais de mínimo garantido (B4 + 5.3)
-- ============================================================
alter table public.barbeiros
  add column if not exists minimo_garantido_ativo boolean not null default false,
  add column if not exists minimo_garantido_valor numeric(10,2) not null default 0
    check (minimo_garantido_valor >= 0),
  add column if not exists minimo_garantido_percentual numeric(5,2)
    check (minimo_garantido_percentual is null or minimo_garantido_percentual between 0 and 100);

-- ============================================================
-- 3) fechamentos_comissao: colunas aditivas p/ Clube e complemento do mínimo
-- ============================================================
alter table public.fechamentos_comissao
  add column if not exists clube_comissao_centavos integer not null default 0
    check (clube_comissao_centavos >= 0),
  add column if not exists minimo_complemento_centavos integer not null default 0
    check (minimo_complemento_centavos >= 0);

-- ============================================================
-- 4) planos_clube (5.4)
-- ============================================================
create table if not exists public.planos_clube (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  nome text not null check (char_length(trim(nome)) >= 2),
  descricao text,
  valor_mensal numeric(10,2) not null check (valor_mensal > 0),
  validade_dias integer not null default 30 check (validade_dias between 1 and 365),
  servicos_incluidos jsonb not null default '[]'::jsonb,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, barbearia_id)
);

create index if not exists idx_planos_clube_barbearia
  on public.planos_clube (barbearia_id, ativo, nome);

drop trigger if exists trg_planos_clube_updated_at on public.planos_clube;
create trigger trg_planos_clube_updated_at
  before update on public.planos_clube
  for each row execute function public.set_updated_at();

alter table public.planos_clube enable row level security;

revoke all on table public.planos_clube from anon, public;
grant select, insert, update, delete on table public.planos_clube to authenticated;
grant all privileges on table public.planos_clube to service_role;

drop policy if exists planos_clube_select on public.planos_clube;
create policy planos_clube_select on public.planos_clube
  for select to authenticated
  using (barbearia_id = public.meu_barbearia_id());

drop policy if exists planos_clube_write_dono on public.planos_clube;
create policy planos_clube_write_dono on public.planos_clube
  for all to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.meu_papel() = 'dono')
  with check (barbearia_id = public.meu_barbearia_id() and public.meu_papel() = 'dono');

-- ============================================================
-- 5) assinaturas_clube (5.4 + 5.6)
-- ============================================================
create table if not exists public.assinaturas_clube (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete restrict,
  cliente_id uuid not null,
  plano_id uuid not null,
  data_pagamento date not null,
  data_vencimento date not null,
  barbeiro_vendedor_id uuid,
  status text not null default 'ativa'
    check (status in ('ativa', 'vencida', 'renovada', 'cancelada')),
  valor_pago numeric(10,2) not null check (valor_pago >= 0),
  forma_pagamento text not null default 'pix'
    check (forma_pagamento in ('pix', 'credito', 'debito', 'dinheiro', 'outro')),
  comissao_total_centavos integer not null default 0 check (comissao_total_centavos >= 0),
  comissao_pct_snapshot numeric(5,2) not null default 0 check (comissao_pct_snapshot between 0 and 100),
  divisao_por_visitas_snapshot boolean not null default false,
  renovada_de_id uuid references public.assinaturas_clube(id) on delete set null,
  observacoes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, barbearia_id),
  foreign key (cliente_id, barbearia_id) references public.clientes(id, barbearia_id) on delete restrict,
  foreign key (plano_id, barbearia_id) references public.planos_clube(id, barbearia_id) on delete restrict,
  foreign key (barbeiro_vendedor_id, barbearia_id) references public.barbeiros(id, barbearia_id) on delete restrict,
  constraint chk_assinatura_clube_datas check (data_vencimento >= data_pagamento)
);

create index if not exists idx_assinaturas_clube_barbearia_status
  on public.assinaturas_clube (barbearia_id, status, data_vencimento);

create index if not exists idx_assinaturas_clube_cliente
  on public.assinaturas_clube (barbearia_id, cliente_id, data_vencimento desc);

create index if not exists idx_assinaturas_clube_pagamento
  on public.assinaturas_clube (barbearia_id, data_pagamento);

drop trigger if exists trg_assinaturas_clube_updated_at on public.assinaturas_clube;
create trigger trg_assinaturas_clube_updated_at
  before update on public.assinaturas_clube
  for each row execute function public.set_updated_at();

alter table public.assinaturas_clube enable row level security;

revoke all on table public.assinaturas_clube from anon, public;
grant select, insert, update, delete on table public.assinaturas_clube to authenticated;
grant all privileges on table public.assinaturas_clube to service_role;

drop policy if exists assinaturas_clube_write_dono on public.assinaturas_clube;
create policy assinaturas_clube_write_dono on public.assinaturas_clube
  for all to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.meu_papel() = 'dono')
  with check (barbearia_id = public.meu_barbearia_id() and public.meu_papel() = 'dono');

-- ============================================================
-- 6) visitas_clube (5.4 + 5.6: 1 visita máx por comanda)
-- ============================================================
create table if not exists public.visitas_clube (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete restrict,
  assinatura_id uuid not null,
  comanda_id uuid not null unique,
  barbeiro_atendente_id uuid not null,
  data_visita date not null,
  created_at timestamptz not null default now(),
  foreign key (assinatura_id, barbearia_id) references public.assinaturas_clube(id, barbearia_id) on delete cascade,
  foreign key (comanda_id, barbearia_id) references public.agendamentos(id, barbearia_id) on delete cascade,
  foreign key (barbeiro_atendente_id, barbearia_id) references public.barbeiros(id, barbearia_id) on delete restrict
);

create index if not exists idx_visitas_clube_assinatura
  on public.visitas_clube (barbearia_id, assinatura_id, data_visita);

create index if not exists idx_visitas_clube_barbeiro
  on public.visitas_clube (barbearia_id, barbeiro_atendente_id, data_visita);

alter table public.visitas_clube enable row level security;

revoke all on table public.visitas_clube from anon, public;
grant select, insert, update, delete on table public.visitas_clube to authenticated;
grant all privileges on table public.visitas_clube to service_role;

drop policy if exists visitas_clube_select on public.visitas_clube;
create policy visitas_clube_select on public.visitas_clube
  for select to authenticated
  using (
    barbearia_id = public.meu_barbearia_id()
    and (
      public.meu_papel() = 'dono'
      or barbeiro_atendente_id = public.meu_barbeiro_id()
    )
  );

drop policy if exists visitas_clube_write_dono on public.visitas_clube;
create policy visitas_clube_write_dono on public.visitas_clube
  for all to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.meu_papel() = 'dono')
  with check (barbearia_id = public.meu_barbearia_id() and public.meu_papel() = 'dono');

-- Criada após visitas_clube existir (sem recursão: visitas_clube_select não referencia assinaturas_clube)
drop policy if exists assinaturas_clube_select on public.assinaturas_clube;
create policy assinaturas_clube_select on public.assinaturas_clube
  for select to authenticated
  using (
    barbearia_id = public.meu_barbearia_id()
    and (
      public.meu_papel() = 'dono'
      or barbeiro_vendedor_id = public.meu_barbeiro_id()
      or exists (
        select 1
        from public.visitas_clube vc
        where vc.assinatura_id = assinaturas_clube.id
          and vc.barbearia_id = public.meu_barbearia_id()
          and vc.barbeiro_atendente_id = public.meu_barbeiro_id()
      )
    )
  );

-- ============================================================
-- 7) Atualiza concluir_agendamento_v2 (regra Visita do Clube + extras sem distorção)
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
  v_clube_ativo boolean := false;
  v_fuso_barbearia text := 'America/Sao_Paulo';
  v_data_local_ag date;
  v_assinatura_clube_id uuid := null;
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
    if v_motivo_limpo is distinct from 'vale_presente' and v_motivo_limpo is distinct from 'visita_clube' then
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
  elsif v_motivo_limpo = 'visita_clube' and v_pago_centavos < v_tabela_centavos then
    -- 5.4: Serviço do Clube = R$ 0,00; produtos/bebidas/extras são cobrados e comissionados normalmente!
    v_pago_extras := least(v_pago_centavos, v_extras_valor);
    v_pago_serv := greatest(0, v_pago_centavos - v_pago_extras);
    v_comissao_servico := case
      when v_pago_serv > 0 then public.calcular_percentual_half_up(v_pago_serv, v_pct_servico)
      else 0
    end;
    if v_pago_extras = 0 then
      v_comissao_extras := 0;
    elsif v_pago_extras = v_extras_valor then
      v_comissao_extras := v_extras_comissao;
    else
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
  elsif v_pago_centavos = 0 then
    v_comissao_servico := 0;
    v_comissao_extras := 0;
  elsif v_pago_centavos < v_tabela_centavos then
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

  select coalesce(estoque_ativo, false), coalesce(clube_ativo, false)
    into v_estoque_ativo, v_clube_ativo
  from public.configuracoes_barbearia
  where barbearia_id = v_barbearia_id;

  -- Baixa automática de estoque (B12 + 5.5)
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

  -- Registra visita do Clube automaticamente (5.4 + 5.6)
  if v_clube_ativo and v_motivo_limpo = 'visita_clube' then
    select coalesce(fuso_horario, 'America/Sao_Paulo')
      into v_fuso_barbearia
    from public.barbearias
    where id = v_barbearia_id;

    v_data_local_ag := (v_ag.inicio at time zone v_fuso_barbearia)::date;

    select id into v_assinatura_clube_id
    from public.assinaturas_clube
    where barbearia_id = v_barbearia_id
      and cliente_id = v_ag.cliente_id
      and status = 'ativa'
      and data_pagamento <= v_data_local_ag
      and data_vencimento >= v_data_local_ag
    order by data_vencimento desc
    limit 1;

    if v_assinatura_clube_id is not null then
      insert into public.visitas_clube (
        barbearia_id, assinatura_id, comanda_id, barbeiro_atendente_id, data_visita
      ) values (
        v_barbearia_id, v_assinatura_clube_id, v_ag.id, v_ag.barbeiro_id, v_data_local_ag
      )
      on conflict (comanda_id) do nothing;
    end if;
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
      'assinatura_clube_id', v_assinatura_clube_id,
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
    'assinatura_clube_id', v_assinatura_clube_id,
    'comissao_total_centavos', v_comissao_total
  );
end;
$$;

-- ============================================================
-- 8) Atualiza reabrir_agendamento (remove visita_clube vinculada)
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

    delete from public.visitas_clube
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

revoke execute on function public.concluir_agendamento_v2(uuid, text, text, integer, text, text, jsonb, integer, text) from anon, public;
grant execute on function public.concluir_agendamento_v2(uuid, text, text, integer, text, text, jsonb, integer, text) to authenticated, service_role;

revoke execute on function public.reabrir_agendamento(uuid) from anon, public;
grant execute on function public.reabrir_agendamento(uuid) to authenticated, service_role;
