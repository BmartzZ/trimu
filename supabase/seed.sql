-- Trimu — Seed de desenvolvimento (barbearia piloto + 2a loja para teste de isolamento RLS)
-- ATENÇÃO:
-- 1) Este script NÃO é aplicado em produção.
-- 2) Ele cria apenas dados de barbearia, horários e serviços (sem inserir senhas em auth.users).
--    Para criar os logins de teste (1 dono gestão + 4 barbeiros na Piloto e 1 dono na Loja 2),
--    use o fluxo real do app:
--      - /cadastro para criar a Barbearia Piloto (dono apenas gestão) e a Barbearia Teste 2
--      - /app/config/barbeiros para criar os 4 barbeiros com login e % de comissão
--    OU rode o script Node `scripts/seed-dev.mjs` após configurar `.env.local`!

-- Barbearia Piloto (idempotente)
insert into public.barbearias (nome, slug, telefone_whatsapp, endereco, intervalo_grade_min, dias_cliente_sumido)
values (
  'Barbearia Piloto Trimu',
  'barbearia-piloto',
  '11999990001',
  'Rua Exemplo, 123 — Centro',
  30,
  30
)
on conflict (slug) do nothing;

-- Horários padrão da piloto
select public.inicializar_horarios_barbearia(id)
from public.barbearias
where slug = 'barbearia-piloto';

-- Serviços e extras rápidos da piloto (idempotente por nome)
insert into public.servicos (barbearia_id, nome, descricao, duracao_min, preco_centavos, tipo, disponivel_online, ordem)
select b.id, s.nome, s.descricao, s.duracao_min, s.preco_centavos, s.tipo, s.disponivel_online, s.ordem
from public.barbearias b
cross join (values
  ('Corte degradê / social', 'Corte completo com acabamento na navalha.', 40, 5000, 'servico', true, 1),
  ('Barba completa', 'Toalha quente, alinhamento e finalização.', 30, 4000, 'servico', true, 2),
  ('Corte + Barba', 'Combo completo de corte e barba.', 60, 8000, 'servico', true, 3),
  ('Pezinho / Acabamento', 'Manutenção rápida na máquina e navalha.', 15, 2500, 'servico', true, 4),
  ('Sobrancelha', 'Design rápido na navalha ou pinça.', 10, 2000, 'extra_produto', false, 5),
  ('Pomada modeladora', 'Finalizador efeito matte 120g.', 0, 4500, 'extra_produto', false, 6),
  ('Óleo para barba', 'Hidratação e brilho leve.', 0, 3800, 'extra_produto', false, 7)
) as s(nome, descricao, duracao_min, preco_centavos, tipo, disponivel_online, ordem)
where b.slug = 'barbearia-piloto'
  and not exists (
    select 1 from public.servicos existing
    where existing.barbearia_id = b.id and existing.nome = s.nome
  );
