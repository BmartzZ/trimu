import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatPhoneBR, onlyDigits } from "@/lib/phone";

const updateContaSchema = z.object({
  nome: z
    .string()
    .trim()
    .min(2, "O nome precisa ter pelo menos 2 caracteres.")
    .max(80, "Use no máximo 80 caracteres no nome."),
  telefone_whatsapp: z
    .string()
    .trim()
    .max(25)
    .optional()
    .nullable(),
});

function isMissingColumnError(err: { code?: string; message?: string } | null) {
  if (!err) return false;
  const msg = (err.message ?? "").toLowerCase();
  return (
    err.code === "42703" ||
    err.code === "PGRST204" ||
    msg.includes("telefone_whatsapp") ||
    msg.includes("avatar_url")
  );
}

/**
 * GET /api/conta
 * Retorna somente os dados da própria conta do usuário autenticado.
 */
export async function GET() {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  return NextResponse.json({
    id: ctx.userId,
    nome: ctx.perfil.nome,
    email: ctx.email,
    papel: ctx.perfil.papel,
    avatar_url: ctx.perfil.avatar_url ?? ctx.barbeiro?.foto_url ?? null,
    telefone_whatsapp:
      ctx.perfil.telefone_whatsapp ?? ctx.barbeiro?.telefone_whatsapp ?? null,
    nomeBarbearia: ctx.barbearia.nome,
  });
}

/**
 * PATCH /api/conta
 * Permite ao usuário (Dono ou Barbeiro) editar APENAS o próprio nome e WhatsApp.
 * Nunca altera papel, barbearia_id, ativo, email ou % de comissão.
 */
export async function PATCH(request: Request) {
  const ctx = await getSessionContext();
  if (!ctx) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corpo inválido." }, { status: 400 });
  }

  const parsed = updateContaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const rawPhone = (parsed.data.telefone_whatsapp ?? "").trim();
  const phoneDigits = onlyDigits(rawPhone);
  if (rawPhone && (phoneDigits.length < 10 || phoneDigits.length > 13)) {
    return NextResponse.json(
      { error: "Informe um WhatsApp válido com DDD (ex.: (11) 99999-9999)." },
      { status: 400 }
    );
  }
  const formattedPhone = rawPhone ? formatPhoneBR(rawPhone) : null;

  const supabase = await createClient();
  const { error: perfilErr } = await supabase
    .from("perfis")
    .update({
      nome: parsed.data.nome,
      telefone_whatsapp: formattedPhone,
    })
    .eq("id", ctx.userId);

  let migrationPendente = false;
  if (perfilErr) {
    if (isMissingColumnError(perfilErr)) {
      // Degradação graciosa: salva ao menos o nome se 0011 ainda não foi executada
      migrationPendente = true;
      const { error: fallbackErr } = await supabase
        .from("perfis")
        .update({ nome: parsed.data.nome })
        .eq("id", ctx.userId);
      if (fallbackErr) {
        // Se a política perfis_update_proprio ainda não existir, usa service_role restrito a ctx.userId
        const admin = createAdminClient();
        const { error: adminFallbackErr } = await admin
          .from("perfis")
          .update({ nome: parsed.data.nome })
          .eq("id", ctx.userId);
        if (adminFallbackErr) {
          return NextResponse.json(
            { error: "Não foi possível atualizar seu perfil agora." },
            { status: 500 }
          );
        }
      }
    } else {
      // Se RLS ainda não tiver perfis_update_proprio (0011 pendente), usa admin SOMENTE para ctx.userId e campos permitidos
      const admin = createAdminClient();
      const { error: adminErr } = await admin
        .from("perfis")
        .update({
          nome: parsed.data.nome,
          telefone_whatsapp: formattedPhone,
        })
        .eq("id", ctx.userId);

      if (adminErr) {
        if (isMissingColumnError(adminErr)) {
          migrationPendente = true;
          const { error: adminNomeErr } = await admin
            .from("perfis")
            .update({ nome: parsed.data.nome })
            .eq("id", ctx.userId);
          if (adminNomeErr) {
            return NextResponse.json(
              { error: "Não foi possível atualizar seu perfil agora." },
              { status: 500 }
            );
          }
        } else {
          return NextResponse.json(
            { error: "Não foi possível atualizar seu perfil agora." },
            { status: 500 }
          );
        }
      }
    }
  }

  // Se o usuário tiver vínculo de barbeiro, sincroniza SOMENTE nome e telefone (nunca comissão/status/papel)
  if (ctx.barbeiro) {
    const admin = createAdminClient();
    await admin
      .from("barbeiros")
      .update({
        nome: parsed.data.nome,
        telefone_whatsapp: formattedPhone,
      })
      .eq("id", ctx.barbeiro.id)
      .eq("perfil_id", ctx.userId)
      .eq("barbearia_id", ctx.barbearia.id);
  }

  return NextResponse.json({
    ok: true,
    nome: parsed.data.nome,
    telefone_whatsapp: formattedPhone,
    migrationPendente,
  });
}
