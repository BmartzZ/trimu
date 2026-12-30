-- Trimmu — Migration 0025 (Prompt 11 — Onda 3: Site de Vendas Etapa 1):
--   - Tabela public.leads_site (leads do formulário "Começar teste grátis" / "Falar com o nosso time")
--   - Tabela public.site_eventos (eventos anônimos de conversão: viu_video, usou_calculadora, clicou_teste)
--   - Tabela public.configuracoes_site (preços dinâmicos, textos e flags de aprovação VOSS/B4 editáveis)
--   - Tabela public.avaliacoes_site (estrutura pronta p/ Prompt 20 — carrossel fica oculto com <3 aprovadas)
-- Execute no SQL Editor do Supabase após 0024_galeria_etapa1.sql.

-- ============================================================
-- 1) leads_site
-- ============================================================
create table if not exists public.leads_site (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  barbearia text not null,
  whatsapp text not null,
  email text not null,
  qtd_barbeiros integer not null default 1 check (qtd_barbeiros >= 1 and qtd_barbeiros <= 500),
  tipo_contato text not null default 'teste_gratis'
    check (tipo_contato in ('teste_gratis', 'personalizado')),
  origem_utm jsonb not null default '{}'::jsonb,
  variante_ab text not null default 'A',
  status text not null default 'novo'
    check (status in ('novo', 'contatado', 'piloto', 'assinante', 'arquivado')),
  autorizado_contato boolean not null default false,
  concluiu_cadastro boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_leads_site_created on public.leads_site (created_at desc);

alter table public.leads_site enable row level security;
revoke all on table public.leads_site from anon, public, authenticated;
grant all privileges on table public.leads_site to service_role;

-- ============================================================
-- 2) site_eventos (conversão sem dados pessoais)
-- ============================================================
create table if not exists public.site_eventos (
  id uuid primary key default gen_random_uuid(),
  evento text not null,
  variante_ab text not null default 'A',
  origem_utm jsonb not null default '{}'::jsonb,
  dados jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_site_eventos_created on public.site_eventos (created_at desc);

alter table public.site_eventos enable row level security;
revoke all on table public.site_eventos from anon, public, authenticated;
grant all privileges on table public.site_eventos to service_role;

-- ============================================================
-- 3) configuracoes_site (valores editáveis — segue PDF de Marca da Jéssica)
-- ============================================================
create table if not exists public.configuracoes_site (
  id text primary key default 'default',
  precos_json jsonb not null default '[
    {"ate": 1, "label": "Autônomo", "preco": 50},
    {"ate": 2, "label": "2 pessoas", "preco": 85},
    {"ate": 5, "label": "3 a 5 pessoas", "preco": 145}
  ]'::jsonb,
  preco_acima_texto text not null default 'Sob consulta',
  acompanhamento_preco_mensal numeric(10,2) not null default 347.00,
  mostrar_nome_piloto boolean not null default false,
  nome_piloto text not null default 'VOSS Barber Lounge',
  mostrar_resultado_piloto boolean not null default false,
  resultado_piloto_texto text,
  hero_foto_url text,
  hero_video_url text,
  hero_video_legenda_url text,
  texto_migracao text not null default 'A gente ajuda você a trazer seus clientes. Importe sua lista com conferência antes de salvar e faça a transição da agenda em cerca de uma semana, sem parar de atender.',
  whatsapp_suporte text,
  horario_atendimento text not null default 'Seg a Sex, das 09h às 18h',
  horario_inicio_hora integer not null default 9,
  horario_fim_hora integer not null default 18,
  updated_at timestamptz not null default now()
);

insert into public.configuracoes_site (id)
values ('default')
on conflict (id) do nothing;

alter table public.configuracoes_site enable row level security;
revoke all on table public.configuracoes_site from anon, public, authenticated;
grant select on table public.configuracoes_site to anon, authenticated;
grant all privileges on table public.configuracoes_site to service_role;

drop policy if exists configuracoes_site_read_public on public.configuracoes_site;
create policy configuracoes_site_read_public on public.configuracoes_site
  for select to public
  using (true);

-- ============================================================
-- 4) avaliacoes_site (preparado p/ Prompt 20 — só exibe com >= 3 aprovadas)
-- ============================================================
create table if not exists public.avaliacoes_site (
  id uuid primary key default gen_random_uuid(),
  nome_exibicao text not null,
  barbearia_nome text not null,
  estrelas integer not null default 5 check (estrelas >= 1 and estrelas <= 5),
  comentario text not null,
  aprovada boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.avaliacoes_site enable row level security;
revoke all on table public.avaliacoes_site from anon, public, authenticated;
grant select on table public.avaliacoes_site to anon, authenticated;
grant all privileges on table public.avaliacoes_site to service_role;

drop policy if exists avaliacoes_site_read_aprovadas on public.avaliacoes_site;
create policy avaliacoes_site_read_aprovadas on public.avaliacoes_site
  for select to public
  using (aprovada = true);
