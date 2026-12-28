-- Trimu — Migration 0003: Suporte a pausa opcional de janta (almoço + janta)
-- Execute no SQL Editor do Supabase (projeto dev e futuramente produção).

alter table public.horarios_barbearia
  add column if not exists janta_inicio time,
  add column if not exists janta_fim time;

alter table public.horarios_barbearia
  drop constraint if exists chk_horarios_barbearia_janta;

alter table public.horarios_barbearia
  add constraint chk_horarios_barbearia_janta check (
    (aberto = false and janta_inicio is null and janta_fim is null)
    or (
      aberto = true
      and (
        (janta_inicio is null and janta_fim is null)
        or (
          janta_inicio is not null
          and janta_fim is not null
          and janta_inicio > hora_abertura
          and janta_fim < hora_fechamento
          and janta_inicio < janta_fim
          and (
            intervalo_inicio is null
            or intervalo_fim is null
            or janta_fim <= intervalo_inicio
            or janta_inicio >= intervalo_fim
          )
        )
      )
    )
  );

alter table public.horarios_barbeiro
  add column if not exists janta_inicio time,
  add column if not exists janta_fim time;

alter table public.horarios_barbeiro
  drop constraint if exists chk_horarios_barbeiro_janta;

alter table public.horarios_barbeiro
  add constraint chk_horarios_barbeiro_janta check (
    (trabalha = false and janta_inicio is null and janta_fim is null)
    or (
      trabalha = true
      and (
        (janta_inicio is null and janta_fim is null)
        or (
          janta_inicio is not null
          and janta_fim is not null
          and janta_inicio > hora_inicio
          and janta_fim < hora_fim
          and janta_inicio < janta_fim
          and (
            almoco_inicio is null
            or almoco_fim is null
            or janta_fim <= almoco_inicio
            or janta_inicio >= almoco_fim
          )
        )
      )
    )
  );
