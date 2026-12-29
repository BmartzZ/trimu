-- Trimu — Migration 0013: Fundações da Fase 2 (Multi-Barbearia, Auditoria, Config, Financeiro NUMERIC(10,2), Calendário e Anti-Double-Booking)
-- PRINCÍPIO: 100% aditivo, idempotente e compatível com dados e rotas da Fase 1.
-- Execute no SQL Editor do Supabase (pode ser reexecutado sem erro).

-- Garante extensões necessárias (já criadas na 0001)
create extension if not exists pgcrypto;
create extension if not exists btree_gist;

-- ============================================================
-- 1. Tabela audit_logs (append-only, isolada por barbearia_id)
-- ============================================================
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  usuario_id uuid references public.perfis(id) on delete set null,
  entidade text not null,
  entidade_id uuid,
  acao text not null,
  antes jsonb,
  depois jsonb,
  motivo text,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_barbearia_created
  on public.audit_logs (barbearia_id, created_at desc);

create index if not exists idx_audit_logs_entidade
  on public.audit_logs (barbearia_id, entidade, entidade_id, created_at desc);

alter table public.audit_logs enable row level security;

revoke all on public.audit_logs from anon;
grant select, insert on public.audit_logs to authenticated;
grant all privileges on public.audit_logs to service_role;

drop policy if exists audit_logs_select_dono on public.audit_logs;
create policy audit_logs_select_dono on public.audit_logs
  for select to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

drop policy if exists audit_logs_insert_dono on public.audit_logs;
create policy audit_logs_insert_dono on public.audit_logs
  for insert to authenticated
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

-- Sem policy de UPDATE ou DELETE para authenticated: registro append-only

-- ============================================================
-- 2. Tabela excecoes_calendario (feriados, fechamentos e aberturas especiais)
-- ============================================================
create table if not exists public.excecoes_calendario (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  data date not null,
  tipo text not null check (tipo in ('fechado', 'aberto_especial')),
  hora_inicio time,
  hora_fim time,
  motivo text,
  created_at timestamptz not null default now(),
  constraint chk_excecao_horario check (
    (
      tipo = 'aberto_especial'
      and hora_inicio is not null
      and hora_fim is not null
      and hora_inicio < hora_fim
    )
    or (
      tipo = 'fechado'
      and (
        (hora_inicio is null and hora_fim is null)
        or (hora_inicio is not null and hora_fim is not null and hora_inicio < hora_fim)
      )
    )
  )
);

create index if not exists idx_excecoes_barbearia_data
  on public.excecoes_calendario (barbearia_id, data);

alter table public.excecoes_calendario enable row level security;

revoke all on public.excecoes_calendario from anon;
grant select, insert, update, delete on public.excecoes_calendario to authenticated;
grant all privileges on public.excecoes_calendario to service_role;

drop policy if exists excecoes_select_membros on public.excecoes_calendario;
create policy excecoes_select_membros on public.excecoes_calendario
  for select to authenticated
  using (barbearia_id = public.meu_barbearia_id());

drop policy if exists excecoes_write_dono on public.excecoes_calendario;
create policy excecoes_write_dono on public.excecoes_calendario
  for all to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono())
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

