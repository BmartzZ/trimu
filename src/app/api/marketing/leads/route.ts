import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizePhoneBR } from "@/lib/phone";
import { checkRateLimitPersistent, getClientIp } from "@/lib/rate-limit";

const leadSchema = z.object({
  nome: z.string().trim().min(2, "Informe seu nome."),
  barbearia: z.string().trim().min(2, "Informe o nome da sua barbearia."),
  whatsapp: z.string().trim().min(10, "Informe um WhatsApp válido com DDD."),
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido."),
  qtd_barbeiros: z.coerce.number().int().min(1).max(500).default(1),
  tipo_contato: z.enum(["teste_gratis", "personalizado"]).default("teste_gratis"),
  autorizado_contato: z.literal(true, {
    message: "Confirme que podemos entrar em contato com você.",
  }),
  variante_ab: z.enum(["A", "B"]).default("A"),
  origem_utm: z
    .object({
      utm_source: z.string().max(100).optional(),
      utm_medium: z.string().max(100).optional(),
      utm_campaign: z.string().max(120).optional(),
      utm_content: z.string().max(120).optional(),
      referrer: z.string().max(200).optional(),
    })
    .optional()
    .default({}),
});

export async function POST(request: Request) {
  const rl = await checkRateLimitPersistent({
    key: `lead-site:${getClientIp(request)}`,
    max: 10,
    windowMs: 10 * 60_000,
  });
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Muitas tentativas seguidas. Aguarde alguns minutos." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 });
  }

  const parsed = leadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Verifique seus dados." },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const phoneNorm = normalizePhoneBR(d.whatsapp);
  if (!/^[0-9]{10,15}$/.test(phoneNorm)) {
    return NextResponse.json(
      { error: "Informe um WhatsApp válido com DDD." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { error } = await admin.from("leads_site").insert({
    nome: d.nome,
    barbearia: d.barbearia,
    whatsapp: phoneNorm,
    email: d.email,
    qtd_barbeiros: d.qtd_barbeiros,
    tipo_contato: d.tipo_contato,
    origem_utm: d.origem_utm,
    variante_ab: d.variante_ab,
    status: "novo",
    autorizado_contato: true,
    concluiu_cadastro: false,
  });

  if (error) {
    const msg = error.message ?? "";
    if (msg.includes("leads_site") || msg.includes("does not exist")) {
      return NextResponse.json(
        {
          error:
            "Formulário em preparação. Execute a migration 0025_prompt11_site_vendas.sql no SQL Editor do Supabase.",
        },
        { status: 500 }
      );
    }
    return NextResponse.json(
      { error: "Não foi possível enviar agora. Tente pelo WhatsApp." },
      { status: 500 }
    );
  }

  // Webhook opcional de aviso imediato para os sócios (sem segredo no código)
  const webhook = process.env.LEAD_WEBHOOK_URL;
  if (webhook && webhook.startsWith("https://")) {
    void fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        app: "trimmu",
        tipo: d.tipo_contato,
        nome: d.nome,
        barbearia: d.barbearia,
        qtd_barbeiros: d.qtd_barbeiros,
        origem_utm: d.origem_utm,
        variante_ab: d.variante_ab,
      }),
    }).catch(() => {});
  }

  return NextResponse.json({ ok: true }, { status: 201 });
}
