import { requireSession } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  formatDateLongPt,
  formatTimeInTz,
  getTodayDateStr,
  getUtcRangeForLocalDate,
} from "@/lib/slots";
import { formatPhoneBR } from "@/lib/phone";
import {
  AgendaPrintView,
  type PrintBarbeiroGroup,
} from "@/components/agenda/AgendaPrintView";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Imprimir Agenda do Dia",
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default async function AgendaImprimirPage({
  searchParams,
}: {
  searchParams: Promise<{ data?: string }>;
}) {
  const ctx = await requireSession();
  const sp = await searchParams;
  const tz = ctx.barbearia.fuso_horario || "America/Sao_Paulo";
  const dataRef = sp.data && DATE_RE.test(sp.data) ? sp.data : getTodayDateStr(tz);

  const { startIso, endIso } = getUtcRangeForLocalDate(dataRef, tz);
  const supabase = await createClient();

  let agQuery = supabase
    .from("agendamentos")
    .select(
      "id, barbeiro_id, servico_nome_snapshot, inicio, fim, status, observacoes, cliente:clientes(nome, telefone_whatsapp), barbeiro:barbeiros(nome, apelido)"
    )
    .eq("barbearia_id", ctx.barbearia.id)
    .in("status", ["agendado", "concluido", "falta"])
    .lt("inicio", endIso)
    .gt("fim", startIso)
    .order("inicio", { ascending: true });

  if (ctx.perfil.papel !== "dono" && ctx.barbeiro) {
    agQuery = agQuery.eq("barbeiro_id", ctx.barbeiro.id);
  }

  const { data } = await agQuery;
  const groupMap = new Map<string, PrintBarbeiroGroup>();

  for (const row of data ?? []) {
    const cli = Array.isArray(row.cliente) ? row.cliente[0] : row.cliente;
    const barb = Array.isArray(row.barbeiro) ? row.barbeiro[0] : row.barbeiro;
    const bId = String(row.barbeiro_id);
    const bNome = barb?.apelido || barb?.nome || "Profissional";
    const group: PrintBarbeiroGroup =
      groupMap.get(bId) ?? { barbeiroId: bId, nome: bNome, itens: [] };
    group.itens.push({
      id: String(row.id),
      hora: formatTimeInTz(String(row.inicio), tz),
      fimHora: formatTimeInTz(String(row.fim), tz),
      clienteNome: cli?.nome ?? "Cliente",
      telefone: formatPhoneBR(cli?.telefone_whatsapp ?? ""),
      servico: String(row.servico_nome_snapshot ?? ""),
      status: String(row.status ?? "agendado"),
      observacoes: (row.observacoes as string | null) ?? null,
    });
    groupMap.set(bId, group);
  }

  const geradoEmLabel = formatTimeInTz(new Date().toISOString(), tz);

  return (
    <AgendaPrintView
      barbeariaNome={ctx.barbearia.nome}
      dataLabel={formatDateLongPt(dataRef, tz)}
      geradoEmLabel={geradoEmLabel}
      groups={Array.from(groupMap.values())}
    />
  );
}
