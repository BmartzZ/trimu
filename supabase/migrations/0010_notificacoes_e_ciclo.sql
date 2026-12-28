-- Trimu — Migration 0010: Sistema de notificações + ciclo de pagamento (semanal/mensal)
-- Execute no SQL Editor do Supabase (após 0001–0009).

-- ============================================================
-- 1) Ciclo de fechamento de pagamentos na barbearia (semanal ou mensal)
-- ============================================================
alter table public.barbearias
  add column if not exists ciclo_pagamento text not null default 'semanal';

alter table public.barbearias
  drop constraint if exists barbearias_ciclo_pagamento_check;

alter table public.barbearias
  add constraint barbearias_ciclo_pagamento_check
  check (ciclo_pagamento in ('semanal', 'mensal'));

-- ============================================================
-- 2) Tabela de notificações (por usuário, isolada por barbearia via RLS)
-- ============================================================
create table if not exists public.notificacoes (
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null references public.barbearias(id) on delete cascade,
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  tipo text not null check (tipo in ('novo_agendamento', 'cancelamento', 'lembrete_comissao')),
  area text not null check (area in ('agenda', 'comissoes')),
  titulo text not null,
  mensagem text not null,
  href text not null,
  agendamento_id uuid references public.agendamentos(id) on delete set null,
  dedupe_key text,
  lida boolean not null default false,
  lida_em timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notificacoes_perfil_lida
  on public.notificacoes (perfil_id, lida, created_at desc);

create unique index if not exists idx_notificacoes_dedupe
  on public.notificacoes (perfil_id, dedupe_key)
  where dedupe_key is not null;

alter table public.notificacoes enable row level security;

revoke all on table public.notificacoes from anon;
grant select, update on table public.notificacoes to authenticated;
grant all privileges on table public.notificacoes to service_role;

drop policy if exists notificacoes_select_proprio on public.notificacoes;
create policy notificacoes_select_proprio on public.notificacoes
  for select to authenticated
  using (
    barbearia_id = public.meu_barbearia_id()
    and perfil_id = auth.uid()
  );

drop policy if exists notificacoes_update_proprio on public.notificacoes;
create policy notificacoes_update_proprio on public.notificacoes
  for update to authenticated
  using (
    barbearia_id = public.meu_barbearia_id()
    and perfil_id = auth.uid()
  )
  with check (
    barbearia_id = public.meu_barbearia_id()
    and perfil_id = auth.uid()
  );

-- ============================================================
-- 3) Triggers automáticos: novo agendamento e cancelamento
--    Funcionam tanto pelo link público quanto pelo painel interno.
-- ============================================================
create or replace function public.notificar_evento_agendamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fuso text;
  v_cliente_nome text;
  v_barbeiro_nome text;
  v_barbeiro_perfil_id uuid;
  v_data_iso text;
  v_data_br text;
  v_hora text;
  v_ator uuid;
  v_tipo text;
  v_titulo text;
  v_mensagem text;
  v_href text;
  v_dedupe_prefix text;
  v_dest record;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'agendado' then
      return new;
    end if;
    v_tipo := 'novo_agendamento';
  elsif tg_op = 'UPDATE' then
    if not (old.status <> 'cancelado' and new.status = 'cancelado') then
      return new;
    end if;
    v_tipo := 'cancelamento';
  else
    return new;
  end if;

  select coalesce(fuso_horario, 'America/Sao_Paulo')
    into v_fuso
  from public.barbearias
  where id = new.barbearia_id;

  select coalesce(nome, 'Cliente')
    into v_cliente_nome
  from public.clientes
  where id = new.cliente_id;

  select coalesce(apelido, nome, 'Barbeiro'), perfil_id
    into v_barbeiro_nome, v_barbeiro_perfil_id
  from public.barbeiros
  where id = new.barbeiro_id;

  v_data_iso := to_char(new.inicio at time zone v_fuso, 'YYYY-MM-DD');
  v_data_br  := to_char(new.inicio at time zone v_fuso, 'DD/MM');
  v_hora     := to_char(new.inicio at time zone v_fuso, 'HH24:MI');
  v_ator     := auth.uid();

  if v_tipo = 'novo_agendamento' then
    v_titulo := 'Novo agendamento';
    v_mensagem := format(
      '%s agendou %s com %s para %s às %s.',
      v_cliente_nome,
      new.servico_nome_snapshot,
      v_barbeiro_nome,
      v_data_br,
      v_hora
    );
    v_href := '/app/agenda?data=' || v_data_iso;
    v_dedupe_prefix := 'ag_novo:' || new.id::text;
  else
    v_titulo := 'Agendamento cancelado';
    v_mensagem := format(
      '%s (%s com %s) em %s às %s foi cancelado%s.',
      v_cliente_nome,
      new.servico_nome_snapshot,
      v_barbeiro_nome,
      v_data_br,
      v_hora,
      case
        when new.cancelado_por = 'cliente' then ' pelo cliente'
        when new.cancelado_por = 'barbeiro' then ' pelo barbeiro'
        when new.cancelado_por = 'dono' then ' pelo dono'
        else ''
      end
    );
    v_href := '/app/agenda?data=' || v_data_iso || '&cancelados=1';
    v_dedupe_prefix := 'ag_canc:' || new.id::text;
  end if;

  -- Envia para donos ativos + barbeiro responsável (exceto quem executou ação manual)
  for v_dest in
    select distinct p.id
    from public.perfis p
    where p.barbearia_id = new.barbearia_id
      and p.ativo = true
      and (
        p.papel = 'dono'
        or (v_barbeiro_perfil_id is not null and p.id = v_barbeiro_perfil_id)
      )
      and (
        -- Se veio do cliente (link público ou cancelamento por token), notifica todos
        (v_tipo = 'novo_agendamento' and new.canal_agendamento = 'link_publico')
        or (v_tipo = 'cancelamento' and coalesce(new.cancelado_por, 'cliente') = 'cliente')
        -- Se foi ação manual, não notifica quem acabou de executar
        or v_ator is null
        or p.id <> v_ator
      )
  loop
    insert into public.notificacoes (
      barbearia_id,
      perfil_id,
      tipo,
      area,
      titulo,
      mensagem,
      href,
      agendamento_id,
      dedupe_key
    )
    values (
      new.barbearia_id,
      v_dest.id,
      v_tipo,
      'agenda',
      v_titulo,
      v_mensagem,
      v_href,
      new.id,
      v_dedupe_prefix
    )
    on conflict do nothing;
  end loop;

  return new;
end;
$$;

drop trigger if exists trg_notificar_agendamento_insert on public.agendamentos;
create trigger trg_notificar_agendamento_insert
  after insert on public.agendamentos
  for each row execute function public.notificar_evento_agendamento();

drop trigger if exists trg_notificar_agendamento_cancel on public.agendamentos;
create trigger trg_notificar_agendamento_cancel
  after update of status on public.agendamentos
  for each row execute function public.notificar_evento_agendamento();