-- ============================================================
-- 3. Tabela configuracoes_barbearia (1 linha por barbearia_id)
-- ============================================================
create table if not exists public.configuracoes_barbearia (
  barbearia_id uuid primary key references public.barbearias(id) on delete cascade,

  -- Módulos opcionais (todos iniciam desligados)
  clube_ativo boolean not null default false,
  minimo_garantido_ativo boolean not null default false,
  estoque_ativo boolean not null default false,
  fidelidade_ativa boolean not null default false,
  avaliacoes_ativas boolean not null default false,
  upsell_ativo boolean not null default false,

  -- Regras configuráveis por barbearia
  prazo_cancelamento_horas integer not null default 2 check (prazo_cancelamento_horas >= 0),
  limite_faltas_alerta integer not null default 2 check (limite_faltas_alerta >= 1),
  imposto_percentual numeric(5,2) not null default 0 check (imposto_percentual between 0 and 100),
  taxa_cartao_percentual numeric(5,2) not null default 0 check (taxa_cartao_percentual between 0 and 100),
  descontar_taxas_antes_comissao boolean not null default false,

  -- Privacidade / Painel dos Sócios futuro
  compartilhar_faturamento boolean not null default false,
  compartilhar_faturamento_updated_at timestamptz,
  compartilhar_faturamento_updated_by uuid references public.perfis(id) on delete set null,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_configuracoes_barbearia_updated_at on public.configuracoes_barbearia;
create trigger trg_configuracoes_barbearia_updated_at
  before update on public.configuracoes_barbearia
  for each row execute function public.set_updated_at();

alter table public.configuracoes_barbearia enable row level security;

revoke all on public.configuracoes_barbearia from anon;
grant select, insert, update on public.configuracoes_barbearia to authenticated;
grant all privileges on public.configuracoes_barbearia to service_role;

-- Somente o Dono da própria barbearia lê ou altera configurações/taxas/privacidade
drop policy if exists config_barbearia_select_dono on public.configuracoes_barbearia;
create policy config_barbearia_select_dono on public.configuracoes_barbearia
  for select to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

drop policy if exists config_barbearia_insert_dono on public.configuracoes_barbearia;
create policy config_barbearia_insert_dono on public.configuracoes_barbearia
  for insert to authenticated
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

drop policy if exists config_barbearia_update_dono on public.configuracoes_barbearia;
create policy config_barbearia_update_dono on public.configuracoes_barbearia
  for update to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono())
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

-- Backfill seguro: cria 1 linha com defaults para toda barbearia já existente
insert into public.configuracoes_barbearia (barbearia_id)
select id from public.barbearias
on conflict (barbearia_id) do nothing;

