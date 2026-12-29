/**
 * Teste automatizado de isolamento RLS (S3) e trava anti-double-booking GiST (S9).
 *
 * Requisitos:
 *  - Arquivo .env.local preenchido na raiz do projeto.
 *  - Migration 0013_fase2_fundacoes.sql executada no Supabase.
 *
 * Uso: node scripts/test-rls-e-s9.mjs
 * Segurança: NÃO imprime chaves; remove TODOS os registros temporários no finally.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const envPath = path.resolve(process.cwd(), ".env.local");
if (!fs.existsSync(envPath)) {
  console.error("❌ .env.local não encontrado na raiz.");
  process.exit(1);
}

const env = {};
for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, "").trim();
}

const url = env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.error("❌ Variáveis Supabase ausentes no .env.local.");
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const anon = createClient(url, anonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const stamp = Date.now();
const cleanup = {
  users: [],
  barbearias: [],
};

async function createTempUser(email, password, barbeariaId, nome, papel) {
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !created.user) throw new Error(`createUser(${email}): ${error?.message}`);
  cleanup.users.push(created.user.id);

  const { error: pErr } = await admin.from("perfis").insert({
    id: created.user.id,
    barbearia_id: barbeariaId,
    nome,
    email,
    papel,
    ativo: true,
  });
  if (pErr) throw new Error(`insert perfil(${email}): ${pErr.message}`);

  return created.user.id;
}

async function loginAs(email, password) {
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`signIn(${email}): ${error.message}`);
  return client;
}

try {
  console.log("🧪 Criando duas barbearias temporárias isoladas (A e B)...");

  // 1) Barbearia A e B (testa também RPC criar_barbearia_completa!)
  const { data: barbAId, error: rpcAErr } = await admin.rpc(
    "criar_barbearia_completa",
    {
      p_nome: `RLS Teste A ${stamp}`,
      p_slug: `rls-teste-a-${stamp}`,
    }
  );
  if (rpcAErr || !barbAId) {
    throw new Error(
      `Falhou criar_barbearia_completa (rode a migration 0013_fase2_fundacoes.sql!): ${rpcAErr?.message}`
    );
  }
  cleanup.barbearias.push(barbAId);

  const { data: barbBId, error: rpcBErr } = await admin.rpc(
    "criar_barbearia_completa",
    {
      p_nome: `RLS Teste B ${stamp}`,
      p_slug: `rls-teste-b-${stamp}`,
    }
  );
  if (rpcBErr || !barbBId) throw new Error(`RPC B: ${rpcBErr?.message}`);
  cleanup.barbearias.push(barbBId);

  // Confere que configuracoes_barbearia foi criada automaticamente com defaults seguros
  const { data: cfgBCheck } = await admin
    .from("configuracoes_barbearia")
    .select("clube_ativo, compartilhar_faturamento, imposto_percentual")
    .eq("barbearia_id", barbBId)
    .single();
  assert.equal(cfgBCheck.clube_ativo, false);
  assert.equal(cfgBCheck.compartilhar_faturamento, false);
  assert.equal(Number(cfgBCheck.imposto_percentual), 0);

  const pwd = `Tmp#${stamp}!`;
  const emailDonoA = `dono-a-${stamp}@rls.trimu.test`;
  const emailBarbA1 = `barb-a1-${stamp}@rls.trimu.test`;
  const emailBarbA2 = `barb-a2-${stamp}@rls.trimu.test`;

  await createTempUser(emailDonoA, pwd, barbAId, "Dono A", "dono");
  const barbA1UserId = await createTempUser(emailBarbA1, pwd, barbAId, "Barb A1", "barbeiro");
  const barbA2UserId = await createTempUser(emailBarbA2, pwd, barbAId, "Barb A2", "barbeiro");

  // Cria barbeiros, serviços, clientes e exceções em A e B
  const [{ data: bA1 }, { data: bA2 }, { data: srvA }, { data: cliA }, { data: bB }, { data: srvB }, { data: cliB }] =
    await Promise.all([
      admin.from("barbeiros").insert({ barbearia_id: barbAId, perfil_id: barbA1UserId, nome: "Barb A1", cor_agenda: "#3e5c8a", comissao_servico_pct: 50 }).select("id").single(),
      admin.from("barbeiros").insert({ barbearia_id: barbAId, perfil_id: barbA2UserId, nome: "Barb A2", cor_agenda: "#8c6b3a", comissao_servico_pct: 50 }).select("id").single(),
      admin.from("servicos").insert({ barbearia_id: barbAId, nome: "Corte degrade", duracao_min: 30, preco_centavos: 5000, tipo: "servico", categoria_padrao: "corte" }).select("id").single(),
      admin.from("clientes").insert({ barbearia_id: barbAId, nome: "Cliente A", telefone_whatsapp: "(11) 90000-0001", telefone_normalizado: "5511900000001" }).select("id").single(),
      admin.from("barbeiros").insert({ barbearia_id: barbBId, nome: "Barb B", cor_agenda: "#3a6b5c", comissao_servico_pct: 50 }).select("id").single(),
      admin.from("servicos").insert({ barbearia_id: barbBId, nome: "Barba completa", duracao_min: 30, preco_centavos: 4000, tipo: "servico", categoria_padrao: "barba" }).select("id").single(),
      admin.from("clientes").insert({ barbearia_id: barbBId, nome: "Cliente B", telefone_whatsapp: "(11) 90000-0002", telefone_normalizado: "5511900000002" }).select("id").single(),
    ]);

  const { data: excB } = await admin
    .from("excecoes_calendario")
    .insert({ barbearia_id: barbBId, data: "2027-01-01", tipo: "fechado", motivo: "Ano Novo B" })
    .select("id")
    .single();

  // S9: cria agendamento em A1 e testa colisão CONCORRENTE no mesmo horário
  const slotStart = "2027-02-10T14:00:00.000Z";
  const slotEnd = "2027-02-10T14:30:00.000Z";
  const agBase = {
    barbearia_id: barbAId,
    barbeiro_id: bA1.id,
    cliente_id: cliA.id,
    servico_id: srvA.id,
    servico_nome_snapshot: "Corte degrade",
    preco_servico_centavos: 5000,
    duracao_min: 30,
    inicio: slotStart,
    fim: slotEnd,
    status: "agendado",
    valor_tabela: 50.0,
    valor_pago: 50.0,
  };

  console.log("🔒 Testando S9 (anti-double-booking concorrente via GiST)...");
  const [r1, r2] = await Promise.all([
    admin.from("agendamentos").insert(agBase).select("id"),
    admin.from("agendamentos").insert(agBase).select("id"),
  ]);
  const successes = [r1, r2].filter((r) => !r.error);
  const errors = [r1, r2].filter((r) => r.error);
  assert.equal(successes.length, 1, "Exatamente 1 agendamento concorrente deve vencer");
  assert.equal(errors.length, 1, "O segundo agendamento deve falhar no Postgres");
  assert.equal(errors[0].error.code, "23P01", `Esperava 23P01, recebeu ${errors[0].error.code}`);

  // Cria também 1 agendamento em A2 (para testar barbeiro A1 não ver A2) e 1 em B
  await Promise.all([
    admin.from("agendamentos").insert({
      ...agBase,
      barbeiro_id: bA2.id,
      inicio: "2027-02-10T15:00:00.000Z",
      fim: "2027-02-10T15:30:00.000Z",
    }),
    admin.from("agendamentos").insert({
      barbearia_id: barbBId,
      barbeiro_id: bB.id,
      cliente_id: cliB.id,
      servico_id: srvB.id,
      servico_nome_snapshot: "Barba completa",
      preco_servico_centavos: 4000,
      duracao_min: 30,
      inicio: "2027-02-10T15:00:00.000Z",
      fim: "2027-02-10T15:30:00.000Z",
      status: "agendado",
      valor_tabela: 40.0,
      valor_pago: 40.0,
    }),
  ]);

  // 2) Testes S3 — Dono A vs Barbearia B
  console.log("🛡️  Testando S3 (Dono A isolado da Barbearia B)...");
  const donoAClient = await loginAs(emailDonoA, pwd);

  for (const tbl of ["audit_logs", "excecoes_calendario", "configuracoes_barbearia", "agendamentos", "barbeiros", "clientes"]) {
    const { data } = await donoAClient.from(tbl).select("*").eq("barbearia_id", barbBId);
    assert.equal(data?.length ?? 0, 0, `Dono A NÃO deveria ler ${tbl} da Barbearia B`);
  }

  const { data: updExcB } = await donoAClient
    .from("excecoes_calendario")
    .update({ motivo: "INVASAO" })
    .eq("id", excB.id)
    .select("id");
  assert.equal(updExcB?.length ?? 0, 0, "Dono A NÃO deveria alterar exceção de B");

  const { data: updCfgB } = await donoAClient
    .from("configuracoes_barbearia")
    .update({ compartilhar_faturamento: true })
    .eq("barbearia_id", barbBId)
    .select("barbearia_id");
  assert.equal(updCfgB?.length ?? 0, 0, "Dono A NÃO deveria alterar config de B");

  // Dono A NÃO pode apagar audit_logs da própria barbearia (append-only)
  const { error: delAuditErr, data: delAuditData } = await donoAClient
    .from("audit_logs")
    .delete()
    .eq("barbearia_id", barbAId)
    .select("id");
  assert.ok(delAuditErr || (delAuditData?.length ?? 0) === 0, "audit_logs deve ser append-only");

  // 3) Testes S3 — Barbeiro A1 não vê A2 nem configuracoes_barbearia nem audit_logs
  console.log("🛡️  Testando S3 (Barbeiro A1 isolado de A2, config e audit_logs)...");
  const barbA1Client = await loginAs(emailBarbA1, pwd);

  const { data: a1Ags } = await barbA1Client.from("agendamentos").select("barbeiro_id");
  assert.ok((a1Ags ?? []).length >= 1, "Barb A1 deve ver os próprios agendamentos");
  assert.ok(
    (a1Ags ?? []).every((a) => a.barbeiro_id === bA1.id),
    "Barb A1 NÃO deveria ver agendamentos de Barb A2"
  );

  const { data: a1Cfg } = await barbA1Client.from("configuracoes_barbearia").select("*");
  assert.equal(a1Cfg?.length ?? 0, 0, "Barbeiro NÃO deveria ler configuracoes_barbearia");

  const { data: a1Audit } = await barbA1Client.from("audit_logs").select("*");
  assert.equal(a1Audit?.length ?? 0, 0, "Barbeiro NÃO deveria ler audit_logs");

  // 4) Testes S3 — anon bloqueado nas tabelas privadas
  console.log("🛡️  Testando S3 (usuário anônimo bloqueado)...");
  for (const tbl of ["audit_logs", "excecoes_calendario", "configuracoes_barbearia", "agendamentos", "clientes", "barbearias"]) {
    const { data, error } = await anon.from(tbl).select("*").limit(1);
    assert.ok(error || (data?.length ?? 0) === 0, `anon NÃO deveria ler ${tbl}`);
  }

  console.log("✅ TODOS os testes S3 (RLS) e S9 (anti-double-booking) passaram!");
} finally {
  console.log("🧹 Removendo dados temporários de teste...");
  for (const bId of cleanup.barbearias) {
    await admin.from("agendamentos").delete().eq("barbearia_id", bId);
    await admin.from("clientes").delete().eq("barbearia_id", bId);
    await admin.from("servicos").delete().eq("barbearia_id", bId);
    await admin.from("horarios_barbeiro").delete().eq("barbearia_id", bId);
    await admin.from("horarios_barbearia").delete().eq("barbearia_id", bId);
    await admin.from("barbeiros").delete().eq("barbearia_id", bId);
    await admin.from("perfis").delete().eq("barbearia_id", bId);
    await admin.from("barbearias").delete().eq("id", bId);
  }
  for (const uId of cleanup.users) {
    await admin.auth.admin.deleteUser(uId);
  }
  console.log("🧹 Limpeza concluída.");
}
