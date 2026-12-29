import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashCancelToken } from "@/lib/tokens";
import { checkRateLimitPersistent, getClientIp } from "@/lib/rate-limit";
import { podeGerenciarPeloLinkPublico } from "@/lib/scheduling-rules";

const cancelarSchema = z.object({
  token: z.string().min(10, "Link inválido."),
  motivo: z.string().trim().max(200).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const rl = await checkRateLimitPersistent({
    key: `cancelar:${getClientIp(request)}`,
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

  const parsed = cancelarSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Link inválido." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const tokenHash = hashCancelToken(parsed.data.token);

  // C8: Checa prazo_cancelamento_horas antes de permitir auto-cancelamento público
  const { data: agCheck } = await admin
    .from("agendamentos")
    .select("id, inicio, status, barbearia_id, barbearia:barbearias!inner(slug)")
    .eq("token_cancelamento_hash", tokenHash)
    .eq("barbearia.slug", slug.toLowerCase())
    .maybeSingle<{ id: string; inicio: string; status: string; barbearia_id: string }>();

  if (agCheck && agCheck.status === "agendado") {
    const { data: cfg } = await admin
      .from("configuracoes_barbearia")
      .select("prazo_cancelamento_horas")
      .eq("barbearia_id", agCheck.barbearia_id)
      .maybeSingle<{ prazo_cancelamento_horas: number }>();

    const prazoHoras = Number(cfg?.prazo_cancelamento_horas ?? 0);
    if (prazoHoras > 0) {
      const check = podeGerenciarPeloLinkPublico({
        inicioIso: agCheck.inicio,
        prazoCancelamentoHoras: prazoHoras,
      });
      if (!check.permitido) {
        return NextResponse.json(
          {
            error: `O prazo para cancelar online (${prazoHoras}h antes) já passou. Fale com a barbearia pelo WhatsApp.`,
            code: "FORA_DO_PRAZO",
          },
          { status: 403 }
        );
      }
    }
  }

  const { data, error } = await admin.rpc("cancelar_agendamento_por_token", {
    p_slug: slug.toLowerCase(),
    p_token_hash: tokenHash,
    p_motivo: parsed.data.motivo ?? null,
  });

  if (error) {
    const msg = error.message;
    if (msg.includes("AGENDAMENTO_NAO_ENCONTRADO")) {
      return NextResponse.json(
        { error: "Agendamento não encontrado ou link inválido." },
        { status: 404 }
      );
    }
    if (msg.includes("AGENDAMENTO_JA_ENCERRADO")) {
      return NextResponse.json(
        { error: "Este atendimento já foi encerrado e não pode mais ser cancelado." },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "Não foi possível cancelar agora. Tente novamente." },
      { status: 500 }
    );
  }

  return NextResponse.json(data);
}
