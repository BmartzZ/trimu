import type { Metadata } from "next";
import { Bricolage_Grotesque } from "next/font/google";
import { createAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_SITE_CONFIG, type SiteConfigData } from "@/lib/marketing-config";
import {
  MarketingLanding,
  type SiteAvaliacao,
} from "@/components/marketing/MarketingLanding";
import "./marketing/marketing.css";

const displayFont = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Trimmu — Saiba quanto sobra no fim do dia, sem brigar por comissão",
  description:
    "Sistema que nasceu dentro de uma barbearia real. Link de agendamento simples, caixa e comissão fechados no mesmo segundo e alertas claros para trazer clientes de volta.",
  openGraph: {
    title: "Trimmu — Clareza no caixa e comissão sem discussão",
    description:
      "Agenda cheia não paga conta. Veja quanto sobra de verdade no fim do dia.",
    type: "website",
  },
};

export default async function HomePage() {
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

  return (
    <div className={displayFont.variable}>
      <MarketingLanding config={config} avaliacoes={avaliacoes} />
    </div>
  );
}
