import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_SITE_CONFIG, type SiteConfigData } from "@/lib/marketing-config";
import {
  MarketingLanding,
  type SiteAvaliacao,
} from "@/components/marketing/MarketingLanding";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Trimmu — Agenda, comanda e comissão em um só lugar",
  description:
    "O sistema que nasceu dentro de uma barbearia. Agenda com link sem senha, comissão clara, Clube e números que dizem o próximo passo.",
  openGraph: {
    title: "Trimmu — Clareza, controle e alívio para sua barbearia",
    description:
      "Os outros mostram o número. A gente mostra o que fazer com ele.",
    type: "website",
  },
};

export default async function MarketingPage() {
  let config: SiteConfigData = DEFAULT_SITE_CONFIG;
  let avaliacoes: SiteAvaliacao[] = [];

  try {
    const admin = createAdminClient();
    const [cfgRes, avRes] = await Promise.all([
      admin.from("configuracoes_site").select("*").eq("id", "default").maybeSingle(),
      admin
        .from("avaliacoes_site")
        .select("id, nome_exibicao, barbearia_nome, estrelas, comentario")
        .eq("aprovada", true)
        .order("created_at", { ascending: false })
        .limit(12),
    ]);

    if (!cfgRes.error && cfgRes.data) {
      const d = cfgRes.data as Partial<SiteConfigData>;
      config = {
        ...DEFAULT_SITE_CONFIG,
        ...d,
        precos_json:
          Array.isArray(d.precos_json) && d.precos_json.length > 0
            ? d.precos_json
            : DEFAULT_SITE_CONFIG.precos_json,
        whatsapp_suporte:
          d.whatsapp_suporte ||
          process.env.NEXT_PUBLIC_SUPORTE_WHATSAPP ||
          "",
      };
    } else {
      config = {
        ...DEFAULT_SITE_CONFIG,
        whatsapp_suporte: process.env.NEXT_PUBLIC_SUPORTE_WHATSAPP || "",
      };
    }

    if (!avRes.error && avRes.data) {
      avaliacoes = avRes.data as SiteAvaliacao[];
    }
  } catch {
    config = {
      ...DEFAULT_SITE_CONFIG,
      whatsapp_suporte: process.env.NEXT_PUBLIC_SUPORTE_WHATSAPP || "",
    };
  }

  return <MarketingLanding config={config} avaliacoes={avaliacoes} />;
}
