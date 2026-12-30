"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bell,
  Building2,
  Check,
  ChevronDown,
  Crown,
  RefreshCw,
  ShieldCheck,
  Star,
  User,
  Users,
  X,
} from "lucide-react";
import {
  calcularPrecoPorBarbeiros,
  deveMostrarAvaliacoesSite,
  type SiteConfigData,
} from "@/lib/marketing-config";
import { LeadModal, type UtmData } from "@/components/marketing/LeadModal";
import { WhatsAppFloat } from "@/components/marketing/WhatsAppFloat";
import { CookieConsentBanner } from "@/components/marketing/CookieConsentBanner";
import { HeroPhoneDemo } from "@/components/marketing/HeroPhoneDemo";
import { PanelDemoShowcase } from "@/components/marketing/PanelDemoShowcase";
import { DualCalculator } from "@/components/marketing/DualCalculator";
import { TrimmuBrandMark } from "@/components/marketing/TrimmuBrandMark";

const HERO_MARQUEE_ITEMS = [
  "Dinheiro claro no fim do dia",
  "Comissão sem discussão",
  "Clube que dá lucro",
  "Cliente que volta",
  "Gente por perto",
  "Todas as funções liberadas",
  "Sem fidelidade",
];

export interface SiteAvaliacao {
  id: string;
  nome_exibicao: string;
  barbearia_nome: string;
  estrelas: number;
  comentario: string;
}

const PRATICA_ITEMS = [
  {
    num: "01",
    titulo: "Menos de 1 minuto para o cliente marcar",
    texto:
      "Sem baixar aplicativo, sem criar conta e sem lembrar senha. O cliente abre o link na bio do Instagram ou no WhatsApp, escolhe um ou mais serviços, vê os trabalhos reais de cada barbeiro e fecha o horário sozinho.",
  },
  {
    num: "02",
    titulo: "Nada de parar a máquina com a mão cheia de espuma",
    texto:
      "Enquanto você está no meio do degradê — ou mesmo de madrugada — a agenda continua aberta e fechando horários sem você precisar responder áudio por áudio.",
  },
  {
    num: "03",
    titulo: "Comissão, caixa e auditoria prontos no mesmo segundo",
    texto:
      "Dono e barbeiro enxergam exatamente o mesmo número. Produto calcula sobre o lucro, bebida fica com 0%, gorjeta não infla faturamento e comanda fechada nunca muda sem registro.",
  },
];

const FAQ_ITEMS = [
  {
    q: "Meu cliente precisa baixar aplicativo?",
    a: "Não. Tudo abre direto no navegador do celular, sem baixar nada, sem cadastro e sem senha. Ele só escolhe o serviço, o barbeiro, o horário e confirma.",
  },
  {
    q: "Consigo trazer meus clientes de outro aplicativo?",
    a: "Sim. Você importa sua lista (CSV ou Excel) com conferência antes de salvar, evitando duplicados. Os horários já marcados no app antigo terminam naturalmente em cerca de uma semana.",
  },
  {
    q: "E se minha equipe achar difícil usar?",
    a: "Fechar uma comanda leva poucos toques no celular, e cada barbeiro ainda vê a própria evolução e comissão. Além disso, a gente acompanha o começo com você.",
  },
  {
    q: "Como funciona o Clube de assinatura sem dar prejuízo?",
    a: "Serviços incluídos no plano aparecem marcados automaticamente na comanda; extras, bebidas e acompanhantes continuam cobrados normalmente. Você escolhe se a comissão vai para quem vendeu ou é rateada pelas visitas.",
  },
  {
    q: "E se o cliente faltar ou cancelar em cima da hora?",
    a: "Você define a antecedência mínima para cancelamento e remarcação online. Fora do prazo, o link bloqueia a alteração e manda o cliente falar com a barbearia. Clientes com faltas repetidas ganham alerta na agenda.",
  },
  {
    q: "Todas as funções vêm liberadas em qualquer faixa?",
    a: "Sim! Não escondemos comissão, lucro real ou Clube atrás de planos caros. Você paga pelo tamanho da equipe — sem taxa escondida por função.",
  },
  {
    q: "Meus dados e dos meus clientes ficam seguros?",
    a: "Sim. Cada barbearia é isolada das outras inclusive nas regras do banco de dados. Nome, WhatsApp e histórico dos seus clientes pertencem à sua barbearia e podem ser exportados em Excel ou JSON a qualquer hora.",
  },
  {
    q: "Preciso de cartão para testar? Tem fidelidade?",
    a: "Não precisa cadastrar cartão para conversar com nosso time e começar. Sem contrato de fidelidade, sem multa: você cancela quando quiser.",
  },
];

