-- Trimu — Migration 0001: Schema base multi-barbearia
-- Execute no SQL Editor do Supabase (ou via `supabase db push`).

create extension if not exists pgcrypto;
create extension if not exists btree_gist;

-- Atualiza updated_at automaticamente
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================
-- 1. Barbearias (tenants)
-- ============================================================
create table public.barbearias (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (char_length(trim(nome)) >= 2),
  slug text not null unique check (
    slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
    and char_length(slug) between 3 and 60
    and slug not in (
      'login', 'cadastro', 'app', 'api', 'admin', 'agendar', 'cancelar',
      'config', 'painel', 'agenda', 'hoje', 'comissoes', 'clientes',
      'sobre', 'termos', 'privacidade', 'public', 'static', 'assets'
    )
  ),
  telefone_whatsapp text,
  endereco text,
  logo_url text,
  fuso_horario text not null default 'America/Sao_Paulo',
  intervalo_grade_min integer not null default 30 check (intervalo_grade_min in (15, 20, 30, 45, 60)),
  antecedencia_minima_min integer not null default 30 check (antecedencia_minima_min between 0 and 1440),
  antecedencia_maxima_dias integer not null default 30 check (antecedencia_maxima_dias between 1 and 180),
  dias_cliente_sumido integer not null default 30 check (dias_cliente_sumido between 7 and 365),
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_barbearias_updated_at
  before update on public.barbearias
  for each row execute function public.set_updated_at();

-- ============================================================
-- 2. Perfis (1:1 com auth.users)
-- ============================================================
create table public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  barbearia_id uuid not null references public.barbearias(id) on delete restrict,
  nome text not null check (char_length(trim(nome)) >= 2),
  email text not null,
  papel text not null check (papel in ('dono', 'barbeiro')),
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, barbearia_id)
);

create index idx_perfis_barbearia_papel on public.perfis (barbearia_id, papel);

create trigger trg_perfis_updated_at
  before update on public.perfis
  for each row execute function public.set_updated_at();

-- ============================================================
-- 3. Barbeiros (dono pode ou não ter registro aqui; no piloto não tem)
-- ============================================================
create table public.barbeiros (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete restrict,
  perfil_id uuid unique references public.perfis(id) on delete set null,
  nome text not null check (char_length(trim(nome)) >= 2),
  apelido text,
  telefone_whatsapp text,
  foto_url text,
  cor_agenda text not null default '#B45309' check (cor_agenda ~ '^#[0-9A-Fa-f]{6}$'),
  comissao_servico_pct numeric(5,2) not null default 50.00 check (comissao_servico_pct between 0 and 100),
  comissao_extra_pct numeric(5,2) check (comissao_extra_pct is null or comissao_extra_pct between 0 and 100),
  aceita_agendamento_online boolean not null default true,
  ordem integer not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, barbearia_id)
);

create index idx_barbeiros_barbearia_ativo on public.barbeiros (barbearia_id, ativo, ordem);

-- Garante que perfil_id vinculado pertence à mesma barbearia
create or replace function public.enforce_barbeiro_perfil_tenant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_barbearia_perfil uuid;
begin
  if new.perfil_id is not null then
    select p.barbearia_id into v_barbearia_perfil
    from public.perfis p
    where p.id = new.perfil_id;

    if v_barbearia_perfil is null or v_barbearia_perfil <> new.barbearia_id then
      raise exception 'O perfil vinculado precisa pertencer à mesma barbearia.';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_barbeiros_check_tenant
  before insert or update of perfil_id, barbearia_id on public.barbeiros
  for each row execute function public.enforce_barbeiro_perfil_tenant();

create trigger trg_barbeiros_updated_at
  before update on public.barbeiros
  for each row execute function public.set_updated_at();

-- ============================================================
-- 4. Serviços e catálogo rápido de extras/produtos
-- ============================================================
create table public.servicos (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete restrict,
  nome text not null check (char_length(trim(nome)) >= 2),
  descricao text,
  duracao_min integer not null default 30,
  preco_centavos integer not null check (preco_centavos >= 0),
  tipo text not null default 'servico' check (tipo in ('servico', 'extra_produto')),
  disponivel_online boolean not null default true,
  ordem integer not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, barbearia_id),
  constraint chk_servicos_duracao check (
    (tipo = 'servico' and duracao_min between 5 and 480)
    or (tipo = 'extra_produto' and duracao_min between 0 and 480)
  )
);

create index idx_servicos_barbearia_tipo on public.servicos (barbearia_id, tipo, ativo, ordem);

create trigger trg_servicos_updated_at
  before update on public.servicos
  for each row execute function public.set_updated_at();

