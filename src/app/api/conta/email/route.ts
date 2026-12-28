import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const changeEmailSchema = z.object({
  novoEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email("Informe um e-mail válido."),
  senhaAtual: z.string().min(1, "Informe sua senha atual para confirmar."),
});

/**
 * POST /api/conta/email
 * Permite ao próprio usuário (Dono ou Barbeiro) alterar o e-mail de login.
 * Exige a senha atual para evitar tomada de conta em sessões abertas.
 */
export async function POST(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = changeEmailSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Verifique os dados." },
      { status: 400 }
    );
  }

  const { novoEmail, senhaAtual } = parsed.data;
  if (novoEmail === ctx.email.trim().toLowerCase()) {
    return NextResponse.json(
      { error: "O novo e-mail precisa ser diferente do e-mail atual." },
      { status: 400 }
    );
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnon) {
    return NextResponse.json(
      { error: "Configuração do Supabase indisponível." },
      { status: 500 }
    );
  }

  // Valida a senha atual sem sobrescrever os cookies de sessão do navegador
  const verifyClient = createSupabaseClient(supabaseUrl, supabaseAnon, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: verifyErr } = await verifyClient.auth.signInWithPassword({
    email: ctx.email,
    password: senhaAtual,
  });

  if (verifyErr) {
    return NextResponse.json(
      { error: "Senha atual incorreta. Confira e tente novamente." },
      { status: 403 }
    );
  }

  const admin = createAdminClient();
  const { error: authErr } = await admin.auth.admin.updateUserById(ctx.userId, {
    email: novoEmail,
    email_confirm: true,
  });

  if (authErr) {
    const msg = authErr.message.toLowerCase();
    if (
      msg.includes("already") ||
      msg.includes("exists") ||
      msg.includes("registered") ||
      msg.includes("duplicate")
    ) {
      return NextResponse.json(
        { error: "Este e-mail já está em uso por outra conta." },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "Não foi possível alterar o e-mail agora. Tente novamente." },
      { status: 500 }
    );
  }

  const { error: perfilErr } = await admin
    .from("perfis")
    .update({ email: novoEmail })
    .eq("id", ctx.userId);

  if (perfilErr) {
    // Reverte no Auth para nunca deixar dessincronizado
    await admin.auth.admin.updateUserById(ctx.userId, {
      email: ctx.email,
      email_confirm: true,
    });
    return NextResponse.json(
      { error: "Não foi possível sincronizar o novo e-mail no perfil." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, email: novoEmail });
}
