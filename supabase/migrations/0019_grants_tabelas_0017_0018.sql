-- Trimu — Migration 0019: Permissões explícitas (GRANTs) para as tabelas das migrations 0017 e 0018
-- Necessário pois o projeto Supabase não concede privilégios padrão em tabelas novas de public.
-- O isolamento entre barbearias e entre dono/barbeiro continua 100% garantido pelas policies RLS existentes.

-- Tabelas da 0017 (Estoque, Pagamento Dividido e Fechamento de Caixa)
revoke all on table public.movimentacoes_estoque from anon, public;
grant select, insert on table public.movimentacoes_estoque to authenticated;
grant all privileges on table public.movimentacoes_estoque to service_role;

revoke all on table public.pagamentos_comanda from anon, public;
grant select on table public.pagamentos_comanda to authenticated;
grant all privileges on table public.pagamentos_comanda to service_role;

revoke all on table public.fechamentos_caixa from anon, public;
grant select, insert, update, delete on table public.fechamentos_caixa to authenticated;
grant all privileges on table public.fechamentos_caixa to service_role;

-- Tabelas da 0018 (Clube de Assinatura)
revoke all on table public.planos_clube from anon, public;
grant select, insert, update, delete on table public.planos_clube to authenticated;
grant all privileges on table public.planos_clube to service_role;

revoke all on table public.assinaturas_clube from anon, public;
grant select, insert, update, delete on table public.assinaturas_clube to authenticated;
grant all privileges on table public.assinaturas_clube to service_role;

revoke all on table public.visitas_clube from anon, public;
grant select, insert, update, delete on table public.visitas_clube to authenticated;
grant all privileges on table public.visitas_clube to service_role;
