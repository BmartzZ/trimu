import { createAdminClient } from "@/lib/supabase/admin";
import { sanitizeErrorMessage, sanitizeErrorRoute } from "@/lib/security-helpers";

export interface SystemErrorInput {
  barbeariaId?: string | null;
  usuarioId?: string | null;
  origem: "client" | "server" | "api";
  rota: string;
  mensagem: string;
  digest?: string | null;
}

/**
 * S8: Registra erro em public.system_errors (sem dados pessoais) e
 * dispara aviso opcional para ERROR_WEBHOOK_URL (ou SENTRY_DSN se configurado).
 */
export async function logSystemError(input: SystemErrorInput): Promise<void> {
  const rota = sanitizeErrorRoute(input.rota);
  const mensagem = sanitizeErrorMessage(input.mensagem);
  const digest = input.digest ? String(input.digest).slice(0, 64) : null;

  try {
    const admin = createAdminClient();
    await admin.from("system_errors").insert({
      barbearia_id: input.barbeariaId ?? null,
      usuario_id: input.usuarioId ?? null,
      origem: input.origem,
      rota,
      mensagem,
      digest,
      resolvido: false,
    });
  } catch {
    // Nunca deixar o logger derrubar a requisição principal
  }

  const webhookUrl = process.env.ERROR_WEBHOOK_URL;
  if (webhookUrl && webhookUrl.startsWith("https://")) {
    try {
      await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          app: "trimu",
          origem: input.origem,
          rota,
          mensagem,
          digest,
          barbeariaId: input.barbeariaId ?? null,
          timestamp: new Date().toISOString(),
        }),
      });
    } catch {
      // Silencioso
    }
  }
}
