import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient as createEphemeralClient } from "@supabase/supabase-js";
import { getSessionContext } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashPin, isValidPinFormat, PIN_MAX_TENTATIVAS } from "@/lib/security/pin";
import { getPinBloqueioMin } from "@/lib/security/pin-server";
import { checkRateLimitPersistent, getClientIp } from "@/lib/rate-limit";

const setPinSchema = z.object({
  pin: z.string().trim().regex(/^\d{4}$/, "O PIN deve ter exatamente 4 números."),
  confirmarPin: z.string().trim(),
  senhaAtual: z.string().min(1, "Informe sua senha atual para confirmar."),
});

export async function GET() {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  const admin = createAdminClient();
  const [{ data: row, error }, bloqueioMin] = await Promise.all([
    admin
      .from("admin_pins")
      .select("perfil_id, tentativas_erradas, bloqueado_ate, updated_at")
      .eq("perfil_id", ctx.userId)
      .eq("barbearia_id", ctx.barbearia.id)
      .maybeSingle(),
    getPinBloqueioMin(ctx.barbearia.id),
  ]);

  if (error) {
    if (error.code === "42P01" || (error.message ?? "").includes("admin_pins")) {
      return NextResponse.json({
        configurado: false,
        migrationPendente: true,
        bloqueadoAte: null,
        tentativasRestantes: PIN_MAX_TENTATIVAS,
        bloqueioMin,
      });
    }
    return NextResponse.json({ error: "Erro ao consultar PIN." }, { status: 500 });
  }

  const lockMs = row?.bloqueado_ate ? new Date(row.bloqueado_ate).getTime() : 0;
  const bloqueado = Boolean(lockMs && lockMs > Date.now());
  const tentativas = bloqueado ? PIN_MAX_TENTATIVAS : (row?.tentativas_erradas ?? 0);

  return NextResponse.json({
    configurado: Boolean(row),
    migrationPendente: false,
    bloqueadoAte: bloqueado ? row?.bloqueado_ate : null,
    tentativasRestantes: Math.max(0, PIN_MAX_TENTATIVAS - tentativas),
    bloqueioMin,
    updatedAt: row?.updated_at ?? null,
  });
}

export async function POST(request: Request) {
  const rl = await checkRateLimitPersistent({
    key: `pin:${getClientIp(request)}`,
    max: 10,
    windowMs: 10 * 60_000,
  });
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Muitas tentativas de PIN. Aguarde alguns minutos." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (ctx.perfil.papel !== "dono") {
    return NextResponse.json({ error: "Acesso restrito ao dono." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = setPinSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  if (!isValidPinFormat(parsed.data.pin) || parsed.data.pin !== parsed.data.confirmarPin) {
    return NextResponse.json(
      { error: "Os dois campos do PIN devem ser iguais e ter 4 números." },
      { status: 400 }
    );
  }

  // Reautentica a senha atual em cliente efêmero (não mexe nos cookies da sessão)
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return NextResponse.json({ error: "Configuração do Supabase ausente." }, { status: 500 });
  }
  const ephemeral = createEphemeralClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: authErr } = await ephemeral.auth.signInWithPassword({
    email: ctx.email,
    password: parsed.data.senhaAtual,
  });
  if (authErr) {
    return NextResponse.json(
      { error: "Senha atual incorreta." },
      { status: 403 }
    );
  }

  const admin = createAdminClient();
  const pinHash = hashPin(parsed.data.pin);
  const nowIso = new Date().toISOString();

  const { error } = await admin.from("admin_pins").upsert(
    {
      perfil_id: ctx.userId,
      barbearia_id: ctx.barbearia.id,
      pin_hash: pinHash,
      tentativas_erradas: 0,
      bloqueado_ate: null,
      updated_at: nowIso,
    },
    { onConflict: "perfil_id" }
  );

  if (error) {
    if (error.code === "42P01" || (error.message ?? "").includes("admin_pins")) {
      return NextResponse.json(
        { error: "Execute a migration 0016_prompt5_seguranca_taxas.sql no SQL Editor do Supabase." },
        { status: 500 }
      );
    }
    return NextResponse.json({ error: "Não foi possível salvar o PIN." }, { status: 500 });
  }

  // Audita a configuração/troca sem NUNCA gravar o PIN ou hash
  await admin.from("audit_logs").insert({
    barbearia_id: ctx.barbearia.id,
    usuario_id: ctx.userId,
    entidade: "admin_pins",
    entidade_id: ctx.userId,
    acao: "pin_atualizado",
    depois: { updated_at: nowIso },
    motivo: "PIN de 4 dígitos cadastrado/alterado pelo dono",
  });

  return NextResponse.json({ ok: true, configurado: true, updatedAt: nowIso });
}
