-- Migration 0026: Índices compostos para acelerar Agenda, Hoje, Painel, Comissões e Notificações
-- 100% aditiva e segura (não altera dados nem regras de RLS).

CREATE INDEX IF NOT EXISTS idx_agendamentos_barb_status_inicio
  ON public.agendamentos (barbearia_id, status, inicio);

CREATE INDEX IF NOT EXISTS idx_agendamentos_barb_barbeiro_inicio
  ON public.agendamentos (barbearia_id, barbeiro_id, inicio);

CREATE INDEX IF NOT EXISTS idx_agendamentos_barb_cliente_status
  ON public.agendamentos (barbearia_id, cliente_id, status);

CREATE INDEX IF NOT EXISTS idx_bloqueios_barb_inicio_fim
  ON public.bloqueios_agenda (barbearia_id, inicio, fim);

CREATE INDEX IF NOT EXISTS idx_notificacoes_barb_lida_created
  ON public.notificacoes (barbearia_id, lida, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_excecoes_barb_data
  ON public.excecoes_calendario (barbearia_id, data);
