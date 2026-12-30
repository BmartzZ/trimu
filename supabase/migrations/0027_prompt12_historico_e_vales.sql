-- Trimmu — Migration 0027 (Onda 3 / Prompt 12):
--   - B6: Importação de histórico de agendamentos (chave composta anti-duplicidade + flag importado_historico)
--   - B14: Vale-presente pago (vales_presente + movimentacoes_vale_presente + RPCs atômicas com FOR UPDATE)
--   - Regra 5.6: zero dupla contagem financeira; barbeiro recebe comissão normal no uso do vale pago.
-- Execute no SQL Editor do Supabase.

-- ============================================================
-- 1) B6: agendamentos — suporte idempotente a histórico importado
-- ============================================================
alter table public.agendamentos
  add column if not exists importado_historico boolean not null default false,
  add column if not exists historico_chave_importacao text;

create index if not exists idx_agendamentos_importado_hist
  on public.agendamentos (barbearia_id, importado_historico, inicio);

create unique index if not exists uq_agendamentos_historico_chave
  on public.agendamentos (barbearia_id, historico_chave_importacao)
  where historico_chave_importacao is not null;

-- ============================================================
-- 2) B14: tabela vales_presente
-- ============================================================
create table if not exists public.vales_presente (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete restrict,
  codigo text not null,
  cliente_comprador_id uuid,
  destinatario_nome text not null,
  valor_inicial numeric(10,2) not null check (valor_inicial > 0),
  saldo_atual numeric(10,2) not null check (saldo_atual >= 0 and saldo_atual <= valor_inicial),
  data_venda date not null,
  data_validade date not null check (data_validade >= data_venda),
  status text not null default 'ativo'
    check (status in ('ativo', 'esgotado', 'expirado', 'cancelado')),
  forma_pagamento text not null
    check (forma_pagamento in ('pix', 'credito', 'debito', 'dinheiro', 'outro')),
  observacoes text,
  criado_por_perfil_id uuid references public.perfis(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (barbearia_id, codigo),
  unique (id, barbearia_id),
  foreign key (cliente_comprador_id, barbearia_id)
    references public.clientes(id, barbearia_id) on delete set null
);

create index if not exists idx_vales_presente_barbearia_data
  on public.vales_presente (barbearia_id, data_venda desc);

create index if not exists idx_vales_presente_barbearia_status
  on public.vales_presente (barbearia_id, status, data_validade);

drop trigger if exists trg_vales_presente_updated_at on public.vales_presente;
create trigger trg_vales_presente_updated_at
  before update on public.vales_presente
  for each row execute function public.set_updated_at();

alter table public.vales_presente enable row level security;

revoke all on table public.vales_presente from anon, public;
grant select, insert, update, delete on table public.vales_presente to authenticated;
grant all privileges on table public.vales_presente to service_role;

drop policy if exists vales_presente_select_membro on public.vales_presente;
create policy vales_presente_select_membro
  on public.vales_presente for select
  using (barbearia_id = public.meu_barbearia_id());

drop policy if exists vales_presente_insert_dono on public.vales_presente;
create policy vales_presente_insert_dono
  on public.vales_presente for insert
  with check (
    barbearia_id = public.meu_barbearia_id()
    and public.meu_papel() = 'dono'
  );

drop policy if exists vales_presente_update_dono on public.vales_presente;
create policy vales_presente_update_dono
  on public.vales_presente for update
  using (
    barbearia_id = public.meu_barbearia_id()
    and public.meu_papel() = 'dono'
  )
  with check (
    barbearia_id = public.meu_barbearia_id()
    and public.meu_papel() = 'dono'
  );

drop policy if exists vales_presente_delete_dono on public.vales_presente;
create policy vales_presente_delete_dono
  on public.vales_presente for delete
  using (
    barbearia_id = public.meu_barbearia_id()
    and public.meu_papel() = 'dono'
  );

-- ============================================================
-- 3) B14: tabela movimentacoes_vale_presente
-- ============================================================
create table if not exists public.movimentacoes_vale_presente (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete restrict,
  vale_id uuid not null,
  comanda_id uuid,
  tipo text not null check (tipo in ('venda', 'uso', 'estorno', 'expiracao')),
  valor numeric(10,2) not null check (valor > 0),
  observacao text,
  usuario_id uuid references public.perfis(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (vale_id, barbearia_id)
    references public.vales_presente(id, barbearia_id) on delete restrict,
  foreign key (comanda_id, barbearia_id)
    references public.agendamentos(id, barbearia_id) on delete set null
);

create index if not exists idx_mov_vale_barbearia_vale
  on public.movimentacoes_vale_presente (barbearia_id, vale_id, created_at desc);

create index if not exists idx_mov_vale_comanda
  on public.movimentacoes_vale_presente (barbearia_id, comanda_id)
  where comanda_id is not null;

alter table public.movimentacoes_vale_presente enable row level security;

revoke all on table public.movimentacoes_vale_presente from anon, public;
grant select, insert on table public.movimentacoes_vale_presente to authenticated;
grant all privileges on table public.movimentacoes_vale_presente to service_role;

drop policy if exists mov_vale_select_membro on public.movimentacoes_vale_presente;
create policy mov_vale_select_membro
  on public.movimentacoes_vale_presente for select
  using (barbearia_id = public.meu_barbearia_id());

drop policy if exists mov_vale_insert_dono on public.movimentacoes_vale_presente;
create policy mov_vale_insert_dono
  on public.movimentacoes_vale_presente for insert
  with check (
    barbearia_id = public.meu_barbearia_id()
    and public.meu_papel() = 'dono'
  );

-- ============================================================
-- 4) RPC atômica: consumir_vale_presente_comanda (evita race condition / uso duplo)
-- ============================================================
create or replace function public.consumir_vale_presente_comanda(
  p_codigo text,
  p_comanda_id uuid,
  p_valor_centavos integer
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
  v_codigo_limpo text;
  v_vale record;
  v_ag record;
  v_valor_num numeric(10,2);
  v_saldo_antes numeric(10,2);
  v_saldo_depois numeric(10,2);
  v_novo_status text;
  v_hoje date;
  v_fuso text;
begin
  v_barbearia_id := public.meu_barbearia_id();
  v_papel := public.meu_papel();
  v_meu_barbeiro_id := public.meu_barbeiro_id();

  if v_barbearia_id is null or v_papel is null then
    raise exception 'NAO_AUTENTICADO';
  end if;

  if p_valor_centavos is null or p_valor_centavos <= 0 then
    raise exception 'VALOR_VALE_INVALIDO';
  end if;

  v_codigo_limpo := upper(regexp_replace(trim(coalesce(p_codigo, '')), '\s+', '', 'g'));
  if v_codigo_limpo = '' then
    raise exception 'CODIGO_VALE_INVALIDO';
  end if;

  select * into v_ag
  from public.agendamentos
  where id = p_comanda_id
    and barbearia_id = v_barbearia_id;

  if not found then
    raise exception 'AGENDAMENTO_NAO_ENCONTRADO';
  end if;

  if v_papel <> 'dono' and v_ag.barbeiro_id <> v_meu_barbeiro_id then
    raise exception 'SEM_PERMISSAO_BARBEIRO';
  end if;

  select coalesce(fuso_horario, 'America/Sao_Paulo') into v_fuso
  from public.barbearias
  where id = v_barbearia_id;

  v_hoje := (now() at time zone v_fuso)::date;

  select * into v_vale
  from public.vales_presente
  where barbearia_id = v_barbearia_id
    and upper(codigo) = v_codigo_limpo
  for update;

  if not found then
    raise exception 'VALE_NAO_ENCONTRADO';
  end if;

  if v_vale.status = 'cancelado' then
    raise exception 'VALE_CANCELADO';
  end if;

  if v_vale.status = 'expirado' or v_vale.data_validade < v_hoje then
    if v_vale.status <> 'expirado' then
      update public.vales_presente
      set status = 'expirado'
      where id = v_vale.id;
      insert into public.movimentacoes_vale_presente (
        barbearia_id, vale_id, comanda_id, tipo, valor, observacao, usuario_id
      ) values (
        v_barbearia_id, v_vale.id, null, 'expiracao', greatest(v_vale.saldo_atual, 0.01),
        'Expirado automaticamente ao tentar usar', auth.uid()
      );
    end if;
    raise exception 'VALE_EXPIRADO';
  end if;

  v_valor_num := round(p_valor_centavos / 100.0, 2);
  v_saldo_antes := v_vale.saldo_atual;

  if v_saldo_antes < v_valor_num then
    raise exception 'VALE_SALDO_INSUFICIENTE';
  end if;

  v_saldo_depois := round(v_saldo_antes - v_valor_num, 2);
  v_novo_status := case when v_saldo_depois <= 0 then 'esgotado' else 'ativo' end;

  update public.vales_presente
  set saldo_atual = v_saldo_depois,
      status = v_novo_status
  where id = v_vale.id;

  insert into public.movimentacoes_vale_presente (
    barbearia_id, vale_id, comanda_id, tipo, valor, observacao, usuario_id
  ) values (
    v_barbearia_id, v_vale.id, p_comanda_id, 'uso', v_valor_num,
    format('Uso na comanda %s', p_comanda_id::text), auth.uid()
  );

  insert into public.audit_logs (
    barbearia_id, usuario_id, entidade, entidade_id, acao, antes, depois, motivo
  ) values (
    v_barbearia_id, auth.uid(), 'vales_presente', v_vale.id, 'vale_utilizado',
    jsonb_build_object('saldo_atual', v_saldo_antes, 'status', v_vale.status),
    jsonb_build_object('saldo_atual', v_saldo_depois, 'status', v_novo_status, 'comanda_id', p_comanda_id, 'valor_usado', v_valor_num),
    'Abatimento em comanda'
  );

  return jsonb_build_object(
    'ok', true,
    'vale_id', v_vale.id,
    'codigo', v_vale.codigo,
    'valor_usado_centavos', p_valor_centavos,
    'saldo_restante_centavos', round(v_saldo_depois * 100)::int,
    'status', v_novo_status
  );
end;
$$;

revoke execute on function public.consumir_vale_presente_comanda(text, uuid, integer) from anon, public;
grant execute on function public.consumir_vale_presente_comanda(text, uuid, integer) to authenticated, service_role;

-- ============================================================
-- 5) RPC atômica: estornar_vale_presente_comanda (para reabertura/cancelamento)
-- ============================================================
create or replace function public.estornar_vale_presente_comanda(p_comanda_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_barbearia_id uuid;
  v_papel text;
  v_rec record;
  v_vale record;
  v_novo_saldo numeric(10,2);
  v_novo_status text;
  v_hoje date;
  v_fuso text;
  v_estornados integer := 0;
begin
  v_barbearia_id := public.meu_barbearia_id();
  v_papel := public.meu_papel();

  if v_barbearia_id is null or v_papel is null then
    raise exception 'NAO_AUTENTICADO';
  end if;

  if v_papel <> 'dono' then
    raise exception 'SOMENTE_DONO';
  end if;

  select coalesce(fuso_horario, 'America/Sao_Paulo') into v_fuso
  from public.barbearias
  where id = v_barbearia_id;

  v_hoje := (now() at time zone v_fuso)::date;

  for v_rec in
    select vale_id,
      coalesce(sum(case when tipo = 'uso' then valor when tipo = 'estorno' then -valor else 0 end), 0) as liquido_usado
    from public.movimentacoes_vale_presente
    where barbearia_id = v_barbearia_id
      and comanda_id = p_comanda_id
      and tipo in ('uso', 'estorno')
    group by vale_id
    having coalesce(sum(case when tipo = 'uso' then valor when tipo = 'estorno' then -valor else 0 end), 0) > 0
  loop
    select * into v_vale
    from public.vales_presente
    where id = v_rec.vale_id
      and barbearia_id = v_barbearia_id
    for update;

    if found then
      v_novo_saldo := least(v_vale.valor_inicial, round(v_vale.saldo_atual + v_rec.liquido_usado, 2));
      v_novo_status := case
        when v_vale.status = 'cancelado' then 'cancelado'
        when v_vale.data_validade < v_hoje then 'expirado'
        else 'ativo'
      end;

      update public.vales_presente
      set saldo_atual = v_novo_saldo,
          status = v_novo_status
      where id = v_vale.id;

      insert into public.movimentacoes_vale_presente (
        barbearia_id, vale_id, comanda_id, tipo, valor, observacao, usuario_id
      ) values (
        v_barbearia_id, v_vale.id, p_comanda_id, 'estorno', v_rec.liquido_usado,
        'Estorno automático ao reabrir/alterar comanda', auth.uid()
      );

      insert into public.audit_logs (
        barbearia_id, usuario_id, entidade, entidade_id, acao, antes, depois, motivo
      ) values (
        v_barbearia_id, auth.uid(), 'vales_presente', v_vale.id, 'vale_estornado',
        jsonb_build_object('saldo_atual', v_vale.saldo_atual, 'status', v_vale.status),
        jsonb_build_object('saldo_atual', v_novo_saldo, 'status', v_novo_status, 'valor_estornado', v_rec.liquido_usado, 'comanda_id', p_comanda_id),
        'Estorno de vale-presente'
      );

      v_estornados := v_estornados + 1;
    end if;
  end loop;

  return jsonb_build_object('ok', true, 'estornados', v_estornados);
end;
$$;

revoke execute on function public.estornar_vale_presente_comanda(uuid) from anon, public;
grant execute on function public.estornar_vale_presente_comanda(uuid) to authenticated, service_role;
