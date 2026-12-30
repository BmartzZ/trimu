import { formatBRL } from "@/lib/money";

interface BookingEmailParams {
  to: string;
  barbeariaNome: string;
  clienteNome: string;
  servicoNome: string;
  barbeiroNome: string;
  dataLabel: string;
  horaLabel: string;
  precoCentavos: number;
  cancelUrl: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Envia confirmação de agendamento via Resend caso RESEND_API_KEY esteja configurada.
 * Sem a chave, retorna { sent: false } silenciosamente — nunca bloqueia o agendamento.
 */
export async function sendBookingConfirmationEmail(
  params: BookingEmailParams
): Promise<{ sent: boolean; reason?: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { sent: false, reason: "not_configured" };
  }

  const from =
    process.env.EMAIL_FROM?.trim() || "Trimmu <onboarding@resend.dev>";

  const html = `
  <div style="background:#09101d;padding:32px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#e7edf7;">
    <div style="max-width:520px;margin:0 auto;background:#10192b;border:1px solid #24334f;border-radius:16px;overflow:hidden;">
      <div style="height:3px;background:linear-gradient(90deg,#9f7531,#d4af6a,#f4d89b);"></div>
      <div style="padding:28px 24px;">
        <p style="margin:0;font-size:18px;font-weight:700;color:#ffffff;">
          Trimmu<span style="color:#d4af6a;">.</span>
        </p>
        <p style="margin:4px 0 0;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#d4af6a;">
          Sua Barbearia. Seu Controle.
        </p>

        <h1 style="margin:24px 0 8px;font-size:22px;color:#ffffff;">
          Horário confirmado!
        </h1>
        <p style="margin:0 0 20px;font-size:14px;color:#a8b6cf;">
          Olá ${escapeHtml(params.clienteNome.split(" ")[0] || "cliente")}, te esperamos na <strong style="color:#ffffff;">${escapeHtml(params.barbeariaNome)}</strong>.
        </p>

        <div style="background:#0b1322;border:1px solid #1f2d46;border-radius:12px;padding:16px;font-size:14px;">
          <p style="margin:0 0 8px;color:#a8b6cf;">Serviço: <strong style="color:#ffffff;">${escapeHtml(params.servicoNome)}</strong></p>
          <p style="margin:0 0 8px;color:#a8b6cf;">Profissional: <strong style="color:#ffffff;">${escapeHtml(params.barbeiroNome)}</strong></p>
          <p style="margin:0 0 8px;color:#a8b6cf;">Quando: <strong style="color:#ffffff;">${escapeHtml(params.dataLabel)} às ${escapeHtml(params.horaLabel)}</strong></p>
          <p style="margin:0 0 8px;color:#a8b6cf;">Pagamento: <strong style="color:#ffffff;">No local</strong></p>
          <p style="margin:12px 0 0;padding-top:12px;border-top:1px solid #1f2d46;color:#d4af6a;font-weight:700;">
            Valor: ${escapeHtml(formatBRL(params.precoCentavos))}
          </p>
        </div>

        <p style="margin:20px 0 12px;font-size:12px;color:#93a4c2;">
          Precisou cancelar ou remarcar? Use o link privado abaixo:
        </p>
        <a href="${escapeHtml(params.cancelUrl)}" style="display:inline-block;background:#d4af6a;color:#0b1322;text-decoration:none;font-weight:700;font-size:13px;padding:11px 18px;border-radius:10px;">
          Gerenciar agendamento
        </a>
      </div>
    </div>
  </div>`;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: `Horário confirmado — ${params.barbeariaNome} (${params.dataLabel} às ${params.horaLabel})`,
        html,
      }),
    });

    if (!res.ok) {
      return { sent: false, reason: `http_${res.status}` };
    }
    return { sent: true };
  } catch {
    return { sent: false, reason: "network_error" };
  }
}
