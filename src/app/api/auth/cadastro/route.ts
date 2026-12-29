import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/server";
import { normalizePhoneBR } from "@/lib/phone";
import { cadastroSchema } from "@/lib/validation/schemas";
import { checkRateLimitPersistent, getClientIp } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const rl = await checkRateLimitPersistent({
    key: `cadastro:${getClientIp(request)}`,
    max: 5,
    windowMs: 10 * 60_000,
  });
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Muitas tentativas de cadastro. Aguarde alguns minutos." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Configure as variáveis do Supabase no arquivo .env.local antes de cadastrar." },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corpo da requisição inválido." }, { status: 400 });
  }

  const parsed = cadastroSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const {
    nomeDono,
    email,
    password,
    nomeBarbearia,
    slug,
    telefoneWhatsapp,
    compartilharFaturamento,
  } = parsed.data;

  const admin = createAdminClient();

  // Verifica disponibilidade do slug antes de criar o usuário
  const { data: slugExistente } = await admin
    .from("barbearias")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();

  if (slugExistente) {
    return NextResponse.json(
      { error: "Este endereço (slug) já está em uso por outra barbearia." },
      { status: 409 }
    );
  }

  const { data: authCreated, error: authError } = await admin.auth.admin.createUser({
    email: email.toLowerCase(),
    password,
    email_confirm: true,
    user_metadata: { nome: nomeDono },
  });

  if (authError || !authCreated.user) {
    const msg = authError?.message?.toLowerCase().includes("already")
      ? "Este e-mail já está cadastrado. Tente fazer login."
      : authError?.message ?? "Não foi possível criar sua conta.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  const userId = authCreated.user.id;
  let barbeariaId: string | null = null;

  try {
    const telefoneNorm = telefoneWhatsapp ? normalizePhoneBR(telefoneWhatsapp) : null;

    // Usa a RPC transacional criar_barbearia_completa (migration 0013)
    const { data: rpcId, error: rpcError } = await admin.rpc(
      "criar_barbearia_completa",
      {
        p_nome: nomeBarbearia,
        p_slug: slug,
        p_telefone_whatsapp: telefoneNorm,
      }
    );

    if (rpcError || !rpcId) {
      throw new Error(rpcError?.message ?? "Erro ao criar barbearia.");
    }

    barbeariaId = rpcId as string;
    const barbearia = {
      id: barbeariaId,
      nome: nomeBarbearia,
      slug,
    };

    const { error: perfilError } = await admin.from("perfis").insert({
      id: userId,
      barbearia_id: barbearia.id,
      nome: nomeDono,
      email: email.toLowerCase(),
      papel: "dono",
      ativo: true,
    });

    if (perfilError) {
      throw new Error(perfilError.message);
    }

    // Por padrão compartilhar_faturamento já é false no banco; só atualiza se marcado explicitamente.
    if (compartilharFaturamento === true) {
      const { error: privError } = await admin
        .from("configuracoes_barbearia")
        .update({
          compartilhar_faturamento: true,
          compartilhar_faturamento_updated_at: new Date().toISOString(),
          compartilhar_faturamento_updated_by: userId,
        })
        .eq("barbearia_id", barbearia.id);

      if (privError) {
        throw new Error(privError.message);
      }

      await admin.from("audit_logs").insert({
        barbearia_id: barbearia.id,
        usuario_id: userId,
        entidade: "configuracoes_barbearia",
        entidade_id: barbearia.id,
        acao: "privacidade_alterada",
        antes: { compartilhar_faturamento: false },
        depois: { compartilhar_faturamento: true },
        motivo: "Opt-in explícito no cadastro inicial",
      });
    }

    return NextResponse.json({ ok: true, barbearia }, { status: 201 });
  } catch (err) {
    // Rollback manual para não deixar contas/barbearias órfãs
    if (barbeariaId) {
      await admin.from("perfis").delete().eq("id", userId);
      await admin.from("barbearias").delete().eq("id", barbeariaId);
    }
    await admin.auth.admin.deleteUser(userId);

    const message =
      err instanceof Error ? err.message : "Erro interno ao finalizar cadastro.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
