import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkRateLimitPersistent, getClientIp } from "@/lib/rate-limit";

const eventoSchema = z.object({
  evento: z.enum([
    "viu_video",
    "usou_calculadora",
    "clicou_teste",
    "clicou_personalizado",
    "clicou_whatsapp",
    "enviou_lead",
  ]),
  variante_ab: z.enum(["A", "B"]).default("A"),
  origem_utm: z.record(z.string(), z.string().max(150)).optional().default({}),
  dados: z.record(z.string(), z.unknown()).optional().default({}),
});

export async function POST(request: Request) {
  const rl = await checkRateLimitPersistent({
    key: `mkt-evt:${getClientIp(request)}`,
    max: 60,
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

  const parsed = eventoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  try {
    const admin = createAdminClient();
    await admin.from("site_eventos").insert({
      evento: parsed.data.evento,
      variante_ab: parsed.data.variante_ab,
      origem_utm: parsed.data.origem_utm,
      dados: parsed.data.dados,
    });
  } catch {
    // Evento de conversão nunca quebra navegação
  }

  return NextResponse.json({ ok: true });
}