function formatReais(val: number): string {
  return val.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  });
}

export function MarketingLanding({
  config,
  avaliacoes,
}: {
  config: SiteConfigData;
  avaliacoes: SiteAvaliacao[];
}) {
  const [varianteAb, setVarianteAb] = useState<"A" | "B">("A");
  const [origemUtm, setOrigemUtm] = useState<UtmData>({});
  const [consentGranted, setConsentGranted] = useState(false);

  const [praticaOpen, setPraticaOpen] = useState(0);
  const [qtdBarbeiros, setQtdBarbeiros] = useState(2);
  const [faqOpen, setFaqOpen] = useState<number | null>(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTipo, setModalTipo] = useState<"teste_gratis" | "personalizado">("teste_gratis");
  const trackedCalcRef = useRef(false);

  const heroCtaRef = useRef<HTMLButtonElement>(null);
  const pricingCtaRef = useRef<HTMLButtonElement>(null);
  const finalCtaRef = useRef<HTMLButtonElement>(null);
  const [otherCtaVisible, setOtherCtaVisible] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const sp = new URLSearchParams(window.location.search);
      const vParam = sp.get("v")?.toUpperCase();
      if (vParam === "A" || vParam === "B") setVarianteAb(vParam);
      else setVarianteAb(Math.random() < 0.5 ? "A" : "B");
      setOrigemUtm({
        utm_source: sp.get("utm_source") ?? undefined,
        utm_medium: sp.get("utm_medium") ?? undefined,
        utm_campaign: sp.get("utm_campaign") ?? undefined,
        utm_content: sp.get("utm_content") ?? undefined,
        referrer: document.referrer ? document.referrer.slice(0, 180) : undefined,
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const visSet = new Set<Element>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visSet.add(e.target);
          else visSet.delete(e.target);
        }
        setOtherCtaVisible(visSet.size > 0);
      },
      { threshold: 0.2 }
    );
    [heroCtaRef.current, pricingCtaRef.current, finalCtaRef.current].forEach(
      (el) => el && io.observe(el)
    );
    return () => io.disconnect();
  }, []);

  function track(evento: string, dados?: Record<string, unknown>) {
    if (!consentGranted && evento !== "enviou_lead") return;
    void fetch("/api/marketing/eventos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        evento,
        variante_ab: varianteAb,
        origem_utm: origemUtm as Record<string, string>,
        dados: dados ?? {},
      }),
    }).catch(() => {});
  }

  function abrirLead(tipo: "teste_gratis" | "personalizado") {
    setModalTipo(tipo);
    setModalOpen(true);
    track(tipo === "personalizado" ? "clicou_personalizado" : "clicou_teste");
  }

  const precoInfo = useMemo(
    () => calcularPrecoPorBarbeiros(qtdBarbeiros, config.precos_json),
    [qtdBarbeiros, config.precos_json]
  );

  const mostrarAvaliacoes = deveMostrarAvaliacoesSite(avaliacoes.length);
  const nomePiloto = config.mostrar_nome_piloto ? config.nome_piloto : "uma barbearia real";
  const whatsappDigits = config.whatsapp_suporte.replace(/\D/g, "");
  const heroWaHref = whatsappDigits
    ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent("Oi! Quero conhecer a Trimmu.")}`
    : null;

  return (
    <div className="min-h-dvh bg-[#FAF8F3] text-[#35332F] selection:bg-[#85CED1]/40">
      {/* 1. TOPO FIXO */}
      <header className="sticky top-0 z-30 border-b border-[#85CED1]/15 bg-[#0E3C40]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <Link
            href="/marketing"
            className="inline-flex items-center transition hover:opacity-90"
            aria-label="Trimmu — início"
          >
            <TrimmuBrandMark size={36} />
          </Link>

          <nav className="hidden items-center gap-6 text-xs font-semibold text-[#FAF8F3]/80 md:flex">
            <a href="#como-funciona" className="transition hover:text-[#85CED1]">Como funciona</a>
            <a href="#o-painel" className="transition hover:text-[#85CED1]">O painel</a>
            <a href="#calculadora" className="transition hover:text-[#85CED1]">Calculadora</a>
            <a href="#precos" className="transition hover:text-[#85CED1]">Planos</a>
            <a href="#duvidas" className="transition hover:text-[#85CED1]">Dúvidas</a>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="inline-flex h-9 items-center rounded-lg px-3 text-xs font-semibold text-[#FAF8F3]/90 transition hover:bg-white/10 sm:text-sm"
            >
              Entrar
            </Link>
            <button
              type="button"
              onClick={() => abrirLead("teste_gratis")}
              className="inline-flex h-9 items-center rounded-lg bg-[#85CED1] px-3.5 text-xs font-bold text-[#0E3C40] shadow-sm transition hover:bg-[#9cd9dc] sm:px-4 cursor-pointer"
            >
              Começar teste grátis
            </button>
          </div>
        </div>
      </header>

      {/* 2. HERO EDITORIAL "SHOW, DON'T TELL" */}
      <section className="relative overflow-hidden bg-[#0E3C40] text-[#FAF8F3]">
        {config.hero_foto_url && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={config.hero_foto_url}
            alt="Ambiente de barbearia"
            className="absolute inset-0 h-full w-full object-cover opacity-20"
          />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#0B3034] via-[#0E3C40] to-[#14555A]" />
        <div className="marketing-grid-bg pointer-events-none absolute inset-0 opacity-80" />
        {/* Auras sutis em Aqua Splash */}
        <div className="pointer-events-none absolute -top-24 left-1/4 h-72 w-72 rounded-full bg-[#85CED1]/12 blur-3xl" />
        <div className="pointer-events-none absolute -right-24 bottom-12 h-80 w-80 rounded-full bg-[#85CED1]/14 blur-3xl" />

        <div className="relative mx-auto grid max-w-6xl gap-10 px-4 pt-9 pb-10 sm:px-6 sm:pt-12 sm:pb-12 lg:grid-cols-12 lg:items-center lg:gap-12">
          <div className="animate-mkt-rise space-y-5 lg:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#85CED1]/35 bg-[#85CED1]/10 px-3.5 py-1.5 text-xs font-semibold text-[#85CED1]">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#85CED1] opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#85CED1]" />
              </span>
              Nasceu dentro de {nomePiloto} · A partir de R$ {config.precos_json[0]?.preco ?? 50}/mês
            </span>

            <h1 className="font-editorial text-[2.65rem] leading-[1.03] tracking-tight sm:text-[3.75rem] lg:text-[4.15rem]">
              {varianteAb === "B" ? (
                <>
                  Os outros mostram o número.{" "}
                  <span className="block italic text-[#85CED1]">
                    A gente mostra o que fazer com ele.
                  </span>
                </>
              ) : (
                <>
                  Você corta o cabelo.{" "}
                  <span className="block italic text-[#85CED1]">
                    A Trimmu fecha a agenda e a comissão.
                  </span>
                </>
              )}
            </h1>

            <div className="h-px w-20 bg-gradient-to-r from-[#85CED1] to-transparent" />

            <p className="max-w-xl text-base leading-relaxed text-[#FAF8F3]/85 sm:text-lg">
              Sem parar a máquina pra responder WhatsApp. Sem planilha no domingo.
              No fim do dia, você sabe exatamente quanto entrou — e quanto sobrou.
            </p>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
              <button
                ref={heroCtaRef}
                type="button"
                onClick={() => abrirLead("teste_gratis")}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#85CED1] px-6 text-sm font-bold text-[#0E3C40] shadow-[0_12px_30px_-10px_rgba(133,206,209,0.65)] transition hover:-translate-y-0.5 hover:bg-[#9cd9dc] cursor-pointer"
              >
                Começar teste grátis
                <ArrowRight className="h-4 w-4" />
              </button>
              {heroWaHref ? (
                <a
                  href={heroWaHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => track("clicou_whatsapp", { motivo: "hero" })}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/5 px-5 text-sm font-semibold text-[#FAF8F3] transition hover:bg-white/10"
                >
                  <span className="h-2 w-2 rounded-full bg-[#1FA855]" />
                  Falar no WhatsApp
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => abrirLead("personalizado")}
                  className="inline-flex h-12 items-center justify-center rounded-xl border border-white/25 bg-white/5 px-5 text-sm font-semibold text-[#FAF8F3] transition hover:bg-white/10 cursor-pointer"
                >
                  Falar com o nosso time
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs font-medium text-[#FAF8F3]/78">
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-[#85CED1]" />
                Sem cartão para testar
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-[#85CED1]" />
                Sem app para o cliente
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-[#85CED1]" />
                Sem fidelidade
              </span>
            </div>

            {/* 3 números diretos no primeiro olhar */}
            <div className="grid max-w-md grid-cols-3 gap-4 border-t border-white/15 pt-5">
              <div>
                <p className="font-editorial text-3xl leading-none text-[#85CED1]">24h</p>
                <p className="mt-1 text-[11px] text-[#FAF8F3]/70">agenda aberta</p>
              </div>
              <div>
                <p className="font-editorial text-3xl leading-none text-[#FAF8F3]">4 toques</p>
                <p className="mt-1 text-[11px] text-[#FAF8F3]/70">cliente marca</p>
              </div>
              <div>
                <p className="font-editorial text-3xl leading-none text-[#FAF8F3]">
                  R$ {config.precos_json[0]?.preco ?? 50}
                </p>
                <p className="mt-1 text-[11px] text-[#FAF8F3]/70">pra começar</p>
              </div>
            </div>
          </div>

          <div className="animate-mkt-rise-delay lg:col-span-5">
            <HeroPhoneDemo
              videoUrl={config.hero_video_url}
              videoLegendaUrl={config.hero_video_legenda_url}
              onPlayVideo={() => track("viu_video")}
            />
          </div>
        </div>

        {/* Faixa de pilares da marca (loop suave, pausa ao passar o mouse) */}
        <div className="relative overflow-hidden border-t border-[#85CED1]/20 bg-[#082629]/80 py-3">
          <div className="animate-mkt-marquee flex w-max items-center gap-8 whitespace-nowrap text-xs font-semibold tracking-wide text-[#E5DCCB]/90">
            {[...HERO_MARQUEE_ITEMS, ...HERO_MARQUEE_ITEMS].map((item, idx) => (
              <span key={`${item}-${idx}`} className="inline-flex items-center gap-2.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[#85CED1]" />
                {item}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* 3. FLUXO VISUAL "CHAMA · MARCA · ORGANIZA" */}
      <section id="como-funciona" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#14555A]">
            Como funciona
          </p>
          <h2 className="font-editorial text-3xl tracking-tight text-[#0E3C40] sm:text-4xl">
            Chama. Marca. Organiza.
          </h2>
          <p className="text-sm text-[#35332F]/80">
            Menos vai e volta no WhatsApp. Mais cadeiras cheias e comissão certa.
          </p>
        </div>

        <div className="no-scrollbar mt-10 flex gap-4 overflow-x-auto pb-2 snap-x md:grid md:grid-cols-3 md:overflow-visible">
          {[
            {
              etapa: "1. Chama",
              titulo: "Cliente abre seu link na bio",
              texto: "Vê capa, fotos reais dos trabalhos e escolhe 1 ou mais serviços — sem criar senha.",
              chip: "Link exclusivo da sua loja",
            },
            {
              etapa: "2. Marca",
              titulo: "Escolhe o barbeiro e fecha a hora",
              texto: "Já cai no primeiro dia livre, sem risco de horário encavalado e respeitando almoço e folgas.",
              chip: "Zero conflito de agenda",
            },
            {
              etapa: "3. Organiza",
              titulo: "Apita no celular e já entra no caixa",
              texto: "Barbeiro recebe notificação na hora e, ao fechar a comanda, a comissão já sai calculada.",
              chip: "Comissão e caixa no automático",
            },
          ].map((c) => (
            <div
              key={c.etapa}
              className="w-72 shrink-0 snap-start rounded-3xl border border-[#D4C9B6] bg-white p-6 shadow-sm md:w-auto flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <span className="inline-flex rounded-full bg-[#85CED1]/25 px-3 py-1 text-xs font-bold text-[#14555A]">
                  {c.etapa}
                </span>
                <h3 className="text-lg font-bold text-[#0E3C40]">{c.titulo}</h3>
                <p className="text-sm leading-relaxed text-[#35332F]/80">{c.texto}</p>
              </div>
              <p className="border-t border-[#E5DCCB] pt-3 text-xs font-semibold text-[#14555A]">
                ✓ {c.chip}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-center text-[11px] text-[#35332F]/60 md:hidden">
          Deslize para o lado →
        </p>
      </section>

      {/* 4. DORES DA BANCADA + ACORDEÃO "NA PRÁTICA" */}
      <section className="marketing-linen-bg border-y border-[#E5DCCB] bg-[#E5DCCB]/35 py-16 sm:py-20">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:items-center">
          <div className="space-y-4 lg:col-span-5">
            <p className="text-xs font-bold uppercase tracking-wider text-[#14555A]">
              Na prática
            </p>
            <h2 className="font-editorial text-3xl leading-[1.08] tracking-tight text-[#0E3C40] sm:text-4xl">
              Sua barbearia não deveria começar o faturamento do zero todo mês.
            </h2>
            <p className="text-sm leading-relaxed text-[#35332F]/85">
              Quando agenda, comanda, comissão e Clube ficam espalhados entre
              papel, WhatsApp e planilha, você trabalha o dia inteiro e ainda
              fica sem saber para onde foi o dinheiro.
            </p>
            {config.mostrar_resultado_piloto && config.resultado_piloto_texto && (
              <div className="rounded-2xl border border-[#85CED1] bg-white p-4 text-sm font-semibold text-[#0E3C40]">
                {config.resultado_piloto_texto}
              </div>
            )}
          </div>

          <div className="space-y-2.5 lg:col-span-7">
            {PRATICA_ITEMS.map((item, idx) => {
              const open = praticaOpen === idx;
              return (
                <div
                  key={item.num}
                  className={`rounded-2xl border transition ${
                    open
                      ? "border-[#14555A] bg-white shadow-sm"
                      : "border-[#D4C9B6] bg-[#FAF8F3]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setPraticaOpen(idx)}
                    className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs font-bold text-[#14555A]">
                        {item.num}
                      </span>
                      <span className="text-sm font-bold text-[#0E3C40] sm:text-base">
                        {item.titulo}
                      </span>
                    </div>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#14555A] transition ${
                        open ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  {open && (
                    <p className="border-t border-[#E5DCCB] px-5 py-4 text-sm leading-relaxed text-[#35332F]/85">
                      {item.texto}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. "O OUTRO LADO DO BALCÃO" — DEMO INTERATIVA 3 ABAS */}
      <section id="o-painel" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20 space-y-8">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#14555A]">
            O outro lado do balcão
          </p>
          <h2 className="font-editorial text-3xl tracking-tight text-[#0E3C40] sm:text-4xl">
            Sua próxima rotina, vista por dentro.
          </h2>
          <p className="text-sm text-[#35332F]/80">
            Alterne as abas abaixo para ver como o painel entrega resposta clara em segundos.
          </p>
        </div>

        <PanelDemoShowcase />
      </section>

      {/* 6. PARA SUA BARBEARIA (3 PERFIS DO PDF) */}
      <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <div className="grid gap-4 md:grid-cols-3">
          {[
            {
              icon: User,
              eyebrow: "01 · Autônomo",
              titulo: "Para quem trabalha sozinho",
              desc: "Organize horários enquanto corta e pare de misturar seu dinheiro pessoal com o da barbearia.",
            },
            {
              icon: Users,
              eyebrow: "02 · Equipe",
              titulo: "Para quem cuida de barbeiros",
              desc: "Agenda lado a lado, rodízio justo, comissão sem discussão e controle de produto por lucro.",
            },
            {
              icon: Building2,
              eyebrow: "03 · Mais de uma casa",
              titulo: "Para quem quer escalar",
              desc: "Unidades isoladas no banco de dados, metas separadas por barbeiro e acompanhamento próximo.",
            },
          ].map((p) => {
            const Icon = p.icon;
            return (
              <div key={p.eyebrow} className="rounded-2xl border border-[#E5DCCB] bg-white p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#14555A]">
                    {p.eyebrow}
                  </span>
                  <Icon className="h-4 w-4 text-[#14555A]" />
                </div>
                <h3 className="text-base font-bold text-[#0E3C40]">{p.titulo}</h3>
                <p className="text-sm leading-relaxed text-[#35332F]/80">{p.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 7. COMPARATIVO "NO IMPROVISO VS. COM A TRIMMU" */}
      <section className="border-y border-[#E5DCCB] bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 space-y-8">
          <div className="text-center space-y-2">
            <h2 className="font-editorial text-3xl tracking-tight text-[#0E3C40] sm:text-4xl">
              No improviso vs. Com a Trimmu
            </h2>
            <p className="text-sm text-[#35332F]/80">
              E sem esconder comissão, caixa ou Clube atrás de um plano caro.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-[#E5DCCB] bg-[#FAF8F3] p-6 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[#35332F]/65">
                Sem a Trimmu
              </p>
              {[
                "Parar o corte para responder áudio no WhatsApp",
                "Cruzar agenda com planilha no domingo à noite",
                "Discussão toda semana sobre valor da comissão",
                "Clube lotando o sábado sem saber se deu lucro",
                "Não saber quem sumiu nem onde a agenda está vazia",
              ].map((t) => (
                <p key={t} className="flex items-start gap-2.5 text-sm text-[#35332F]/80">
                  <X className="mt-0.5 h-4 w-4 shrink-0 text-red-700/75" />
                  <span>{t}</span>
                </p>
              ))}
            </div>
            <div className="rounded-2xl border border-[#14555A] bg-[#14555A] p-6 text-[#FAF8F3] space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[#85CED1]">
                Com a Trimmu
              </p>
              {[
                "Cliente agenda 24h em 4 toques, sem senha",
                "Fechamento de caixa e comissão no mesmo segundo",
                "Dono e barbeiro olham o mesmo número auditado",
                "Clube com regra clara, vencimento e extras pagos",
                "Alerta pronto para chamar quem sumiu no WhatsApp",
              ].map((t) => (
                <p key={t} className="flex items-start gap-2.5 text-sm">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#85CED1]" />
                  <span>{t}</span>
                </p>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 8. CALCULADORA DUPLA INTERATIVA */}
      <section id="calculadora" className="mx-auto max-w-4xl px-4 py-16 sm:px-6 sm:py-20">
        <DualCalculator
          onUsou={() => {
            if (!trackedCalcRef.current) {
              trackedCalcRef.current = true;
              track("usou_calculadora");
            }
          }}
          onClickCta={() => abrirLead("teste_gratis")}
        />
      </section>

      {/* 9. CLUBE EM 4 PASSOS + TROCA DE SISTEMA + AVALIAÇÕES */}
      <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 space-y-6">
        <div className="rounded-3xl border border-[#E5DCCB] bg-white p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#14555A]">
                <Crown className="h-3.5 w-3.5" />
                Clube que dá lucro
              </p>
              <h2 className="mt-1 text-xl font-bold text-[#0E3C40] sm:text-2xl">
                Transforme cliente avulso em receita previsível sem prejuízo
              </h2>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            {[
              ["1. Crie o plano", "Valor mensal, validade e quais serviços entram."],
              ["2. Identificação automática", "Assinante ativo entra zerado na comanda com motivo Clube."],
              ["3. Extras continuam pagos", "Produtos, bebidas e serviços fora do plano cobrados normal."],
              ["4. Rateio sem erro", "Comissão para quem vendeu ou proporcional às visitas."],
            ].map(([t, d]) => (
              <div key={t} className="rounded-xl bg-[#FAF8F3] border border-[#E5DCCB] p-4">
                <p className="font-bold text-[#0E3C40]">{t}</p>
                <p className="mt-1 text-[#35332F]/80 leading-relaxed">{d}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-6 rounded-3xl border border-[#D4C9B6] bg-[#E5DCCB]/45 marketing-linen-bg p-6 sm:flex-row sm:items-center sm:p-8">
          <div className="max-w-2xl space-y-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#14555A]">
              <RefreshCw className="h-3.5 w-3.5" />
              Troca de sistema sem dor de cabeça
            </span>
            <h2 className="text-xl font-bold text-[#0E3C40] sm:text-2xl">
              A gente ajuda você a trazer seus clientes.
            </h2>
            <p className="text-sm leading-relaxed text-[#35332F]/85">
              {config.texto_migracao}
            </p>
          </div>
          <button
            type="button"
            onClick={() => abrirLead("teste_gratis")}
            className="h-11 shrink-0 rounded-xl bg-[#14555A] px-5 text-sm font-bold text-[#FAF8F3] hover:bg-[#0E3C40] transition cursor-pointer"
          >
            Conversar sobre migração
          </button>
        </div>

        {mostrarAvaliacoes && (
          <div className="rounded-3xl border border-[#E5DCCB] bg-white p-6 space-y-4">
            <h3 className="text-center text-xl font-bold text-[#0E3C40]">
              Quem usa a Trimmu no dia a dia
            </h3>
            <div className="no-scrollbar flex gap-4 overflow-x-auto pb-2 snap-x">
              {avaliacoes.map((av) => (
                <div
                  key={av.id}
                  className="w-80 shrink-0 snap-start rounded-2xl border border-[#E5DCCB] bg-[#FAF8F3] p-5 space-y-3"
                >
                  <div className="flex gap-0.5 text-[#14555A]">
                    {Array.from({ length: av.estrelas }).map((_, idx) => (
                      <Star key={idx} className="h-4 w-4 fill-current" />
                    ))}
                  </div>
                  <p className="text-sm leading-relaxed text-[#35332F]">
                    &ldquo;{av.comentario}&rdquo;
                  </p>
                  <p className="text-xs text-[#35332F]/75">
                    <strong className="text-[#0E3C40]">{av.nome_exibicao}</strong> · {av.barbearia_nome}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 10. PREÇOS DINÂMICOS DO PDF */}
      <section id="precos" className="mx-auto max-w-5xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="text-center space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#14555A]">
            Planos e investimento
          </p>
          <h2 className="font-editorial text-3xl tracking-tight text-[#0E3C40] sm:text-4xl">
            A partir de R$ {config.precos_json[0]?.preco ?? 50},00 por mês
          </h2>
          <p className="text-sm text-[#35332F]/80">
            Todas as funções liberadas desde o começo — você muda de faixa só quando a equipe crescer.
          </p>
        </div>

        <div className="mt-8 rounded-3xl border border-[#D4C9B6] bg-white p-6 shadow-sm sm:p-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold text-[#0E3C40]">
              Quantos profissionais trabalham na barbearia?
            </p>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#85CED1]/25 px-3 py-1 text-xs font-bold text-[#14555A]">
              <Users className="h-3.5 w-3.5" />
              {qtdBarbeiros === 1
                ? "1 profissional (autônomo)"
                : qtdBarbeiros >= 6
                  ? "6+ profissionais"
                  : `${qtdBarbeiros} profissionais`}
            </span>
          </div>

          <div className="grid grid-cols-6 gap-2">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setQtdBarbeiros(n)}
                className={`h-11 rounded-xl border text-sm font-bold tabular-nums transition cursor-pointer ${
                  qtdBarbeiros === n
                    ? "border-[#14555A] bg-[#14555A] text-[#FAF8F3]"
                    : "border-[#E5DCCB] bg-[#FAF8F3] text-[#35332F] hover:border-[#14555A]/50"
                }`}
              >
                {n === 6 ? "6+" : n}
              </button>
            ))}
          </div>

          <div className="flex flex-col justify-between gap-5 border-t border-[#E5DCCB] pt-6 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#14555A]">
                {precoInfo.label} · Tudo incluso
              </p>
              <p className="mt-1 text-3xl font-bold tabular-nums text-[#0E3C40] sm:text-4xl">
                {precoInfo.sobConsulta
                  ? config.preco_acima_texto
                  : formatReais(precoInfo.preco!)}
                {!precoInfo.sobConsulta && (
                  <span className="text-base font-normal text-[#35332F]/70">/mês</span>
                )}
              </p>
              <p className="mt-1 text-xs text-[#35332F]/75">
                Sem cartão para conversar • Sem fidelidade • Sem taxa por função
              </p>
            </div>
            <button
              ref={pricingCtaRef}
              type="button"
              onClick={() =>
                abrirLead(precoInfo.sobConsulta ? "personalizado" : "teste_gratis")
              }
              className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#14555A] px-6 text-sm font-bold text-[#FAF8F3] hover:bg-[#0E3C40] transition cursor-pointer"
            >
              {precoInfo.sobConsulta ? "Falar com o nosso time" : "Começar teste grátis"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-col justify-between gap-4 rounded-2xl border border-[#14555A]/25 bg-[#E5DCCB]/40 p-5 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-bold text-[#0E3C40]">
              Mais de 5 barbeiros, mais de uma unidade ou acompanhamento próximo?
            </p>
            <p className="mt-0.5 text-xs text-[#35332F]/80">
              Acompanhamento estratégico opcional a partir de{" "}
              <strong className="text-[#14555A]">
                {formatReais(config.acompanhamento_preco_mensal)}/mês
              </strong>{" "}
              ou plano personalizado sob consulta.
            </p>
          </div>
          <button
            type="button"
            onClick={() => abrirLead("personalizado")}
            className="h-10 shrink-0 rounded-xl border border-[#14555A] bg-white px-4 text-xs font-bold text-[#14555A] hover:bg-[#14555A] hover:text-white transition cursor-pointer"
          >
            Falar com o nosso time
          </button>
        </div>
      </section>

      {/* 11A. FAQ COMPLETO (2 COLUNAS NO DESKTOP — 8 OBJEÇÕES REAIS) */}
      <section id="duvidas" className="mx-auto max-w-5xl px-4 pb-16 sm:px-6 sm:pb-20">
        <h2 className="font-editorial mb-6 text-center text-3xl text-[#0E3C40] sm:text-4xl">
          O que perguntam antes de começar
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          {FAQ_ITEMS.map((item, idx) => {
            const open = faqOpen === idx;
            return (
              <div
                key={item.q}
                className="overflow-hidden rounded-2xl border border-[#E5DCCB] bg-white h-fit"
              >
                <button
                  type="button"
                  onClick={() => setFaqOpen(open ? null : idx)}
                  className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left text-sm font-semibold text-[#0E3C40] cursor-pointer"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[#14555A] transition ${
                      open ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {open && (
                  <p className="border-t border-[#E5DCCB]/70 px-5 py-3.5 text-sm leading-relaxed text-[#35332F]/85">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 11B. CTA FINAL FORTE + RODAPÉ INSTITUCIONAL */}
      <footer className="relative overflow-hidden bg-[#0E3C40] text-[#FAF8F3] py-16 pb-28 sm:pb-16">
        <div className="marketing-grid-bg pointer-events-none absolute inset-0 opacity-70" />
        <div className="relative mx-auto max-w-4xl px-4 text-center space-y-5 sm:px-6">
          <div className="flex justify-center">
            <TrimmuBrandMark size={40} />
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#85CED1]/30 bg-[#85CED1]/12 px-3 py-1 text-xs font-semibold text-[#85CED1]">
            <Bell className="h-3.5 w-3.5" />
            Pronto para testar na sua rotina
          </span>
          <h2 className="font-editorial text-3xl leading-[1.08] tracking-tight sm:text-5xl">
            Vamos fechar sua primeira semana{" "}
            <span className="italic text-[#85CED1]">com clareza?</span>
          </h2>
          <p className="mx-auto max-w-xl text-sm leading-relaxed text-[#FAF8F3]/80 sm:text-base">
            Casa cheia só é bom negócio quando você sabe quanto sobra. Comece com
            a ajuda do nosso time — sem cartão, sem fidelidade e com seus dados
            sempre seus.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-1">
            <button
              ref={finalCtaRef}
              type="button"
              onClick={() => abrirLead("teste_gratis")}
              className="inline-flex h-12 items-center gap-2 rounded-xl bg-[#85CED1] px-6 text-sm font-bold text-[#0E3C40] hover:bg-[#9cd9dc] transition cursor-pointer"
            >
              Começar teste grátis
              <ArrowRight className="h-4 w-4" />
            </button>
            {heroWaHref ? (
              <a
                href={heroWaHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => track("clicou_whatsapp", { motivo: "footer" })}
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-[#1FA855] px-6 text-sm font-bold text-white hover:bg-[#198e47] transition"
              >
                Falar no WhatsApp
              </a>
            ) : (
              <Link
                href="/login"
                className="inline-flex h-12 items-center rounded-xl border border-white/25 px-6 text-sm font-semibold text-[#FAF8F3] hover:bg-white/10 transition"
              >
                Já tenho conta
              </Link>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5 border-t border-white/10 pt-8 text-xs text-[#FAF8F3]/65">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[#85CED1]" />
              Dados isolados por barbearia
            </span>
            <a href="#como-funciona" className="hover:text-white">Como funciona</a>
            <a href="#o-painel" className="hover:text-white">O painel</a>
            <a href="#precos" className="hover:text-white">Planos</a>
            <a href="#duvidas" className="hover:text-white">Dúvidas</a>
            <Link href="/login" className="hover:text-white">Entrar</Link>
            <Link href="/privacidade" className="hover:text-white underline">Privacidade</Link>
            <Link href="/termos" className="hover:text-white underline">Termos</Link>
          </div>
          <p className="text-[11px] text-[#FAF8F3]/45">
            © 2026 Trimmu · Clareza, controle e alívio para quem vive de barbearia.
          </p>
        </div>
      </footer>

      <WhatsAppFloat
        whatsapp={config.whatsapp_suporte}
        horarioTexto={config.horario_atendimento}
        inicioHora={config.horario_inicio_hora}
        fimHora={config.horario_fim_hora}
        hideMobileBar={otherCtaVisible || modalOpen}
        onClickTeste={() => abrirLead("teste_gratis")}
        onTrackWhatsApp={(motivo) => track("clicou_whatsapp", { motivo })}
      />

      <LeadModal
        open={modalOpen}
        tipo={modalTipo}
        qtdInicial={qtdBarbeiros}
        varianteAb={varianteAb}
        origemUtm={origemUtm}
        onClose={() => setModalOpen(false)}
        onSuccess={(t) => track("enviou_lead", { tipo: t })}
      />

      <CookieConsentBanner onChange={setConsentGranted} />
    </div>
  );
}
