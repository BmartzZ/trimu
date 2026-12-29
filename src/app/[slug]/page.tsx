import { notFound } from "next/navigation";
import { TZDate } from "@date-fns/tz";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { createAdminClient } from "@/lib/supabase/admin";
import { addDaysToDateStr, getTodayDateStr } from "@/lib/slots";
import { PublicBookingFlow } from "@/components/publico/PublicBookingFlow";
import { parseOrigemParam } from "@/lib/constants";
import type { Barbearia } from "@/types/database";
import type { VinculoBarbeiroServico } from "@/lib/scheduling-rules";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const admin = createAdminClient();
  const { data } = await admin
    .from("barbearias")
    .select("nome")
    .eq("slug", slug.toLowerCase())
    .eq("ativo", true)
    .maybeSingle<{ nome: string }>();

  const title = data ? `Agendar — ${data.nome}` : "Agendamento";
  const description = data
    ? `Agende seu horário na ${data.nome} em segundos, sem precisar criar conta.`
    : undefined;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function PublicBarbeariaPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    origem?: string | string[];
    utm_source?: string | string[];
  }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const origemInicial =
    parseOrigemParam(sp.origem) ?? parseOrigemParam(sp.utm_source);
  const admin = createAdminClient();

  let barbearia: Pick<
    Barbearia,
    | "id"
    | "nome"
    | "slug"
    | "logo_url"
    | "capa_url"
    | "telefone_whatsapp"
    | "endereco"
    | "antecedencia_maxima_dias"
    | "fuso_horario"
  > | null = null;

  const barbRes = await admin
    .from("barbearias")
    .select(
      "id, nome, slug, logo_url, capa_url, telefone_whatsapp, endereco, antecedencia_maxima_dias, fuso_horario"
    )
    .eq("slug", slug.toLowerCase())
    .eq("ativo", true)
    .maybeSingle();

  if (barbRes.error && (barbRes.error.message ?? "").includes("capa_url")) {
    const fallback = await admin
      .from("barbearias")
      .select(
        "id, nome, slug, logo_url, telefone_whatsapp, endereco, antecedencia_maxima_dias, fuso_horario"
      )
      .eq("slug", slug.toLowerCase())
      .eq("ativo", true)
      .maybeSingle();
    barbearia = fallback.data
      ? { ...fallback.data, capa_url: null }
      : null;
  } else {
    barbearia = (barbRes.data as typeof barbearia) ?? null;
  }

  if (!barbearia) {
    notFound();
  }

  const [{ data: servicos }, { data: barbeiros }, vinculosRes] = await Promise.all([
    admin
      .from("servicos")
      .select("id, nome, descricao, duracao_min, preco_centavos, categoria_padrao")
      .eq("barbearia_id", barbearia.id)
      .eq("tipo", "servico")
      .eq("ativo", true)
      .eq("disponivel_online", true)
      .order("ordem", { ascending: true }),
    admin
      .from("barbeiros")
      .select("id, nome, apelido, cor_agenda, foto_url")
      .eq("barbearia_id", barbearia.id)
      .eq("ativo", true)
      .eq("aceita_agendamento_online", true)
      .order("ordem", { ascending: true }),
    admin
      .from("barbeiro_servicos")
      .select("barbeiro_id, servico_id, habilitado, duracao_min_custom")
      .eq("barbearia_id", barbearia.id),
  ]);

  const barbeiroServicos = (
    vinculosRes.error ? [] : (vinculosRes.data ?? [])
  ) as VinculoBarbeiroServico[];

  const todayStr = getTodayDateStr(barbearia.fuso_horario);
  const maxDays = Math.min(Math.max(barbearia.antecedencia_maxima_dias, 1), 60);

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

  return (
    <PublicBookingFlow
      barbearia={barbearia}
      servicos={servicos ?? []}
      barbeiros={barbeiros ?? []}
      barbeiroServicos={barbeiroServicos}
      dateOptions={dateOptions}
      origemInicial={origemInicial}
    />
  );
}