-- ============================================================
-- 5. Horários da barbearia (0 = Domingo .. 6 = Sábado)
-- ============================================================
create table public.horarios_barbearia (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  dia_semana smallint not null check (dia_semana between 0 and 6),
  aberto boolean not null default true,
  hora_abertura time,
  hora_fechamento time,
  intervalo_inicio time,
  intervalo_fim time,
  unique (barbearia_id, dia_semana),
  constraint chk_horarios_barbearia_validos check (
    (aberto = false)
    or (
      hora_abertura is not null
      and hora_fechamento is not null
      and hora_abertura < hora_fechamento
      and (
        (intervalo_inicio is null and intervalo_fim is null)
        or (
          intervalo_inicio is not null
          and intervalo_fim is not null
          and intervalo_inicio > hora_abertura
          and intervalo_fim < hora_fechamento
          and intervalo_inicio < intervalo_fim
        )
      )
    )
  )
);

-- ============================================================
-- 6. Horários individuais de cada barbeiro
-- ============================================================
create table public.horarios_barbeiro (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  barbeiro_id uuid not null,
  dia_semana smallint not null check (dia_semana between 0 and 6),
  trabalha boolean not null default true,
  hora_inicio time,
  hora_fim time,
  almoco_inicio time,
  almoco_fim time,
  foreign key (barbeiro_id, barbearia_id) references public.barbeiros(id, barbearia_id) on delete cascade,
  unique (barbeiro_id, dia_semana),
  constraint chk_horarios_barbeiro_validos check (
    (trabalha = false)
    or (
      hora_inicio is not null
      and hora_fim is not null
      and hora_inicio < hora_fim
      and (
        (almoco_inicio is null and almoco_fim is null)
        or (
          almoco_inicio is not null
          and almoco_fim is not null
          and almoco_inicio > hora_inicio
          and almoco_fim < hora_fim
          and almoco_inicio < almoco_fim
        )
      )
    )
  )
);

-- ============================================================
-- 7. Bloqueios de agenda (folga, feriado, imprevisto)
-- ============================================================
create table public.bloqueios_agenda (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  barbeiro_id uuid,
  inicio timestamptz not null,
  fim timestamptz not null,
  motivo text not null default 'Indisponível',
  criado_por_perfil_id uuid references public.perfis(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint chk_bloqueio_intervalo check (inicio < fim),
  foreign key (barbeiro_id, barbearia_id) references public.barbeiros(id, barbearia_id) on delete cascade
);

create index idx_bloqueios_barbearia_periodo on public.bloqueios_agenda (barbearia_id, inicio, fim);

-- ============================================================
-- 8. Clientes (nome + WhatsApp normalizado por barbearia)
-- ============================================================
create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete restrict,
  nome text not null check (char_length(trim(nome)) >= 2),
  telefone_whatsapp text not null,
  telefone_normalizado text not null check (telefone_normalizado ~ '^[0-9]{10,15}$'),
  origem_inicial text not null default 'nao_informada' check (
    origem_inicial in ('instagram', 'google', 'ads', 'porta', 'indicacao', 'nao_informada')
  ),
  observacoes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (barbearia_id, telefone_normalizado),
  unique (id, barbearia_id)
);

create index idx_clientes_barbearia_nome on public.clientes (barbearia_id, lower(nome));

create trigger trg_clientes_updated_at
  before update on public.clientes
  for each row execute function public.set_updated_at();

-- ============================================================
-- 9. Agendamentos (com snapshots e trava anti-double-booking)
-- ============================================================
create table public.agendamentos (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete restrict,
  barbeiro_id uuid not null,
  cliente_id uuid not null,
  servico_id uuid,
  servico_nome_snapshot text not null,
  preco_servico_centavos integer not null check (preco_servico_centavos >= 0),
  duracao_min integer not null check (duracao_min between 5 and 480),
  inicio timestamptz not null,
  fim timestamptz not null,
  periodo tstzrange generated always as (tstzrange(inicio, fim, '[)')) stored,
  status text not null default 'agendado' check (
    status in ('agendado', 'concluido', 'falta', 'cancelado')
  ),
  canal_agendamento text not null default 'link_publico' check (
    canal_agendamento in ('link_publico', 'manual_painel')
  ),
  origem_cliente text not null default 'nao_informada' check (
    origem_cliente in ('instagram', 'google', 'ads', 'porta', 'indicacao', 'nao_informada')
  ),
  forma_pagamento text check (
    forma_pagamento is null
    or forma_pagamento in ('pix', 'cartao_credito', 'cartao_debito', 'dinheiro', 'outro')
  ),
  comissao_servico_pct_snapshot numeric(5,2) check (
    comissao_servico_pct_snapshot is null
    or comissao_servico_pct_snapshot between 0 and 100
  ),
  comissao_extra_pct_snapshot numeric(5,2) check (
    comissao_extra_pct_snapshot is null
    or comissao_extra_pct_snapshot between 0 and 100
  ),
  comissao_servico_centavos integer not null default 0 check (comissao_servico_centavos >= 0),
  valor_extras_centavos integer not null default 0 check (valor_extras_centavos >= 0),
  comissao_extras_centavos integer not null default 0 check (comissao_extras_centavos >= 0),
  valor_total_centavos integer not null default 0 check (valor_total_centavos >= 0),
  comissao_total_centavos integer not null default 0 check (comissao_total_centavos >= 0),
  cancelado_por text check (cancelado_por is null or cancelado_por in ('cliente', 'barbeiro', 'dono')),
  cancelado_em timestamptz,
  motivo_cancelamento text,
  falta_marcada_em timestamptz,
  concluido_em timestamptz,
  concluido_por_perfil_id uuid references public.perfis(id) on delete set null,
  token_cancelamento_hash text unique,
  observacoes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, barbearia_id),
  foreign key (barbeiro_id, barbearia_id) references public.barbeiros(id, barbearia_id) on delete restrict,
  foreign key (cliente_id, barbearia_id) references public.clientes(id, barbearia_id) on delete restrict,
  foreign key (servico_id, barbearia_id) references public.servicos(id, barbearia_id) on delete restrict,
  constraint chk_agendamento_intervalo check (inicio < fim),
  constraint chk_agendamento_concluido check (
    status <> 'concluido' or (forma_pagamento is not null and concluido_em is not null)
  ),
  constraint sem_conflito_horario_barbeiro exclude using gist (
    barbeiro_id with =,
    periodo with &&
  ) where (status in ('agendado', 'concluido'))
);