-- Trigger: toda nova barbearia recebe automaticamente sua linha em configuracoes_barbearia
create or replace function public.criar_config_padrao_barbearia()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.configuracoes_barbearia (barbearia_id)
  values (new.id)
  on conflict (barbearia_id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_barbearias_criar_config on public.barbearias;
create trigger trg_barbearias_criar_config
  after insert on public.barbearias
  for each row execute function public.criar_config_padrao_barbearia();

-- Trigger de auditoria em configuracoes_barbearia (inclui carimbo de privacidade)
create or replace function public.auditar_configuracoes_barbearia()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.compartilhar_faturamento is distinct from old.compartilhar_faturamento then
    new.compartilhar_faturamento_updated_at := now();
    new.compartilhar_faturamento_updated_by := auth.uid();
  end if;

  if to_jsonb(new) - 'updated_at' is distinct from to_jsonb(old) - 'updated_at' then
    insert into public.audit_logs (
      barbearia_id,
      usuario_id,
      entidade,
      entidade_id,
      acao,
      antes,
      depois
    ) values (
      new.barbearia_id,
      auth.uid(),
      'configuracoes_barbearia',
      new.barbearia_id,
      case
        when new.compartilhar_faturamento is distinct from old.compartilhar_faturamento
          then 'privacidade_alterada'
        else 'config_atualizada'
      end,
      to_jsonb(old),
      to_jsonb(new)
    );
  end if;

  return new;
end;
$$;

drop trigger if exists trg_configuracoes_barbearia_audit on public.configuracoes_barbearia;
create trigger trg_configuracoes_barbearia_audit
  before update on public.configuracoes_barbearia
  for each row execute function public.auditar_configuracoes_barbearia();

-- ============================================================
-- 4. Categoria padrão em servicos + classificação retroativa
-- ============================================================
alter table public.servicos
  add column if not exists categoria_padrao text not null default 'outro';

alter table public.servicos
  drop constraint if exists chk_servicos_categoria_padrao;

alter table public.servicos
  add constraint chk_servicos_categoria_padrao check (
    categoria_padrao in (
      'corte',
      'barba',
      'corte_barba',
      'sobrancelha',
      'acabamento',
      'hidratacao',
      'limpeza_pele',
      'coloracao',
      'pigmentacao',
      'outro'
    )
  );

-- Backfill seguro: classifica apenas os que ainda estão como 'outro'
update public.servicos
set categoria_padrao = case
  when lower(nome) ~ '(corte.*barba|barba.*corte|combo)' then 'corte_barba'
  when lower(nome) ~ '(pigment)' then 'pigmentacao'
  when lower(nome) ~ '(colora|tinta|luzes|platinad|nevou|reflexo|mecha)' then 'coloracao'
  when lower(nome) ~ '(limpeza.*pele|cravo|mascara negra|black mask|esfolia)' then 'limpeza_pele'
  when lower(nome) ~ '(hidrata|nutri|botox|selagem|progressiva|alisamento)' then 'hidratacao'
  when lower(nome) ~ '(sobrancelha|design)' then 'sobrancelha'
  when lower(nome) ~ '(pezinho|acabamento|contorno|navalha)' then 'acabamento'
  when lower(nome) ~ '(barba|bigode)' then 'barba'
  when lower(nome) ~ '(corte|degrade|degradê|fade|social|navalhado|tesoura|maquina|máquina|infantil)' then 'corte'
  else 'outro'
end
where categoria_padrao = 'outro';

-- ============================================================
-- 5. Datas de entrada e saída em barbeiros
-- ============================================================
alter table public.barbeiros
  add column if not exists data_entrada date default current_date,
  add column if not exists data_saida date;

update public.barbeiros
set data_entrada = created_at::date
where data_entrada is null;

alter table public.barbeiros
  drop constraint if exists chk_barbeiros_datas;

alter table public.barbeiros
  add constraint chk_barbeiros_datas check (
    data_saida is null or data_entrada is null or data_saida >= data_entrada
  );

-- ============================================================
-- 6. Timestamps de evento e campos financeiros NUMERIC(10,2) em agendamentos
--    (preserva integralmente as colunas *_centavos da Fase 1)
-- ============================================================
alter table public.agendamentos
  add column if not exists agendado_em timestamptz,
  add column if not exists faltou_em timestamptz,
  add column if not exists remarcado_em timestamptz,
  add column if not exists fechado_em timestamptz,
  add column if not exists reaberto_em timestamptz,
  add column if not exists valor_tabela numeric(10,2) not null default 0,
  add column if not exists desconto numeric(10,2) not null default 0,
  add column if not exists valor_pago numeric(10,2) not null default 0,
  add column if not exists gorjeta numeric(10,2) not null default 0,
  add column if not exists comissao_calculada numeric(10,2) not null default 0,
  add column if not exists comissao_ajustada numeric(10,2),
  add column if not exists motivo_ajuste text,
  add column if not exists obs_comanda text,
  add column if not exists importado_historico boolean not null default false;

-- Constraints financeiras seguras (NUNCA float)
alter table public.agendamentos
  drop constraint if exists chk_agendamentos_valores_numericos;
alter table public.agendamentos
  add constraint chk_agendamentos_valores_numericos check (
    valor_tabela >= 0
    and desconto >= 0
    and valor_pago >= 0
    and gorjeta >= 0
    and comissao_calculada >= 0
    and (comissao_ajustada is null or comissao_ajustada >= 0)
  );

alter table public.agendamentos
  drop constraint if exists chk_agendamentos_motivo_ajuste;
alter table public.agendamentos
  add constraint chk_agendamentos_motivo_ajuste check (
    motivo_ajuste is null
    or motivo_ajuste in (
      'visita_clube',
      'cliente_modelo',
      'voucher_cortesia',
      'vale_presente',
      'fidelidade',
      'desconto',
      'outro'
    )
  );

-- Backfill seguro dos registros existentes (não sobrescreve se já preenchido)
update public.agendamentos
set
  agendado_em = coalesce(agendado_em, created_at),
  faltou_em = coalesce(faltou_em, falta_marcada_em),
  fechado_em = coalesce(fechado_em, concluido_em),
  valor_tabela = case
    when valor_tabela = 0 then
      round(greatest(coalesce(valor_total_centavos, 0), coalesce(preco_servico_centavos, 0) + coalesce(valor_extras_centavos, 0)) / 100.0, 2)
    else valor_tabela
  end,
  valor_pago = case
    when valor_pago = 0 then
      round(greatest(coalesce(valor_total_centavos, 0), coalesce(preco_servico_centavos, 0) + coalesce(valor_extras_centavos, 0)) / 100.0, 2)
    else valor_pago
  end,
  comissao_calculada = case
    when comissao_calculada = 0 then
      round(coalesce(comissao_total_centavos, 0) / 100.0, 2)
    else comissao_calculada
  end
where agendado_em is null
   or (valor_tabela = 0 and greatest(coalesce(valor_total_centavos, 0), coalesce(preco_servico_centavos, 0)) > 0);

-- Garante constraint GiST anti-double-booking (S9)
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'sem_conflito_horario_barbeiro'
      and conrelid = 'public.agendamentos'::regclass
  ) then
    alter table public.agendamentos
      add constraint sem_conflito_horario_barbeiro exclude using gist (
        barbeiro_id with =,
        periodo with &&
      ) where (status in ('agendado', 'concluido'));
  end if;
