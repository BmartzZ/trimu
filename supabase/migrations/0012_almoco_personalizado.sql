-- Trimu — Migration 0012: Almoço personalizado por barbearia e por barbeiro
-- 1) Corrige inicializar_horarios_barbeiro() para copiar o intervalo de almoço real da barbearia
--    (NULL por padrão, nada de 12:00–13:00 fixo!).
-- 2) Limpa registros antigos de horários de barbeiro que ainda tinham 12:00–13:00 herdado
--    quando a barbearia não possui intervalo de almoço configurado naquele dia.
-- Idempotente: pode ser executada mais de uma vez.

create or replace function public.inicializar_horarios_barbeiro(
  p_barbearia_id uuid,
  p_barbeiro_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.horarios_barbeiro (
    barbearia_id,
    barbeiro_id,
    dia_semana,
    trabalha,
    hora_inicio,
    hora_fim,
    almoco_inicio,
    almoco_fim
  )
  select
    p_barbearia_id,
    p_barbeiro_id,
    hb.dia_semana,
    hb.aberto,
    hb.hora_abertura,
    hb.hora_fechamento,
    case when hb.aberto then hb.intervalo_inicio else null end,
    case when hb.aberto then hb.intervalo_fim else null end
  from public.horarios_barbearia hb
  where hb.barbearia_id = p_barbearia_id
  on conflict (barbeiro_id, dia_semana) do nothing;
end;
$$;

revoke execute on function public.inicializar_horarios_barbeiro(uuid, uuid) from anon, public, authenticated;
grant execute on function public.inicializar_horarios_barbeiro(uuid, uuid) to service_role;

-- Limpa o 12:00–13:00 padrão antigo onde a barbearia não ativou intervalo de almoço
update public.horarios_barbeiro hb
set almoco_inicio = null,
    almoco_fim = null
from public.horarios_barbearia l
where l.barbearia_id = hb.barbearia_id
  and l.dia_semana = hb.dia_semana
  and l.intervalo_inicio is null
  and l.intervalo_fim is null
  and hb.almoco_inicio = '12:00'::time
  and hb.almoco_fim = '13:00'::time;
