import { notFound } from "next/navigation";
import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashCancelToken } from "@/lib/tokens";
import { addDaysToDateStr, getTodayDateStr } from "@/lib/slots";
import { PublicCancelView } from "@/components/publico/PublicCancelView";
import type { StatusAgendamento } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Gerenciar agendamento",
};

export default async function PublicCancelPage({
  params,
}: {
  params: Promise<{ slug: string; token: string }>;
}) {
  const { slug, token } = await params;
  if (!token || token.length < 10) {
    notFound();
  }

  const admin = createAdminClient();
  const tokenHash = hashCancelToken(token);

  const { data } = await admin
    .from("agendamentos")
    .select(
      "id, inicio, servico_id, servicos_ids_json, barbeiro_id, servico_nome_snapshot, preco_servico_centavos, status, barbearia_id, barbearia:barbearias!inner(nome, slug, logo_url, fuso_horario, telefone_whatsapp, antecedencia_maxima_dias), barbeiro:barbeiros(nome, apelido), cliente:clientes(nome)"
    )
    .eq("token_cancelamento_hash", tokenHash)
    .eq("barbearia.slug", slug.toLowerCase())
    .maybeSingle();

  if (!data) {
    notFound();
  }

  const barbearia = data.barbearia as unknown as {
    nome: string;
    slug: string;
    logo_url: string | null;
    fuso_horario: string;
    telefone_whatsapp: string | null;
    antecedencia_maxima_dias: number;
  };
  const barbeiro = data.barbeiro as unknown as {
    nome: string;
    apelido: string | null;
  } | null;
  const cliente = data.cliente as unknown as { nome: string } | null;

  const { data: cfg } = await admin
    .from("configuracoes_barbearia")
    .select("prazo_cancelamento_horas")
    .eq("barbearia_id", data.barbearia_id)
    .maybeSingle<{ prazo_cancelamento_horas: number }>();

  const prazoCancelamentoHoras = Number(cfg?.prazo_cancelamento_horas ?? 0);

  const tzDate = new TZDate(new Date(data.inicio).getTime(), barbearia.fuso_horario);
  const dataLabel = format(tzDate, "dd 'de' MMMM", { locale: ptBR });
  const horaLabel = format(tzDate, "HH:mm");
  const primeiroNome = (cliente?.nome ?? "cliente").trim().split(/\s+/)[0];

  const todayStr = getTodayDateStr(barbearia.fuso_horario);
  const maxDays = Math.min(Math.max(barbearia.antecedencia_maxima_dias || 30, 7), 45);
  const dateOptions = Array.from({ length: maxDays }, (_, idx) => {
    const dateStr = addDaysToDateStr(todayStr, idx, barbearia.fuso_horario);
    const [y, m, d] = dateStr.split("-").map(Number);
    const dt = new TZDate(y, m - 1, d, 12, 0, 0, barbearia.fuso_horario);
    return {
      value: dateStr,
      weekday: format(dt, "EEE", { locale: ptBR }).replace(".", ""),
      dayNum: format(dt, "dd"),
      monthShort: format(dt, "MMM", { locale: ptBR }).replace(".", ""),
      isToday: idx === 0,
    };
  });

  const rawServIds = (data as { servicos_ids_json?: unknown }).servicos_ids_json;
  const servicoIds =
    Array.isArray(rawServIds) && rawServIds.length > 0
      ? rawServIds.map(String)
      : data.servico_id
        ? [String(data.servico_id)]
        : [];

  return (
    <PublicCancelView
      slug={barbearia.slug}
      token={token}
      barbeariaNome={barbearia.nome}
      barbeariaWhatsapp={barbearia.telefone_whatsapp}
      logoUrl={barbearia.logo_url}
      servicoNome={data.servico_nome_snapshot}
      servicoIds={servicoIds}
      barbeiroId={String(data.barbeiro_id)}
      precoCentavos={data.preco_servico_centavos}
      barbeiroNome={barbeiro?.apelido || barbeiro?.nome || "Profissional"}
      primeiroNomeCliente={primeiroNome}
      dataLabel={dataLabel}
      horaLabel={horaLabel}
      inicioIso={String(data.inicio)}
      prazoCancelamentoHoras={prazoCancelamentoHoras}
      dateOptions={dateOptions}
      initialStatus={data.status as StatusAgendamento}
    />
  );
}
