import { notFound } from "next/navigation";
import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashCancelToken } from "@/lib/tokens";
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
      "id, inicio, servico_nome_snapshot, preco_servico_centavos, status, barbearia:barbearias!inner(nome, slug, logo_url, fuso_horario), barbeiro:barbeiros(nome, apelido), cliente:clientes(nome)"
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
  };
  const barbeiro = data.barbeiro as unknown as {
    nome: string;
    apelido: string | null;
  } | null;
  const cliente = data.cliente as unknown as { nome: string } | null;

  const tzDate = new TZDate(new Date(data.inicio).getTime(), barbearia.fuso_horario);
  const dataLabel = format(tzDate, "dd 'de' MMMM", { locale: ptBR });
  const horaLabel = format(tzDate, "HH:mm");
  const primeiroNome = (cliente?.nome ?? "cliente").trim().split(/\s+/)[0];

  return (
    <PublicCancelView
      slug={barbearia.slug}
      token={token}
      barbeariaNome={barbearia.nome}
      logoUrl={barbearia.logo_url}
      servicoNome={data.servico_nome_snapshot}
      precoCentavos={data.preco_servico_centavos}
      barbeiroNome={barbeiro?.apelido || barbeiro?.nome || "Profissional"}
      primeiroNomeCliente={primeiroNome}
      dataLabel={dataLabel}
      horaLabel={horaLabel}
      initialStatus={data.status as StatusAgendamento}
    />
  );
}
