import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashCancelToken } from "@/lib/tokens";
import { checkRateLimitPersistent, getClientIp } from "@/lib/rate-limit";
import { formatTimeInTz } from "@/lib/slots";

const remarcarSchema = z.object({
  token: z.string().min(10, "Link inválido."),
  inicioIso: z.string().datetime({ message: "Horário inválido." }),
  barbeiroId: z.string().uuid().optional().nullable(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const rl = await checkRateLimitPersistent({
    key: `remarcar:${getClientIp(request)}`,
    max: 15,
    windowMs: 10 * 60_000,
  });
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Muitas tentativas em sequência. Aguarde alguns minutos." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { slug } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = remarcarSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const targetMs = new Date(parsed.data.inicioIso).getTime();
  if (Number.isNaN(targetMs) || targetMs <= Date.now()) {
    return NextResponse.json(
      { error: "Escolha um horário futuro válido." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: barbearia } = await admin
    .from("barbearias")
    .select("id, fuso_horario, telefone_whatsapp")
    .eq("slug", slug.toLowerCase())
    .eq("ativo", true)
    .maybeSingle<{ id: string; fuso_horario: string; telefone_whatsapp: string | null }>();

  if (!barbearia) {
    return NextResponse.json({ error: "Barbearia não encontrada." }, { status: 404 });
  }

  const tokenHash = hashCancelToken(parsed.data.token);
  const { data, error } = await admin.rpc("remarcar_agendamento_por_token", {
    p_slug: slug.toLowerCase(),
    p_token_hash: tokenHash,
    p_novo_inicio: new Date(targetMs).toISOString(),
    p_novo_barbeiro_id: parsed.data.barbeiroId ?? null,
  });

  if (error) {
    const msg = error.message ?? "";
    if (msg.includes("AGENDAMENTO_NAO_ENCONTRADO")) {
      return NextResponse.json(
        { error: "Agendamento não encontrado ou link inválido." },
        { status: 404 }
      );
    }
    if (msg.includes("AGENDAMENTO_JA_ENCERRADO")) {
      return NextResponse.json(
        { error: "Este atendimento já foi encerrado e não pode ser remarcado." },
        { status: 409 }
      );
    }
    if (msg.includes("FORA_DO_PRAZO")) {
      return NextResponse.json(
        {
          error:
            "O prazo para remarcação online já passou. Fale com a barbearia pelo WhatsApp.",
          code: "FORA_DO_PRAZO",
        },
        { status: 403 }
      );
    }
    if (msg.includes("HORARIO_OCUPADO")) {
      return NextResponse.json(
        { error: "Este horário acabou de ser ocupado. Escolha outro horário." },
        { status: 409 }
      );
    }
    if (msg.includes("remarcar_agendamento_por_token")) {
      return NextResponse.json(
        {
          error:
            "Execute a migration 0022_prompt9_agenda_e_publico.sql no SQL Editor do Supabase.",
        },
        { status: 500 }
      );
    }
    return NextResponse.json(
      { error: "Não foi possível remarcar agora. Tente novamente." },
      { status: 500 }
    );
  }

  const res = data as Record<string, unknown>;
  return NextResponse.json({
    ...res,
    hora_local: formatTimeInTz(String(res.inicio), barbearia.fuso_horario),
  });
}
