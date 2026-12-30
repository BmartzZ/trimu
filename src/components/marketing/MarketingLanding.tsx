"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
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

export interface SiteAvaliacao {
  id: string;
  nome_exibicao: string;
  barbearia_nome: string;
  estrelas: number;
  comentario: string;
}

const PAIN_STRIP = [
  {
    titulo: "Cadeira vazia que dói no caixa",
    texto: "Falta sem aviso e terça à tarde parada comem o lucro silenciosamente.",
  },
  {
    titulo: "Comissão feita no olho ou no caderno",
    texto: "Domingo perdido somando nota — e clima pesado na hora de pagar a equipe.",
  },
  {
    titulo: "Clube cheio sem saber se dá lucro",
    texto: "Cliente vem quatro vezes no mês, lota o sábado e você não sabe se sobrou.",
  },
];

const PRATICA_ITEMS = [
  {
    num: "01",
    titulo: "Chega de parar o degradê pra responder áudio no WhatsApp",
    texto:
      "Cada minuto parado no celular atrasa a cadeira e faz você perder quem mandou mensagem esperando resposta rápida. Com o link da sua barbearia, o cliente escolhe serviço, barbeiro e horário sozinho — mesmo de madrugada.",
  },
  {
    num: "02",
    titulo: "Acabou o clima pesado na hora de fechar comissão",
    texto:
      "Nada desgasta mais a equipe do que dúvida no pagamento. Na Trimmu, dono e barbeiro enxergam exatamente o mesmo número: produto calcula sobre o lucro, bebida fica em 0%, gorjeta não infla faturamento e nada fechado muda sem rastro.",
  },
  {
    num: "03",
    titulo: "Nunca mais chegue no dia 30 sem saber pra onde foi o dinheiro",
    texto:
      "Faturar bem não é a mesma coisa que sobrar no bolso. Quando você mistura caixa, taxa de cartão, imposto, custos fixos e desconto sem controle, a conta nunca fecha. Aqui você vê o que entrou, o que saiu e o que ficou.",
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
    q: "E se minha equipe achar difícil ou resistir pra usar?",
    a: "Fechar uma comanda leva poucos toques no celular, e cada barbeiro ganha transparência total da própria comissão e evolução. Além disso, a gente acompanha o começo junto com você.",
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
    q: "Vocês escondem comissão ou Clube em planos mais caros?",
    a: "Não. Todas as funções vêm liberadas desde a primeira faixa. Você paga pelo tamanho da equipe — sem taxa surpresa por módulo.",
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
      {/* 1. HEADER — CLARO, ENXUTO E LIMPO */}
      <header className="sticky top-0 z-30 border-b border-[#E5DCCB] bg-[#FAF8F3]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center transition hover:opacity-85"
            aria-label="Trimmu — início"
          >
            <TrimmuBrandMark
              size={34}
              variant="light"
              provisionalLabel="nome em validação"
            />
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-medium text-[#35332F]/80 md:flex">
            <a href="#como-funciona" className="transition hover:text-[#14555A]">
              Como funciona
            </a>
            <a href="#precos" className="transition hover:text-[#14555A]">
              Planos
            </a>
            <a href="#duvidas" className="transition hover:text-[#14555A]">
              Dúvidas
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="inline-flex h-10 items-center rounded-lg px-3 text-sm font-medium text-[#35332F] transition hover:bg-[#E5DCCB]/55"
            >
              Entrar
            </Link>
            <button
              type="button"
              onClick={() => abrirLead("teste_gratis")}
              className="inline-flex h-10 items-center rounded-lg bg-[#14555A] px-3.5 text-xs font-semibold text-[#FAF8F3] shadow-sm transition hover:bg-[#0E3C40] sm:px-4 sm:text-sm cursor-pointer"
            >
              Começar teste grátis
            </button>
          </div>
        </div>
      </header>

      {/* 2. HERO CLARA — #FAF8F3 + LINHO TRAMADO SUTIL */}
      <section className="relative overflow-hidden bg-[#FAF8F3] text-[#35332F]">
        <div className="marketing-linen-bg pointer-events-none absolute inset-0" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#85CED1] to-transparent" />

        <div className="relative mx-auto grid max-w-6xl gap-12 px-4 pt-10 pb-14 sm:px-6 sm:pt-14 sm:pb-16 lg:grid-cols-12 lg:items-center lg:gap-14">
          <div className="animate-mkt-rise space-y-6 lg:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#D4C9B6] bg-white/80 px-3.5 py-1.5 text-xs font-semibold text-[#14555A] shadow-2xs">
              <span className="h-2 w-2 rounded-full bg-[#85CED1]" />
              Nasceu dentro de {nomePiloto} · A partir de R$ {config.precos_json[0]?.preco ?? 50}/mês
            </span>

            <h1 className="font-display text-[2.35rem] font-extrabold leading-[1.06] tracking-[-0.035em] text-[#14555A] sm:text-[3.3rem] lg:text-[3.65rem]">
              {varianteAb === "B" ? (
                <>
                  Agenda cheia não paga conta.{" "}
                  <span className="aqua-highlight text-[#0E3C40]">
                    Veja quanto sobra de verdade.
                  </span>
                </>
              ) : (
                <>
                  Saiba quanto sobra no fim do dia —{" "}
                  <span className="aqua-highlight text-[#0E3C40]">
                    sem brigar por comissão.
                  </span>
                </>
              )}
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[#35332F]/85 sm:text-lg">
              O cliente marca pelo seu link em segundos. No fim do dia, o caixa e
              a comissão já fecham prontos — e o painel mostra quem sumiu e onde
              sobrou horário.
            </p>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
              <button
                ref={heroCtaRef}
                type="button"
                onClick={() => abrirLead("teste_gratis")}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#14555A] px-6 text-sm font-bold text-[#FAF8F3] shadow-[0_12px_28px_-12px_rgba(20,85,90,0.55)] transition hover:-translate-y-0.5 hover:bg-[#0E3C40] cursor-pointer"
              >
                Começar teste grátis
                <ArrowRight className="h-4 w-4 text-[#85CED1]" />
              </button>
              <button
                type="button"
                onClick={() => abrirLead("personalizado")}
                className="inline-flex h-12 items-center justify-center rounded-xl border border-[#D4C9B6] bg-white px-5 text-sm font-semibold text-[#14555A] transition hover:border-[#14555A]/55 hover:bg-[#E5DCCB]/25 cursor-pointer"
              >
                Falar com o nosso time
              </button>
            </div>

            <div className="grid max-w-xl gap-4 border-t border-[#D9CFBD] pt-6 sm:grid-cols-3">
              <div>
                <p className="text-sm font-bold text-[#14555A]">Fechamento claro</p>
                <p className="mt-0.5 text-xs leading-snug text-[#35332F]/75">
                  Serviço, produto e clube sem planilha paralela
                </p>
              </div>
              <div>
                <p className="text-sm font-bold text-[#14555A]">Alerta de retorno</p>
                <p className="mt-0.5 text-xs leading-snug text-[#35332F]/75">
                  Lista pronta de quem sumiu ou faltou demais
                </p>
              </div>
              <div>
                <p className="text-sm font-bold text-[#14555A]">1 link na bio</p>
                <p className="mt-0.5 text-xs leading-snug text-[#35332F]/75">
                  Cliente marca sozinho direto pelo celular
                </p>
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
      </section>

      {/* 3. FAIXA DE CONTRASTE — DORES REAIS (PETRÓLEO #14555A) */}
      <section className="relative overflow-hidden bg-[#14555A] text-[#FAF8F3]">
        <div className="marketing-grid-bg pointer-events-none absolute inset-0 opacity-70" />
        <div className="relative mx-auto max-w-6xl px-4 py-10 sm:px-6">
          <div className="grid gap-6 md:grid-cols-3">
            {PAIN_STRIP.map((item) => (
              <div key={item.titulo} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#85CED1]/20 text-[#85CED1]">
                  <AlertCircle className="h-4 w-4" />
                </span>
                <div>
                  <p className="font-display text-base font-bold leading-snug text-[#FAF8F3]">
                    {item.titulo}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#FAF8F3]/80">
                    {item.texto}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. COMO FUNCIONA — FUNDO BRANCO LIMPO */}
      <section id="como-funciona" className="bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl space-y-2 text-center">
            <p className="text-xs font-bold uppercase tracking-wider text-[#14555A]">
              Como funciona
            </p>
            <h2 className="font-display text-3xl font-bold tracking-[-0.025em] text-[#0E3C40] sm:text-4xl">
              Você corta sem parar a máquina. O resto se resolve.
            </h2>
            <p className="text-sm text-[#35332F]/80">
              Menos áudio acumulado no WhatsApp, zero horário encavalado e conta batida no fim do dia.
            </p>
          </div>

          <div className="no-scrollbar mt-10 flex gap-4 overflow-x-auto pb-2 snap-x md:grid md:grid-cols-3 md:overflow-visible">
            {[
              {
                etapa: "1. Chama",
                titulo: "Fim da espera no WhatsApp",
                texto:
                  "Seu cliente abre o link na bio, vê fotos reais dos cortes e escolhe 1 ou mais serviços sem ficar esperando você largar a máquina.",
                chip: "Link exclusivo da sua loja",
              },
              {
                etapa: "2. Marca",
                titulo: "Adeus horário encavalado no sábado",
                texto:
                  "A agenda já cai no primeiro dia livre, respeita almoço, folgas e bloqueios e trava dois clientes no mesmo horário.",
                chip: "Sem choque de agenda",
              },
              {
                etapa: "3. Organiza",
                titulo: "Caixa e comissão prontos às 19h",
                texto:
                  "Fechou a comanda, já separou o que é do barbeiro, o que fica na casa, taxa, bebida (0%) e gorjeta à parte.",
                chip: "Fim da planilha de domingo",
              },
            ].map((c) => (
              <div
                key={c.etapa}
                className="flex w-72 shrink-0 snap-start flex-col justify-between gap-4 rounded-3xl border border-[#E5DCCB] bg-[#FAF8F3] p-6 shadow-xs transition hover:border-[#14555A]/40 md:w-auto"
              >
                <div className="space-y-2.5">
                  <span className="inline-flex rounded-full bg-[#14555A] px-3 py-1 text-[11px] font-bold text-[#FAF8F3]">
                    {c.etapa}
                  </span>
                  <h3 className="font-display text-xl font-bold leading-tight text-[#0E3C40]">
                    {c.titulo}
                  </h3>
                  <p className="text-sm leading-relaxed text-[#35332F]/82">
                    {c.texto}
                  </p>
                </div>
                <p className="border-t border-[#D9CFBD] pt-3 text-xs font-semibold text-[#14555A]">
                  <span className="mr-1.5 text-[#58A8AC]">✓</span>
                  {c.chip}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-2 text-center text-[11px] text-[#35332F]/60 md:hidden">
            Deslize para o lado →
          </p>
        </div>
      </section>

      {/* 5. DORES DA BANCADA + ACORDEÃO — FUNDO LINHO #E5DCCB */}
      <section className="marketing-linen-bg border-y border-[#D9CFBD] bg-[#E5DCCB]/45 py-16 sm:py-20">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:items-center">
          <div className="space-y-4 lg:col-span-5">
            <p className="text-xs font-bold uppercase tracking-wider text-[#14555A]">
              A dor de quem toca a casa
            </p>
            <h2 className="font-display text-3xl font-bold leading-[1.08] tracking-[-0.025em] text-[#0E3C40] sm:text-4xl">
              Trabalhar o dia inteiro e não saber quanto sobrou cansa.
            </h2>
            <p className="text-sm leading-relaxed text-[#35332F]/85 sm:text-base">
              Quando agenda, comanda, comissão e Clube ficam picados entre papel,
              WhatsApp e planilha, o prejuízo aparece só quando o caixa aperta.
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
                      : "border-[#D4C9B6] bg-[#FAF8F3]/90 hover:bg-white"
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
                      <span className="font-display text-base font-bold leading-snug text-[#0E3C40]">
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

      {/* 6. O OUTRO LADO DO BALCÃO — #FAF8F3 COM CARD BRANCO DESTACADO */}
      <section id="o-painel" className="bg-[#FAF8F3] py-16 sm:py-20">
        <div className="mx-auto max-w-6xl space-y-8 px-4 sm:px-6">
          <div className="mx-auto max-w-2xl space-y-2 text-center">
            <p className="text-xs font-bold uppercase tracking-wider text-[#14555A]">
              O outro lado do balcão
            </p>
            <h2 className="font-display text-3xl font-bold tracking-[-0.025em] text-[#0E3C40] sm:text-4xl">
              Não é gráfico bonito pra confundir. É resposta pra agir hoje.
            </h2>
            <p className="text-sm text-[#35332F]/80">
              Clique nas abas abaixo e veja como a Trimmu aponta onde está o dinheiro parado.
            </p>
          </div>

          <PanelDemoShowcase />
        </div>
      </section>

      {/* 7. PARA SUA BARBEARIA (3 PERFIS) — FUNDO LINHO SUAVE */}
      <section className="border-t border-[#E5DCCB] bg-[#E5DCCB]/35 py-14 sm:py-16">
        <div className="mx-auto max-w-6xl space-y-7 px-4 sm:px-6">
          <div className="text-center">
            <p className="text-xs font-bold uppercase tracking-wider text-[#14555A]">
              Feita para o seu momento
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {[
              {
                icon: User,
                eyebrow: "01 · Autônomo",
                titulo: "Pra quem corta, atende e cobra sozinho",
                desc: "Não dá pra perder cliente porque demorou 20 minutos pra responder. Organize a agenda e pare de misturar seu dinheiro pessoal com o da loja.",
              },
              {
                icon: Users,
                eyebrow: "02 · Equipe",
                titulo: "Pra quem cansou de discutir comissão",
                desc: "Agenda lado a lado, rodízio justo, comissão idêntica para os dois lados e cálculo de produto sobre o lucro real.",
              },
              {
                icon: Building2,
                eyebrow: "03 · Mais de uma casa",
                titulo: "Pra quem não consegue estar em todo lugar",
                desc: "Unidades isoladas no banco de dados, metas separadas por barbeiro e visão rápida de onde precisa de atenção.",
              },
            ].map((p) => {
              const Icon = p.icon;
              return (
                <div
                  key={p.eyebrow}
                  className="space-y-2.5 rounded-2xl border border-[#D4C9B6] bg-white p-6 shadow-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#14555A]">
                      {p.eyebrow}
                    </span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#85CED1]/20 text-[#14555A]">
                      <Icon className="h-4 w-4" />
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-bold leading-snug text-[#0E3C40]">
                    {p.titulo}
                  </h3>
                  <p className="text-sm leading-relaxed text-[#35332F]/82">
                    {p.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 8. COMPARATIVO — ÂNCORA ESCURA PETRÓLEO #0E3C40 */}
      <section className="relative overflow-hidden bg-[#0E3C40] py-16 text-[#FAF8F3] sm:py-20">
        <div className="marketing-grid-bg pointer-events-none absolute inset-0 opacity-75" />
        <div className="relative mx-auto max-w-5xl space-y-9 px-4 sm:px-6">
          <div className="space-y-2 text-center">
            <p className="text-xs font-bold uppercase tracking-wider text-[#85CED1]">
              O custo de continuar no improviso
            </p>
            <h2 className="font-display text-3xl font-bold tracking-[-0.025em] sm:text-4xl">
              Sem a Trimmu vs. Com a Trimmu
            </h2>
            <p className="text-sm text-[#FAF8F3]/78">
              Sem esconder comissão, caixa ou Clube atrás de um plano caro.
            </p>
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            <div className="space-y-3.5 rounded-3xl border border-white/15 bg-white/[0.06] p-6 backdrop-blur-xs sm:p-7">
              <p className="text-xs font-bold uppercase tracking-wider text-[#E5DCCB]/80">
                No improviso hoje
              </p>
              {[
                "Parar o corte para responder áudio no WhatsApp",
                "Cruzar agenda com planilha no domingo à noite",
                "Clima pesado toda semana por dúvida na comissão",
                "Clube lotando o sábado sem saber se pagou a conta",
                "Perder cliente fiel sem nem perceber que ele sumiu",
              ].map((t) => (
                <p key={t} className="flex items-start gap-2.5 text-sm text-[#FAF8F3]/85">
                  <X className="mt-0.5 h-4 w-4 shrink-0 text-[#F2A7A0]" />
                  <span>{t}</span>
                </p>
              ))}
            </div>
            <div className="relative space-y-3.5 overflow-hidden rounded-3xl border-2 border-[#85CED1] bg-[#FAF8F3] p-6 text-[#35332F] shadow-2xl sm:p-7">
              <p className="text-xs font-bold uppercase tracking-wider text-[#14555A]">
                Com a Trimmu
              </p>
              {[
                "Cliente agenda sozinho 24h direto pelo link",
                "Caixa e comissão fechados no mesmo segundo",
                "Dono e barbeiro olham o mesmo número auditado",
                "Clube com regra clara, vencimento e extras pagos",
                "Lista pronta pra chamar quem sumiu no WhatsApp",
              ].map((t) => (
                <p key={t} className="flex items-start gap-2.5 text-sm font-medium text-[#0E3C40]">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#14555A] text-[#85CED1]">
                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                  </span>
                  <span>{t}</span>
                </p>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 9. CALCULADORA DUPLA — FUNDO #FAF8F3 + CARD BRANCO */}
      <section id="calculadora" className="bg-[#FAF8F3] py-16 sm:py-20">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <DualCalculator
            onUsou={() => {
              if (!trackedCalcRef.current) {
                trackedCalcRef.current = true;
                track("usou_calculadora");
              }
            }}
            onClickCta={() => abrirLead("teste_gratis")}
          />
        </div>
      </section>

      {/* 10. CLUBE + MIGRAÇÃO — FUNDO LINHO #E5DCCB */}
      <section className="marketing-linen-bg border-y border-[#D9CFBD] bg-[#E5DCCB]/40 py-16 sm:py-20">
        <div className="mx-auto max-w-6xl space-y-6 px-4 sm:px-6">
          <div className="space-y-5 rounded-3xl border border-[#D4C9B6] bg-white p-6 shadow-xs sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#14555A]">
                  <Crown className="h-3.5 w-3.5" />
                  Clube que dá lucro
                </p>
                <h2 className="font-display mt-1 text-2xl font-bold tracking-[-0.02em] text-[#0E3C40] sm:text-3xl">
                  Pare de recomeçar o faturamento do zero todo dia 1º
                </h2>
              </div>
            </div>
            <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["1. Crie o plano", "Valor mensal, validade e quais serviços entram."],
                ["2. Reconhece sozinho", "Assinante ativo já cai zerado na comanda com motivo Clube."],
                ["3. Sem dar prejuízo", "Produtos, bebidas e serviços fora do plano continuam pagos."],
                ["4. Rateio sem briga", "Comissão pra quem vendeu ou proporcional às visitas."],
              ].map(([t, d]) => (
                <div key={t} className="rounded-xl border border-[#E5DCCB] bg-[#FAF8F3] p-4">
                  <p className="font-display text-sm font-bold text-[#0E3C40]">{t}</p>
                  <p className="mt-1 leading-relaxed text-[#35332F]/82">{d}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-between gap-6 rounded-3xl bg-[#14555A] p-6 text-[#FAF8F3] shadow-md sm:flex-row sm:items-center sm:p-8">
            <div className="max-w-2xl space-y-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#85CED1]">
                <RefreshCw className="h-3.5 w-3.5" />
                Medo de trocar e perder cliente?
              </span>
              <h2 className="font-display text-2xl font-bold tracking-[-0.02em] sm:text-3xl">
                A gente ajuda você a trazer sua lista.
              </h2>
              <p className="text-sm leading-relaxed text-[#FAF8F3]/85">
                {config.texto_migracao}
              </p>
            </div>
            <button
              type="button"
              onClick={() => abrirLead("teste_gratis")}
              className="h-12 shrink-0 rounded-xl bg-[#85CED1] px-5 text-sm font-bold text-[#0E3C40] transition hover:bg-[#9cd9dc] cursor-pointer"
            >
              Conversar sobre migração
            </button>
          </div>

          {mostrarAvaliacoes && (
            <div className="space-y-4 rounded-3xl border border-[#D4C9B6] bg-white p-6">
              <h3 className="font-display text-center text-2xl font-bold text-[#0E3C40]">
                Quem usa a Trimmu no dia a dia
              </h3>
              <div className="no-scrollbar flex gap-4 overflow-x-auto pb-2 snap-x">
                {avaliacoes.map((av) => (
                  <div
                    key={av.id}
                    className="w-80 shrink-0 snap-start space-y-3 rounded-2xl border border-[#E5DCCB] bg-[#FAF8F3] p-5"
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
        </div>
      </section>

      {/* 11. PLANOS — FUNDO BRANCO LIMPO */}
      <section id="precos" className="bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="space-y-2 text-center">
            <p className="text-xs font-bold uppercase tracking-wider text-[#14555A]">
              Planos e investimento
            </p>
            <h2 className="font-display text-3xl font-bold tracking-[-0.025em] text-[#0E3C40] sm:text-4xl">
              A partir de R$ {config.precos_json[0]?.preco ?? 50},00 por mês
            </h2>
            <p className="text-sm text-[#35332F]/80">
              Menos que um corte e barba por mês pra saber o número real da sua casa. Todas as funções liberadas.
            </p>
          </div>

          <div className="mt-8 space-y-5 rounded-3xl border border-[#D4C9B6] bg-[#FAF8F3] p-6 shadow-xs sm:p-8">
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
                      ? "border-[#14555A] bg-[#14555A] text-[#FAF8F3] shadow-xs"
                      : "border-[#D4C9B6] bg-white text-[#35332F] hover:border-[#14555A]/60"
                  }`}
                >
                  {n === 6 ? "6+" : n}
                </button>
              ))}
            </div>

            <div className="flex flex-col justify-between gap-5 border-t border-[#D9CFBD] pt-6 sm:flex-row sm:items-center">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#14555A]">
                  {precoInfo.label} · Tudo incluso
                </p>
                <p className="font-display mt-1 text-4xl font-extrabold tabular-nums tracking-[-0.03em] text-[#0E3C40] sm:text-[2.75rem]">
                  {precoInfo.sobConsulta
                    ? config.preco_acima_texto
                    : formatReais(precoInfo.preco!)}
                  {!precoInfo.sobConsulta && (
                    <span className="font-sans text-base font-medium text-[#35332F]/65">/mês</span>
                  )}
                </p>
                <p className="mt-1 text-xs text-[#35332F]/75">
                  Sem cartão para começar • Sem fidelidade • Sem taxa por função
                </p>
              </div>
              <button
                ref={pricingCtaRef}
                type="button"
                onClick={() =>
                  abrirLead(precoInfo.sobConsulta ? "personalizado" : "teste_gratis")
                }
                className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#14555A] px-6 text-sm font-bold text-[#FAF8F3] transition hover:bg-[#0E3C40] cursor-pointer"
              >
                {precoInfo.sobConsulta ? "Falar com o nosso time" : "Começar teste grátis"}
                <ArrowRight className="h-4 w-4 text-[#85CED1]" />
              </button>
            </div>
          </div>

          <div className="mt-4 flex flex-col justify-between gap-4 rounded-2xl border border-[#D4C9B6] bg-[#E5DCCB]/35 p-5 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-bold text-[#0E3C40]">
                Mais de 5 barbeiros, mais de uma unidade ou acompanhamento próximo?
              </p>
              <p className="mt-0.5 text-xs text-[#35332F]/82">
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
              className="h-10 shrink-0 rounded-xl border border-[#14555A] bg-white px-4 text-xs font-bold text-[#14555A] transition hover:bg-[#14555A] hover:text-white cursor-pointer"
            >
              Falar com o nosso time
            </button>
          </div>
        </div>
      </section>

      {/* 12. DÚVIDAS — FUNDO #FAF8F3 */}
      <section id="duvidas" className="border-t border-[#E5DCCB] bg-[#FAF8F3] py-16 sm:py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="mb-8 space-y-2 text-center">
            <p className="text-xs font-bold uppercase tracking-wider text-[#14555A]">
              Tire o pé atrás
            </p>
            <h2 className="font-display text-3xl font-bold tracking-[-0.025em] text-[#0E3C40] sm:text-4xl">
              O que perguntam antes de trocar
            </h2>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {FAQ_ITEMS.map((item, idx) => {
              const open = faqOpen === idx;
              return (
                <div
                  key={item.q}
                  className={`h-fit overflow-hidden rounded-2xl border bg-white transition ${
                    open ? "border-[#14555A]/50 shadow-xs" : "border-[#E5DCCB]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setFaqOpen(open ? null : idx)}
                    className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left text-sm font-bold text-[#0E3C40] cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#14555A] transition ${
                        open ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  {open && (
                    <p className="border-t border-[#E5DCCB]/75 px-5 py-3.5 text-sm leading-relaxed text-[#35332F]/85">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 13. CTA FINAL FORTE + RODAPÉ INSTITUCIONAL */}
      <footer className="relative overflow-hidden bg-[#0E3C40] py-16 pb-28 text-[#FAF8F3] sm:pb-16">
        <div className="marketing-grid-bg pointer-events-none absolute inset-0 opacity-70" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#85CED1] to-transparent opacity-80" />
        <div className="relative mx-auto max-w-4xl space-y-5 px-4 text-center sm:px-6">
          <div className="flex justify-center">
            <TrimmuBrandMark
              size={38}
              variant="dark"
              provisionalLabel="nome em validação"
            />
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#85CED1]/30 bg-[#85CED1]/12 px-3 py-1 text-xs font-semibold text-[#85CED1]">
            <Bell className="h-3.5 w-3.5" />
            Pronto para testar na sua rotina
          </span>
          <h2 className="font-display text-3xl font-extrabold leading-[1.08] tracking-[-0.03em] sm:text-5xl">
            Pare de trabalhar o dia inteiro e chegar no domingo sem saber quanto sobrou.
          </h2>
          <p className="mx-auto max-w-xl text-sm leading-relaxed text-[#FAF8F3]/82 sm:text-base">
            Comece com a ajuda do nosso time — sem cartão, sem fidelidade e com
            todos os dados da sua barbearia sempre seus.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-1">
            <button
              ref={finalCtaRef}
              type="button"
              onClick={() => abrirLead("teste_gratis")}
              className="inline-flex h-12 items-center gap-2 rounded-xl bg-[#85CED1] px-6 text-sm font-bold text-[#0E3C40] transition hover:bg-[#9cd9dc] cursor-pointer"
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
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-[#1FA855] px-6 text-sm font-bold text-white transition hover:bg-[#198e47]"
              >
                Falar no WhatsApp
              </a>
            ) : (
              <Link
                href="/login"
                className="inline-flex h-12 items-center rounded-xl border border-white/25 px-6 text-sm font-semibold text-[#FAF8F3] transition hover:bg-white/10"
              >
                Já tenho conta
              </Link>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5 border-t border-white/10 pt-8 text-xs text-[#FAF8F3]/68">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[#85CED1]" />
              Dados isolados por barbearia
            </span>
            <a href="#como-funciona" className="hover:text-white">Como funciona</a>
            <a href="#o-painel" className="hover:text-white">O painel</a>
            <a href="#precos" className="hover:text-white">Planos</a>
            <a href="#duvidas" className="hover:text-white">Dúvidas</a>
            <Link href="/login" className="hover:text-white">Entrar</Link>
            <Link href="/privacidade" className="underline hover:text-white">Privacidade</Link>
            <Link href="/termos" className="underline hover:text-white">Termos</Link>
          </div>
          <p className="text-[11px] text-[#FAF8F3]/48">
            © 2026 Trimmu (nome em validação) · Clareza, controle e alívio para quem vive de barbearia.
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
