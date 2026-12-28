-- Trimu — Migration 0002: Funções auxiliares e Row Level Security (RLS)
-- Isolamento estrito multi-barbearia por barbearia_id e separação dono vs barbeiro.

-- ============================================================
-- Funções auxiliares de contexto (SECURITY DEFINER + search_path vazio)
-- ============================================================
create or replace function public.meu_barbearia_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.barbearia_id
  from public.perfis p
  where p.id = auth.uid()
    and p.ativo = true
  limit 1;
$$;

create or replace function public.meu_papel()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.papel
  from public.perfis p
  where p.id = auth.uid()
    and p.ativo = true
  limit 1;
$$;

create or replace function public.sou_dono()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.meu_papel() = 'dono', false);
$$;

create or replace function public.meu_barbeiro_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.id
  from public.barbeiros b
  join public.perfis p on p.id = b.perfil_id
  where b.perfil_id = auth.uid()
    and b.ativo = true
    and p.ativo = true
  limit 1;
$$;

revoke execute on function public.meu_barbearia_id() from anon, public;
revoke execute on function public.meu_papel() from anon, public;
revoke execute on function public.sou_dono() from anon, public;
revoke execute on function public.meu_barbeiro_id() from anon, public;

grant execute on function public.meu_barbearia_id() to authenticated, service_role;
grant execute on function public.meu_papel() to authenticated, service_role;
grant execute on function public.sou_dono() to authenticated, service_role;
grant execute on function public.meu_barbeiro_id() to authenticated, service_role;

-- ============================================================
-- Habilita RLS em todas as tabelas
-- ============================================================
alter table public.barbearias enable row level security;
alter table public.perfis enable row level security;
alter table public.barbeiros enable row level security;
alter table public.servicos enable row level security;
alter table public.horarios_barbearia enable row level security;
alter table public.horarios_barbeiro enable row level security;
alter table public.bloqueios_agenda enable row level security;
alter table public.clientes enable row level security;
alter table public.agendamentos enable row level security;
alter table public.agendamento_extras enable row level security;
alter table public.agendamento_eventos enable row level security;
alter table public.fechamentos_comissao enable row level security;

-- Bloqueio explícito de anon em todas as tabelas (acesso público só via rotas server / RPCs na Etapa 2)
-- e permissões explícitas para authenticated (protegido por RLS) e service_role (backend admin).
revoke all on all tables in schema public from anon;
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all privileges on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- ============================================================
-- Políticas: barbearias
-- ============================================================
create policy barbearias_select_membros on public.barbearias
  for select to authenticated
  using (id = public.meu_barbearia_id());

create policy barbearias_update_dono on public.barbearias
  for update to authenticated
  using (id = public.meu_barbearia_id() and public.sou_dono())
  with check (id = public.meu_barbearia_id() and public.sou_dono());

-- ============================================================
-- Políticas: perfis
-- Usuário comum lê somente o próprio perfil; dono lê perfis da própria barbearia.
-- Alterações de papel/barbearia_id são feitas apenas via backend (service_role).
-- ============================================================
create policy perfis_select_proprio_ou_dono on public.perfis
  for select to authenticated
  using (
    id = auth.uid()
    or (barbearia_id = public.meu_barbearia_id() and public.sou_dono())
  );

create policy perfis_update_dono_equipe on public.perfis
  for update to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono())
  with check (
    barbearia_id = public.meu_barbearia_id()
    and public.sou_dono()
  );

-- ============================================================
-- Políticas: barbeiros
-- Dono vê/gerencia toda a equipe; barbeiro vê apenas o próprio registro.
-- ============================================================
create policy barbeiros_select_escopo on public.barbeiros
  for select to authenticated
  using (
    barbearia_id = public.meu_barbearia_id()
    and (public.sou_dono() or perfil_id = auth.uid())
  );

create policy barbeiros_insert_dono on public.barbeiros
  for insert to authenticated
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

