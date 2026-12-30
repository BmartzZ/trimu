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
import type { PublicGaleriaFoto } from "@/components/publico/GaleriaCarrossel";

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

  const [servicosRes, { data: barbeiros }, vinculosRes, cfgRes] = await Promise.all([
    admin
      .from("servicos")
      .select("id, nome, descricao, duracao_min, preco_centavos, categoria_padrao, foto_url")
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
    admin
      .from("configuracoes_barbearia")
      .select("galeria_ativa")
      .eq("barbearia_id", barbearia.id)
      .maybeSingle<{ galeria_ativa: boolean }>(),
  ]);

  let servicos: {
    id: string;
    nome: string;
    descricao: string | null;
    duracao_min: number;
    preco_centavos: number;
    categoria_padrao?: string | null;
    foto_url?: string | null;
  }[] = [];

  if (servicosRes.error && (servicosRes.error.message ?? "").includes("foto_url")) {
    const fb = await admin
      .from("servicos")
      .select("id, nome, descricao, duracao_min, preco_centavos, categoria_padrao")
      .eq("barbearia_id", barbearia.id)
      .eq("tipo", "servico")
      .eq("ativo", true)
      .eq("disponivel_online", true)
      .order("ordem", { ascending: true });
    servicos = (fb.data ?? []).map((s) => ({ ...s, foto_url: null }));
  } else {
    servicos = (servicosRes.data ?? []) as typeof servicos;
  }

  const barbeiroServicos = (
    vinculosRes.error ? [] : (vinculosRes.data ?? [])
  ) as VinculoBarbeiroServico[];

  // Etapa 1: só busca fotos aprovadas se galeria_ativa estiver ligada (zero espaço vazio quando desligada)
  const galeriaAtiva = !cfgRes.error && Boolean(cfgRes.data?.galeria_ativa);
  const galeriaLoja: PublicGaleriaFoto[] = [];
  const galeriaPorBarbeiro: Record<string, PublicGaleriaFoto[]> = {};

  if (galeriaAtiva) {
    const { data: fotosData, error: fotosErr } = await admin
      .from("galeria_fotos")
      .select("id, barbeiro_id, url, thumb_url, imagem_antes_url, categoria, legenda")
      .eq("barbearia_id", barbearia.id)
      .eq("status", "aprovada")
      .order("ordem", { ascending: true })
      .order("created_at", { ascending: false });

    if (!fotosErr && fotosData) {
      const ativosSet = new Set((barbeiros ?? []).map((b) => b.id));
      for (const f of fotosData as PublicGaleriaFoto[]) {
        if (!f.barbeiro_id) {
          if (galeriaLoja.length < 12) galeriaLoja.push(f);
        } else if (ativosSet.has(f.barbeiro_id)) {
          // Fotos de barbeiro desligado nunca aparecem na vitrine pública
          const list = galeriaPorBarbeiro[f.barbeiro_id] ?? [];
          if (list.length < 20) {
            list.push(f);
            galeriaPorBarbeiro[f.barbeiro_id] = list;
          }
        }
      }
    }
  }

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
      servicos={servicos}
      barbeiros={barbeiros ?? []}
      barbeiroServicos={barbeiroServicos}
      galeriaLoja={galeriaLoja}
      galeriaPorBarbeiro={galeriaPorBarbeiro}
      dateOptions={dateOptions}
      origemInicial={origemInicial}
    />
  );
}
