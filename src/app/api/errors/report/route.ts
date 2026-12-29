import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth";
import { logSystemError } from "@/lib/error-logger";
import { checkRateLimitPersistent, getClientIp } from "@/lib/rate-limit";

const reportSchema = z.object({
  rota: z.string().max(200).default("/"),
  mensagem: z.string().max(600).default("Erro inesperado na interface"),
  digest: z.string().max(80).optional().nullable(),
});

export async function POST(request: Request) {
  const rl = await checkRateLimitPersistent({
    key: `err-report:${getClientIp(request)}`,
    max: 20,
    windowMs: 60_000,
  });
  if (!rl.ok) {
    return NextResponse.json({ ok: false }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const parsed = reportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const ctx = await getSessionContext().catch(() => null);
  await logSystemError({
    barbeariaId: ctx?.barbearia.id ?? null,
    usuarioId: ctx?.perfil.id ?? null,
    origem: "client",
    rota: parsed.data.rota,
    mensagem: parsed.data.mensagem,
    digest: parsed.data.digest ?? null,
  });

  return NextResponse.json({ ok: true });
}