create policy barbeiros_update_dono on public.barbeiros
  for update to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono())
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

-- ============================================================
-- Políticas: servicos
-- Todos os membros da barbearia podem ler; só o dono gerencia.
-- ============================================================
create policy servicos_select_membros on public.servicos
  for select to authenticated
  using (barbearia_id = public.meu_barbearia_id());

create policy servicos_insert_dono on public.servicos
  for insert to authenticated
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

create policy servicos_update_dono on public.servicos
  for update to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono())
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

-- ============================================================
-- Políticas: horarios_barbearia
-- ============================================================
create policy horarios_barbearia_select_membros on public.horarios_barbearia
  for select to authenticated
  using (barbearia_id = public.meu_barbearia_id());

create policy horarios_barbearia_write_dono on public.horarios_barbearia
  for all to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono())
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

-- ============================================================
-- Políticas: horarios_barbeiro
-- ============================================================
create policy horarios_barbeiro_select_escopo on public.horarios_barbeiro
  for select to authenticated
  using (
    barbearia_id = public.meu_barbearia_id()
    and (public.sou_dono() or barbeiro_id = public.meu_barbeiro_id())
  );

create policy horarios_barbeiro_write_dono on public.horarios_barbeiro
  for all to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono())
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

-- ============================================================
-- Políticas: bloqueios_agenda
-- ============================================================
create policy bloqueios_select_escopo on public.bloqueios_agenda
  for select to authenticated
  using (
    barbearia_id = public.meu_barbearia_id()
    and (public.sou_dono() or barbeiro_id is null or barbeiro_id = public.meu_barbeiro_id())
  );

create policy bloqueios_insert_dono_ou_proprio on public.bloqueios_agenda
  for insert to authenticated
  with check (
    barbearia_id = public.meu_barbearia_id()
    and (public.sou_dono() or barbeiro_id = public.meu_barbeiro_id())
  );

create policy bloqueios_update_dono_ou_proprio on public.bloqueios_agenda
  for update to authenticated
  using (
    barbearia_id = public.meu_barbearia_id()
    and (public.sou_dono() or barbeiro_id = public.meu_barbeiro_id())
  )
  with check (
    barbearia_id = public.meu_barbearia_id()
    and (public.sou_dono() or barbeiro_id = public.meu_barbeiro_id())
  );

create policy bloqueios_delete_dono_ou_proprio on public.bloqueios_agenda
  for delete to authenticated
  using (
    barbearia_id = public.meu_barbearia_id()
    and (public.sou_dono() or barbeiro_id = public.meu_barbeiro_id())
  );

-- ============================================================
-- Políticas: clientes
-- Barbeiro pode consultar/cadastrar clientes da loja para encaixe manual;
-- somente dono atualiza dados cadastrais gerais (ou via RPC).
-- ============================================================
create policy clientes_select_membros on public.clientes
  for select to authenticated
  using (barbearia_id = public.meu_barbearia_id());

create policy clientes_insert_membros on public.clientes
  for insert to authenticated
  with check (barbearia_id = public.meu_barbearia_id());

create policy clientes_update_dono on public.clientes
  for update to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono())
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

-- ============================================================
-- Políticas: agendamentos
-- Leitura isolada por barbearia e barbeiro. Mutações críticas passam pelas RPCs da Etapa 2/3.
-- ============================================================
create policy agendamentos_select_escopo on public.agendamentos
  for select to authenticated
  using (
    barbearia_id = public.meu_barbearia_id()
    and (public.sou_dono() or barbeiro_id = public.meu_barbeiro_id())
  );

create policy agendamentos_insert_dono on public.agendamentos
  for insert to authenticated
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

create policy agendamentos_update_dono on public.agendamentos
  for update to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono())
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

-- ============================================================
-- Políticas: agendamento_extras
-- ============================================================
create policy extras_select_escopo on public.agendamento_extras
  for select to authenticated
  using (
    barbearia_id = public.meu_barbearia_id()
    and (public.sou_dono() or barbeiro_id = public.meu_barbeiro_id())
  );

