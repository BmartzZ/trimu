import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/server";
import { normalizePhoneBR } from "@/lib/phone";
import { cadastroSchema } from "@/lib/validation/schemas";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const rl = checkRateLimit({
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

  const { nomeDono, email, password, nomeBarbearia, slug, telefoneWhatsapp } =
    parsed.data;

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

    const { data: barbearia, error: barbError } = await admin
      .from("barbearias")
      .insert({
        nome: nomeBarbearia,
        slug,
        telefone_whatsapp: telefoneNorm,
      })
      .select("id, nome, slug")
      .single();

    if (barbError || !barbearia) {
      throw new Error(barbError?.message ?? "Erro ao criar barbearia.");
    }

    barbeariaId = barbearia.id;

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

    const { error: horariosError } = await admin.rpc(
      "inicializar_horarios_barbearia",
      { p_barbearia_id: barbearia.id }
    );

    if (horariosError) {
      throw new Error(horariosError.message);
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
