import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashCancelToken } from "@/lib/tokens";

function toIcsUtc(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function escapeIcs(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/,/g, "\\,").replace(/;/g, "\\;").replace(/\n/g, "\\n");
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!token || token.length < 10) {
    return NextResponse.json({ error: "Link inválido." }, { status: 400 });
  }

  const admin = createAdminClient();
  const tokenHash = hashCancelToken(token);

  const { data } = await admin
    .from("agendamentos")
    .select(
      "id, inicio, fim, servico_nome_snapshot, barbearia:barbearias(nome, endereco, slug), barbeiro:barbeiros(nome, apelido)"
    )
    .eq("token_cancelamento_hash", tokenHash)
    .maybeSingle();

  if (!data) {
    return NextResponse.json({ error: "Agendamento não encontrado." }, { status: 404 });
  }

  const barbearia = data.barbearia as unknown as {
    nome: string;
    endereco: string | null;
    slug: string;
  } | null;
  const barbeiro = data.barbeiro as unknown as {
    nome: string;
    apelido: string | null;
  } | null;

  const summary = `${data.servico_nome_snapshot} — ${barbearia?.nome ?? "Trimmu"}`;
  const desc = `Profissional: ${barbeiro?.apelido || barbeiro?.nome || ""}`;
  const location = barbearia?.endereco ?? "";

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Trimu//Agenda//PT-BR",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${data.id}@trimu`,
    `DTSTAMP:${toIcsUtc(new Date().toISOString())}`,
    `DTSTART:${toIcsUtc(data.inicio)}`,
    `DTEND:${toIcsUtc(data.fim)}`,
    `SUMMARY:${escapeIcs(summary)}`,
    `DESCRIPTION:${escapeIcs(desc)}`,
    location ? `LOCATION:${escapeIcs(location)}` : null,
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .filter(Boolean)
    .join("\r\n");

  return new NextResponse(ics, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="agendamento-trimu.ics"`,
    },
  });
}