-- ============================================================
-- Políticas: agendamento_eventos
-- ============================================================
create policy eventos_select_escopo on public.agendamento_eventos
  for select to authenticated
  using (
    barbearia_id = public.meu_barbearia_id()
    and (
      public.sou_dono()
      or exists (
        select 1
        from public.agendamentos a
        where a.id = agendamento_eventos.agendamento_id
          and a.barbearia_id = public.meu_barbearia_id()
          and a.barbeiro_id = public.meu_barbeiro_id()
      )
    )
  );

-- ============================================================
-- Políticas: fechamentos_comissao
-- ============================================================
create policy fechamentos_select_escopo on public.fechamentos_comissao
  for select to authenticated
  using (
    barbearia_id = public.meu_barbearia_id()
    and (public.sou_dono() or barbeiro_id = public.meu_barbeiro_id())
  );

create policy fechamentos_write_dono on public.fechamentos_comissao
  for all to authenticated
  using (barbearia_id = public.meu_barbearia_id() and public.sou_dono())
  with check (barbearia_id = public.meu_barbearia_id() and public.sou_dono());

-- ============================================================
-- Helper de criação de horários padrão (usado no cadastro de nova barbearia)
-- ============================================================
create or replace function public.inicializar_horarios_barbearia(p_barbearia_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Seg a Sex: 09:00–20:00 (almoço 12:00–13:00 opcional desligado)
  -- Sáb: 09:00–18:00
  -- Dom: fechado
  insert into public.horarios_barbearia (barbearia_id, dia_semana, aberto, hora_abertura, hora_fechamento)
  values
    (p_barbearia_id, 0, false, null, null),
    (p_barbearia_id, 1, true, '09:00', '20:00'),
    (p_barbearia_id, 2, true, '09:00', '20:00'),
    (p_barbearia_id, 3, true, '09:00', '20:00'),
    (p_barbearia_id, 4, true, '09:00', '20:00'),
    (p_barbearia_id, 5, true, '09:00', '20:00'),
    (p_barbearia_id, 6, true, '09:00', '18:00')
  on conflict (barbearia_id, dia_semana) do nothing;
end;
$$;

create or replace function public.inicializar_horarios_barbeiro(p_barbearia_id uuid, p_barbeiro_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.horarios_barbeiro (
    barbearia_id, barbeiro_id, dia_semana, trabalha, hora_inicio, hora_fim, almoco_inicio, almoco_fim
  )
  select
    p_barbearia_id,
    p_barbeiro_id,
    hb.dia_semana,
    hb.aberto,
    hb.hora_abertura,
    hb.hora_fechamento,
    case when hb.aberto then '12:00'::time else null end,
    case when hb.aberto then '13:00'::time else null end
  from public.horarios_barbearia hb
  where hb.barbearia_id = p_barbearia_id
  on conflict (barbeiro_id, dia_semana) do nothing;
end;
$$;

revoke execute on function public.inicializar_horarios_barbearia(uuid) from anon, public, authenticated;
revoke execute on function public.inicializar_horarios_barbeiro(uuid, uuid) from anon, public, authenticated;
grant execute on function public.inicializar_horarios_barbearia(uuid) to service_role;
grant execute on function public.inicializar_horarios_barbeiro(uuid, uuid) to service_role;

-- Trigger: ao criar novo perfil como dono via cadastro, nada impede; mas impede troca indevida de papel/barbearia_id por authenticated
create or replace function public.proteger_campos_perfil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() = 'authenticated' then
    if new.barbearia_id <> old.barbearia_id or new.papel <> old.papel or new.id <> old.id then
      raise exception 'Não é permitido alterar papel ou barbearia do perfil diretamente.';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_perfis_proteger_campos
  before update on public.perfis
  for each row execute function public.proteger_campos_perfil();
