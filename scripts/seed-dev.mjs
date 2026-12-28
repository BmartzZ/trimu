/**
 * Script idempotente para popular contas de teste no Supabase Dev (Opção A).
 * Cria:
 *  - Barbearia Piloto (dono apenas gestão + 4 barbeiros com % de comissão)
 *  - Barbearia Teste 2 (dono separado para testar isolamento RLS multi-barbearia)
 *
 * Uso:
 *   npm.cmd run seed:dev
 * (Lê as variáveis de .env.local automaticamente.)
 */

import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) {
    console.error("Erro: arquivo .env.local não encontrado na raiz do projeto.");
    process.exit(1);
  }
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    const val = line.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey || url.includes("SEU-PROJETO")) {
  console.error("Erro: preencha NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env.local.");
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const SENHA_PADRAO = "Trimu@2026";

async function findOrCreateAuthUser(email, nome, password) {
  const { data: listData, error: listError } = await supabase.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  if (listError) throw listError;

  const existing = listData.users.find(
    (u) => u.email?.toLowerCase() === email.toLowerCase()
  );
  if (existing) return existing;

  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { nome },
  });
  if (error) throw error;
  return data.user;
}

async function ensureBarbearia({ nome, slug, telefone, endereco }) {
  const { data: existing } = await supabase
    .from("barbearias")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  let barbearia = existing;
  if (!barbearia) {
    const { data, error } = await supabase
      .from("barbearias")
      .insert({
        nome,
        slug,
        telefone_whatsapp: telefone,
        endereco,
        intervalo_grade_min: 30,
        dias_cliente_sumido: 30,
      })
      .select("*")
      .single();
    if (error) throw error;
    barbearia = data;
  }

  await supabase.rpc("inicializar_horarios_barbearia", {
    p_barbearia_id: barbearia.id,
  });

  return barbearia;
}

async function ensurePerfil(userId, barbeariaId, nome, email, papel) {
  const { error } = await supabase.from("perfis").upsert(
    {
      id: userId,
      barbearia_id: barbeariaId,
      nome,
      email,
      papel,
      ativo: true,
    },
    { onConflict: "id" }
  );
  if (error) throw error;
}

async function ensureServicosPiloto(barbeariaId) {
  const itens = [
    {
      nome: "Corte degradê / social",
      descricao: "Corte completo com acabamento na navalha.",
      duracao_min: 40,
      preco_centavos: 5000,
      tipo: "servico",
      disponivel_online: true,
      ordem: 1,
    },
    {
      nome: "Barba completa",
      descricao: "Toalha quente, alinhamento e finalização.",
      duracao_min: 30,
      preco_centavos: 4000,
      tipo: "servico",
      disponivel_online: true,
      ordem: 2,
    },
    {
      nome: "Corte + Barba",
      descricao: "Combo completo de corte e barba.",
      duracao_min: 60,
      preco_centavos: 8000,
      tipo: "servico",
      disponivel_online: true,
      ordem: 3,
    },
    {
      nome: "Pezinho / Acabamento",
      descricao: "Manutenção rápida na máquina e navalha.",
      duracao_min: 15,
      preco_centavos: 2500,
      tipo: "servico",
      disponivel_online: true,
      ordem: 4,
    },
    {
      nome: "Sobrancelha",
      descricao: "Design rápido na navalha.",
      duracao_min: 10,
      preco_centavos: 2000,
      tipo: "extra_produto",
      disponivel_online: false,
      ordem: 5,
    },
    {
      nome: "Pomada modeladora",
      descricao: "Finalizador efeito matte 120g.",
      duracao_min: 0,
      preco_centavos: 4500,
      tipo: "extra_produto",
      disponivel_online: false,
      ordem: 6,
    },
    {
      nome: "Óleo para barba",
      descricao: "Hidratação e brilho leve.",
      duracao_min: 0,
      preco_centavos: 3800,
      tipo: "extra_produto",
      disponivel_online: false,
      ordem: 7,
    },
  ];

  const { data: existentes } = await supabase
    .from("servicos")
    .select("nome")
    .eq("barbearia_id", barbeariaId);

  const nomesExistentes = new Set((existentes ?? []).map((s) => s.nome));
  const novos = itens
    .filter((i) => !nomesExistentes.has(i.nome))
    .map((i) => ({ ...i, barbearia_id: barbeariaId }));

  if (novos.length > 0) {
    const { error } = await supabase.from("servicos").insert(novos);
    if (error) throw error;
  }
}

