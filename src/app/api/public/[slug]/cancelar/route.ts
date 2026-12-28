import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashCancelToken } from "@/lib/tokens";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const cancelarSchema = z.object({
  token: z.string().min(10, "Link inválido."),
  motivo: z.string().trim().max(200).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const rl = checkRateLimit({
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
