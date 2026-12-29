-- Trimu — Migration 0022 (Prompt 9 — Onda 2):
--   - B8: Duração customizada por (barbeiro_id, servico_id) + flag sobreposto_permitido (somente encaixe interno confirmado)
--   - C2: Tabela barbeiro_servicos (habilitar/desabilitar serviços por barbeiro)
--   - C3: Rodízio justo no "Qualquer disponível" (modo_rodizio, ordem_fila_rodizio, ultima_atribuicao_rodizio_em)
--   - C4/C8: Remarcar pelo link público (RPC remarcar_agendamento_por_token) com prazo de cancelamento + S9
--   - C6: Múltiplos serviços no mesmo agendamento (servicos_ids_json)
-- Execute no SQL Editor do Supabase após 0021_prompt8_metas_e_capa.sql.

-- ============================================================
-- 1) B8 + C2: Vínculo barbeiro_servicos (habilitado + duração customizada)
-- ============================================================
create table if not exists public.barbeiro_servicos (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  barbeiro_id uuid not null references public.barbeiros(id) on delete cascade,
  servico_id uuid not null references public.servicos(id) on delete cascade,
  habilitado boolean not null default true,
  duracao_min_custom integer check (
    duracao_min_custom is null or (duracao_min_custom >= 5 and duracao_min_custom <= 480)
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_barbeiro_servico unique (barbeiro_id, servico_id)
);

create index if not exists idx_barbeiro_servicos_barbearia
  on public.barbeiro_servicos (barbearia_id, barbeiro_id);

drop trigger if exists trg_barbeiro_servicos_updated_at on public.barbeiro_servicos;
create trigger trg_barbeiro_servicos_updated_at
  before update on public.barbeiro_servicos
  for each row execute function public.set_updated_at();

alter table public.barbeiro_servicos enable row level security;

revoke all on table public.barbeiro_servicos from anon, public;
grant select, insert, update, delete on table public.barbeiro_servicos to authenticated;
grant all privileges on table public.barbeiro_servicos to service_role;

drop policy if exists barbeiro_servicos_select_membros on public.barbeiro_servicos;
create policy barbeiro_servicos_select_membros on public.barbeiro_servicos
  for select to authenticated
  using (barbearia_id = public.meu_barbearia_id());

drop policy if exists barbeiro_servicos_write_dono on public.barbeiro_servicos;
create policy barbeiro_servicos_write_dono on public.barbeiro_servicos
  for all to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono())
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

-- ============================================================
-- 2) B8: Permitir encaixe sobreposto SOMENTE interno (público nunca usa true!)
--    C6: Múltiplos serviços no mesmo agendamento
-- ============================================================
alter table public.agendamentos
  add column if not exists sobreposto_permitido boolean not null default false,
  add column if not exists servicos_ids_json jsonb not null default '[]'::jsonb;

alter table public.agendamentos
  drop constraint if exists sem_conflito_horario_barbeiro;

alter table public.agendamentos
  add constraint sem_conflito_horario_barbeiro exclude using gist (
    barbeiro_id with =,
    periodo with &&
  ) where (status in ('agendado', 'concluido') and not sobreposto_permitido);

-- ============================================================
-- 3) C3: Rodízio justo no "Qualquer disponível"
-- ============================================================
alter table public.barbeiros
  add column if not exists ordem_fila_rodizio integer not null default 0,
  add column if not exists ultima_atribuicao_rodizio_em timestamptz;

alter table public.configuracoes_barbearia
  add column if not exists modo_rodizio text not null default 'menos_atendimentos'
    check (modo_rodizio in ('menos_atendimentos', 'fila_ordem'));

-- ============================================================
-- 4) C4 + C8: RPC para remarcar pelo link público (token aleatório)
--    Respeita S9 (anti-double-booking), grava remarcado_em + evento + audit_logs
-- ============================================================
create or replace function public.remarcar_agendamento_por_token(
  p_slug text,
  p_token_hash text,
  p_novo_inicio timestamptz,
  p_novo_barbeiro_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ag record;
  v_barb_id uuid;
  v_novo_fim timestamptz;
  v_barb_nome text;
  v_prazo_horas integer := 0;
begin
  select a.*, b.fuso_horario
    into v_ag
  from public.agendamentos a
  join public.barbearias b on b.id = a.barbearia_id
  where b.slug = lower(p_slug)
    and a.token_cancelamento_hash = p_token_hash;

  if not found then
    raise exception 'AGENDAMENTO_NAO_ENCONTRADO';
  end if;

  if v_ag.status <> 'agendado' then
    raise exception 'AGENDAMENTO_JA_ENCERRADO';
  end if;

  select coalesce(prazo_cancelamento_horas, 0)
    into v_prazo_horas
  from public.configuracoes_barbearia
  where barbearia_id = v_ag.barbearia_id;

  if v_prazo_horas > 0 and v_ag.inicio <= (now() + make_interval(hours => v_prazo_horas)) then
    raise exception 'FORA_DO_PRAZO';
  end if;

  v_barb_id := coalesce(p_novo_barbeiro_id, v_ag.barbeiro_id);
  select coalesce(apelido, nome) into v_barb_nome
  from public.barbeiros
  where id = v_barb_id
    and barbearia_id = v_ag.barbearia_id
    and ativo = true;

  if not found then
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
    barbearia_id, agendamento_id, tipo, ator_tipo, detalhes
  ) values (
    v_ag.barbearia_id,
    v_ag.id,
    'remarcado',
    'cliente',
    jsonb_build_object(
      'inicio_anterior', v_ag.inicio,
      'inicio_novo', p_novo_inicio,
      'barbeiro_anterior_id', v_ag.barbeiro_id,
      'barbeiro_novo_id', v_barb_id
    )
  );

  insert into public.audit_logs (
    barbearia_id, usuario_id, usuario_nome_snapshot, entidade, entidade_id, acao, antes, depois, motivo
  ) values (
    v_ag.barbearia_id,
    null,
    'Cliente (link público)',
    'agendamentos',
    v_ag.id,
    'remarcado',
    jsonb_build_object('inicio', v_ag.inicio, 'fim', v_ag.fim, 'barbeiro_id', v_ag.barbeiro_id),
    jsonb_build_object('inicio', p_novo_inicio, 'fim', v_novo_fim, 'barbeiro_id', v_barb_id),
    'Remarcado pelo cliente via link privado'
  );

  return jsonb_build_object(
    'ok', true,
    'id', v_ag.id,
    'inicio', p_novo_inicio,
    'fim', v_novo_fim,
    'barbeiro_id', v_barb_id,
    'barbeiro_nome', v_barb_nome
  );
end;
$$;

revoke execute on function public.remarcar_agendamento_por_token(text, text, timestamptz, uuid) from anon, public;
grant execute on function public.remarcar_agendamento_por_token(text, text, timestamptz, uuid) to service_role;