end $$;

-- Trigger automático: mantém timestamps de evento e grava ações sensíveis em audit_logs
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

  -- Mantém timestamps de evento sincronizados em updates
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

drop trigger if exists trg_agendamentos_audit on public.agendamentos;
create trigger trg_agendamentos_audit
  before insert or update on public.agendamentos
  for each row execute function public.auditar_agendamentos();

-- Trigger separado after insert para registrar criação em audit_logs quando agendamento já possui id
create or replace function public.auditar_agendamentos_criacao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (
    barbearia_id,
    usuario_id,
    entidade,
    entidade_id,
    acao,
    depois
  ) values (
    new.barbearia_id,
    auth.uid(),
    'agendamentos',
    new.id,
    'criado',
    jsonb_build_object(
      'status', new.status,
      'barbeiro_id', new.barbeiro_id,
      'inicio', new.inicio,
      'fim', new.fim,
      'canal_agendamento', new.canal_agendamento,
      'valor_tabela', new.valor_tabela,
      'importado_historico', new.importado_historico
    )
  );
  return new;
end;
$$;

drop trigger if exists trg_agendamentos_audit_insert on public.agendamentos;
create trigger trg_agendamentos_audit_insert
  after insert on public.agendamentos
  for each row execute function public.auditar_agendamentos_criacao();

-- ============================================================
-- 7. RPC transacional criar_barbearia_completa (futuro cadastro automático)
-- ============================================================
create or replace function public.criar_barbearia_completa(
  p_nome text,
  p_slug text,
  p_telefone_whatsapp text default null,
  p_endereco text default null,
  p_fuso_horario text default 'America/Sao_Paulo'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_barbearia_id uuid;
begin
  insert into public.barbearias (
    nome,
    slug,
    telefone_whatsapp,
    endereco,
    fuso_horario
  ) values (
    trim(p_nome),
    lower(trim(p_slug)),
    nullif(trim(coalesce(p_telefone_whatsapp, '')), ''),
    nullif(trim(coalesce(p_endereco, '')), ''),
    coalesce(nullif(trim(p_fuso_horario), ''), 'America/Sao_Paulo')
  )
  returning id into v_barbearia_id;

  -- Garante linha de configuração (idempotente com o trigger)
  insert into public.configuracoes_barbearia (barbearia_id)
  values (v_barbearia_id)
  on conflict (barbearia_id) do nothing;

  -- Inicializa os 7 dias padrão da barbearia (almoço NULL por padrão)
  perform public.inicializar_horarios_barbearia(v_barbearia_id);

  -- Registra criação no audit_logs
  insert into public.audit_logs (
    barbearia_id,
    usuario_id,
    entidade,
    entidade_id,
    acao,
    depois
  ) values (
    v_barbearia_id,
    auth.uid(),
    'barbearias',
    v_barbearia_id,
    'barbearia_criada',
    jsonb_build_object(
      'nome', trim(p_nome),
      'slug', lower(trim(p_slug))
    )
  );

  return v_barbearia_id;
end;
$$;

revoke execute on function public.criar_barbearia_completa(text, text, text, text, text) from anon, public, authenticated;
grant execute on function public.criar_barbearia_completa(text, text, text, text, text) to service_role;