async function run() {
  console.log("Populando ambiente dev do Trimu...");

  // 1) Barbearia Piloto (dono SOMENTE gestão — sem registro na tabela barbeiros)
  const piloto = await ensureBarbearia({
    nome: "Barbearia Piloto Trimu",
    slug: "barbearia-piloto",
    telefone: "11999990001",
    endereco: "Rua Exemplo, 123 — Centro",
  });

  await ensureServicosPiloto(piloto.id);

  const donoPiloto = await findOrCreateAuthUser(
    "dono@piloto.trimu.dev",
    "Carlos Gestor (Piloto)",
    SENHA_PADRAO
  );
  await ensurePerfil(
    donoPiloto.id,
    piloto.id,
    "Carlos Gestor (Piloto)",
    "dono@piloto.trimu.dev",
    "dono"
  );

  // 4 barbeiros da piloto (2 com % extra própria, 2 herdando % de serviço)
  const equipe = [
    {
      nome: "Rafael Souza",
      apelido: "Rafa",
      email: "rafael@piloto.trimu.dev",
      cor: "#B45309",
      comissao_servico_pct: 50,
      comissao_extra_pct: 20,
      ordem: 1,
    },
    {
      nome: "Lucas Mendes",
      apelido: "Luquinhas",
      email: "lucas@piloto.trimu.dev",
      cor: "#1D4ED8",
      comissao_servico_pct: 50,
      comissao_extra_pct: 25,
      ordem: 2,
    },
    {
      nome: "Matheus Oliveira",
      apelido: "Matheus",
      email: "matheus@piloto.trimu.dev",
      cor: "#047857",
      comissao_servico_pct: 45,
      comissao_extra_pct: null,
      ordem: 3,
    },
    {
      nome: "Diego Ferreira",
      apelido: "Diego",
      email: "diego@piloto.trimu.dev",
      cor: "#6D28D9",
      comissao_servico_pct: 45,
      comissao_extra_pct: null,
      ordem: 4,
    },
  ];

  for (const b of equipe) {
    const authUser = await findOrCreateAuthUser(b.email, b.nome, SENHA_PADRAO);
    await ensurePerfil(authUser.id, piloto.id, b.nome, b.email, "barbeiro");

    const { data: existingBarbeiro } = await supabase
      .from("barbeiros")
      .select("id")
      .eq("perfil_id", authUser.id)
      .maybeSingle();

    let barbeiroId = existingBarbeiro?.id;
    if (!barbeiroId) {
      const { data: inserted, error } = await supabase
        .from("barbeiros")
        .insert({
          barbearia_id: piloto.id,
          perfil_id: authUser.id,
          nome: b.nome,
          apelido: b.apelido,
          cor_agenda: b.cor,
          comissao_servico_pct: b.comissao_servico_pct,
          comissao_extra_pct: b.comissao_extra_pct,
          aceita_agendamento_online: true,
          ordem: b.ordem,
          ativo: true,
        })
        .select("id")
        .single();
      if (error) throw error;
      barbeiroId = inserted.id;
    }

    await supabase.rpc("inicializar_horarios_barbeiro", {
      p_barbearia_id: piloto.id,
      p_barbeiro_id: barbeiroId,
    });
  }

  // 2) Barbearia Teste 2 (para validar isolamento RLS entre tenants)
  const loja2 = await ensureBarbearia({
    nome: "Barbearia Teste 2",
    slug: "barbearia-teste-2",
    telefone: "11999990002",
    endereco: "Av. Secundária, 456",
  });
  await ensureServicosPiloto(loja2.id);

  const donoLoja2 = await findOrCreateAuthUser(
    "dono@loja2.trimu.dev",
    "Marcos Dono (Loja 2)",
    SENHA_PADRAO
  );
  await ensurePerfil(
    donoLoja2.id,
    loja2.id,
    "Marcos Dono (Loja 2)",
    "dono@loja2.trimu.dev",
    "dono"
  );

  console.log("\nSeed concluído com sucesso!\n");
  console.log("Senha padrão de todas as contas de teste:", SENHA_PADRAO);
  console.log("---------------------------------------------------------");
  console.log("PILOTO — Dono (somente gestão):  dono@piloto.trimu.dev");
  console.log("PILOTO — Barbeiro 1 (50% / 20%): rafael@piloto.trimu.dev");
  console.log("PILOTO — Barbeiro 2 (50% / 25%): lucas@piloto.trimu.dev");
  console.log("PILOTO — Barbeiro 3 (45% / igual): matheus@piloto.trimu.dev");
  console.log("PILOTO — Barbeiro 4 (45% / igual): diego@piloto.trimu.dev");
  console.log("LOJA 2 — Dono (teste RLS):       dono@loja2.trimu.dev");
  console.log("---------------------------------------------------------");
}

run().catch((err) => {
  console.error("Falha no seed:", err.message || err);
  process.exit(1);
});