create index idx_agendamentos_barbearia_inicio on public.agendamentos (barbearia_id, inicio);
create index idx_agendamentos_barbeiro_inicio on public.agendamentos (barbearia_id, barbeiro_id, inicio);
create index idx_agendamentos_cliente_status on public.agendamentos (barbearia_id, cliente_id, status, inicio desc);

create trigger trg_agendamentos_updated_at
  before update on public.agendamentos
  for each row execute function public.set_updated_at();

-- ============================================================
-- 10. Extras / Produtos lançados no atendimento
-- ============================================================
create table public.agendamento_extras (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete restrict,
  agendamento_id uuid not null,
  barbeiro_id uuid not null,
  servico_id uuid,
  descricao text not null check (char_length(trim(descricao)) >= 2),
  valor_centavos integer not null check (valor_centavos > 0),
  comissao_pct_snapshot numeric(5,2) not null check (comissao_pct_snapshot between 0 and 100),
  comissao_centavos integer not null check (comissao_centavos >= 0),
  registrado_por_perfil_id uuid not null references public.perfis(id) on delete restrict,
  registrado_em timestamptz not null default now(),
  foreign key (agendamento_id, barbearia_id) references public.agendamentos(id, barbearia_id) on delete cascade,
  foreign key (barbeiro_id, barbearia_id) references public.barbeiros(id, barbearia_id) on delete restrict,
  foreign key (servico_id, barbearia_id) references public.servicos(id, barbearia_id) on delete restrict
);

create index idx_extras_agendamento on public.agendamento_extras (agendamento_id);
create index idx_extras_barbearia_barbeiro on public.agendamento_extras (barbearia_id, barbeiro_id, registrado_em);

-- ============================================================
-- 11. Eventos de auditoria (append-only)
-- ============================================================
create table public.agendamento_eventos (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete restrict,
  agendamento_id uuid not null,
  tipo text not null check (
    tipo in ('criado', 'concluido', 'falta', 'cancelado', 'extra_adicionado', 'extra_removido', 'editado', 'reaberto')
  ),
  ator_tipo text not null check (ator_tipo in ('cliente', 'barbeiro', 'dono', 'sistema')),
  ator_perfil_id uuid references public.perfis(id) on delete set null,
  detalhes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (agendamento_id, barbearia_id) references public.agendamentos(id, barbearia_id) on delete cascade
);

create index idx_eventos_agendamento on public.agendamento_eventos (agendamento_id, created_at desc);

-- ============================================================
-- 12. Fechamentos semanais de comissão
-- ============================================================
create table public.fechamentos_comissao (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete restrict,
  barbeiro_id uuid not null,
  periodo_inicio date not null,
  periodo_fim date not null,
  qtd_atendimentos integer not null default 0 check (qtd_atendimentos >= 0),
  total_servicos_centavos integer not null default 0 check (total_servicos_centavos >= 0),
  total_extras_centavos integer not null default 0 check (total_extras_centavos >= 0),
  comissao_servicos_centavos integer not null default 0 check (comissao_servicos_centavos >= 0),
  comissao_extras_centavos integer not null default 0 check (comissao_extras_centavos >= 0),
  comissao_total_centavos integer not null default 0 check (comissao_total_centavos >= 0),
  status text not null default 'fechado' check (status in ('fechado', 'pago')),
  fechado_por_perfil_id uuid references public.perfis(id) on delete set null,
  fechado_em timestamptz not null default now(),
  pago_em timestamptz,
  observacoes text,
  unique (barbearia_id, barbeiro_id, periodo_inicio, periodo_fim),
  foreign key (barbeiro_id, barbearia_id) references public.barbeiros(id, barbearia_id) on delete restrict,
  constraint chk_fechamento_periodo check (periodo_inicio <= periodo_fim)
);

create index idx_fechamentos_barbearia_periodo on public.fechamentos_comissao (barbearia_id, periodo_inicio desc);
