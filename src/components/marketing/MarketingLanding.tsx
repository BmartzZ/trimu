"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarCheck2,
  Check,
  ChevronDown,
  Crown,
  LineChart,
  MessageCircle,
  Package,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  Wallet,
} from "lucide-react";
import {
  calcularPerdaFaltas,
  calcularPrecoPorBarbeiros,
  deveMostrarAvaliacoesSite,
  type SiteConfigData,
} from "@/lib/marketing-config";
import { LeadModal, type UtmData } from "@/components/marketing/LeadModal";
import { WhatsAppFloat } from "@/components/marketing/WhatsAppFloat";
import { CookieConsentBanner } from "@/components/marketing/CookieConsentBanner";

export interface SiteAvaliacao {
  id: string;
  nome_exibicao: string;
  barbearia_nome: string;
  estrelas: number;
  comentario: string;
}

const FAQ_ITEMS = [
  {
    q: "Tem fidelidade ou multa para cancelar?",
    a: "Não. Sem fidelidade e sem multa. Você cancela quando quiser e seus dados continuam sendo seus — com exportação completa em Excel ou JSON.",
  },
  {
    q: "Os dados da minha barbearia e dos meus clientes ficam seguros?",
    a: "Sim. Cada barbearia fica totalmente isolada, com acesso protegido, registro de auditoria em ações sensíveis e backup. Nome, telefone e histórico dos seus clientes nunca são compartilhados.",
  },
  {
    q: "E se eu já uso outro aplicativo? Vou perder minha agenda?",
    a: "A gente ajuda você a trazer sua lista de clientes com conferência antes de salvar. Os horários já marcados no app antigo terminam naturalmente em cerca de uma semana, enquanto os novos já caem no seu link da Trimmu.",
  },
  {
    q: "Como funcionam as formas de pagamento da assinatura?",
    a: "Nesta fase inicial de validação, o acesso é liberado pelo nosso time após uma conversa rápida no WhatsApp. Aceitamos Pix e cartão mensalmente, conforme o tamanho da equipe.",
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

  // Calculadora de faltas
  const [faltasMes, setFaltasMes] = useState(12);
  const [valorMedio, setValorMedio] = useState(60);
  const trackedCalcRef = useRef(false);

  // Preço dinâmico (1–10+)
  const [qtdBarbeiros, setQtdBarbeiros] = useState(2);

  // Modal de Lead
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTipo, setModalTipo] = useState<"teste_gratis" | "personalizado">("teste_gratis");

  // Vídeo lazy
  const [videoAtivo, setVideoAtivo] = useState(false);

  // FAQ accordion
  const [faqOpen, setFaqOpen] = useState<number | null>(0);

  // Controle da barra fixa mobile via IntersectionObserver
  const heroCtaRef = useRef<HTMLButtonElement>(null);
  const pricingCtaRef = useRef<HTMLButtonElement>(null);
  const [otherCtaVisible, setOtherCtaVisible] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const sp = new URLSearchParams(window.location.search);
      const vParam = sp.get("v")?.toUpperCase();
      if (vParam === "A" || vParam === "B") {
        setVarianteAb(vParam);
      } else {
        setVarianteAb(Math.random() < 0.5 ? "A" : "B");
      }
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
      { threshold: 0.25 }
    );
    if (heroCtaRef.current) io.observe(heroCtaRef.current);
    if (pricingCtaRef.current) io.observe(pricingCtaRef.current);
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

  const perda = useMemo(
    () => calcularPerdaFaltas(faltasMes, valorMedio),
    [faltasMes, valorMedio]
  );

  const precoInfo = useMemo(
    () => calcularPrecoPorBarbeiros(qtdBarbeiros, config.precos_json),
    [qtdBarbeiros, config.precos_json]
  );

  const mostrarAvaliacoes = deveMostrarAvaliacoesSite(avaliacoes.length);
  const nomePiloto = config.mostrar_nome_piloto ? config.nome_piloto : "uma barbearia real";

  return (
    <div className="min-h-dvh bg-[#FAF8F3] text-[#35332F] selection:bg-[#85CED1]/40">
      {/* 1. TOPO FIXO */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0E3C40]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link href="/marketing" className="flex items-center gap-2.5 text-[#FAF8F3]">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#85CED1]/50 bg-[#14555A] text-sm font-black tracking-tighter text-[#FAF8F3]">
              T
            </span>
            <span className="text-lg font-bold tracking-tight">
              Trimmu<span className="text-[#85CED1]">.</span>
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="inline-flex h-9 items-center rounded-lg px-3 text-xs font-semibold text-[#FAF8F3]/90 hover:bg-white/10 transition sm:text-sm"
            >
              Entrar
            </Link>
            <button
              type="button"
              onClick={() => abrirLead("teste_gratis")}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#85CED1] px-3.5 text-xs font-bold text-[#0E3C40] hover:bg-[#9cd9dc] transition sm:px-4 sm:text-sm cursor-pointer"
            >
              Começar teste grátis
            </button>
          </div>
        </div>
      </header>

      {/* 2. ABERTURA (HERO) — Petróleo escuro + Aqua Splash */}
      <section className="relative overflow-hidden bg-[#0E3C40] text-[#FAF8F3]">
        {config.hero_foto_url && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={config.hero_foto_url}
            alt="Interior de barbearia parceira"
            className="absolute inset-0 h-full w-full object-cover opacity-20"
          />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0E3C40]/70 via-[#0E3C40]/85 to-[#14555A]" />
        <div className="relative mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-12 lg:items-center">
          <div className="space-y-5 lg:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#85CED1]/35 bg-[#85CED1]/10 px-3.5 py-1 text-xs font-semibold text-[#85CED1]">
              <Sparkles className="h-3.5 w-3.5" />
              Feito dentro de uma barbearia real
            </span>

            <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-5xl sm:leading-[1.08]">
              {varianteAb === "B" ? (
                <>
                  Os outros mostram o número.{" "}
                  <span className="text-[#85CED1]">
                    A gente mostra o que fazer com ele.
                  </span>
                </>
              ) : (
                <>
                  O sistema que nasceu dentro de uma barbearia.{" "}
                  <span className="text-[#85CED1]">
                    Agenda, comanda e comissão em um só lugar.
                  </span>
                </>
              )}
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-[#FAF8F3]/82 sm:text-lg">
              Para o dono que trabalha o dia inteiro e quer terminar a semana
              sabendo exatamente quanto entrou, o que é de cada barbeiro e
              quanto sobrou de verdade.
            </p>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
              <button
                ref={heroCtaRef}
                type="button"
                onClick={() => abrirLead("teste_gratis")}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#85CED1] px-6 text-sm font-bold text-[#0E3C40] shadow-lg transition hover:bg-[#9cd9dc] cursor-pointer"
              >
                Começar teste grátis
                <ArrowRight className="h-4 w-4" />
              </button>
              <a
                href="#calculadora"
                className="inline-flex h-12 items-center justify-center rounded-xl border border-white/25 px-5 text-sm font-semibold text-[#FAF8F3] hover:bg-white/10 transition"
              >
                Simular quanto sai em faltas
              </a>
            </div>
            <p className="text-xs text-[#FAF8F3]/65">
              A partir de R$ 50,00/mês · Sem fidelidade · Cancele quando quiser
            </p>
          </div>

          {/* Espaço reservado p/ vídeo horizontal (até 1 min) com lazy load */}
          <div className="lg:col-span-5">
            <div className="relative aspect-video overflow-hidden rounded-2xl border border-[#85CED1]/30 bg-[#092629] shadow-2xl">
              {videoAtivo && config.hero_video_url ? (
                <video
                  src={config.hero_video_url}
                  controls
                  autoPlay
                  playsInline
                  className="h-full w-full object-cover"
                >
                  {config.hero_video_legenda_url && (
                    <track
                      kind="subtitles"
                      srcLang="pt"
                      label="Português"
                      src={config.hero_video_legenda_url}
                      default
                    />
                  )}
                </video>
              ) : (
                <div className="flex h-full flex-col justify-between p-5">
                  <div className="flex items-center justify-between text-[11px] text-[#85CED1]">
                    <span className="font-semibold">Prévia do painel (dados fictícios)</span>
                    <span className="rounded bg-white/10 px-2 py-0.5 text-white/80">1 min</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-xl bg-white/8 p-3">
                      <p className="text-[10px] text-white/65">Hoje</p>
                      <p className="mt-1 text-base font-bold tabular-nums">12</p>
                    </div>
                    <div className="rounded-xl bg-white/8 p-3">
                      <p className="text-[10px] text-white/65">Previsto</p>
                      <p className="mt-1 text-base font-bold tabular-nums text-[#85CED1]">
                        R$ 1.840
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/8 p-3">
                      <p className="text-[10px] text-white/65">Para chamar</p>
                      <p className="mt-1 text-base font-bold tabular-nums">3</p>
                    </div>
                  </div>
                  {config.hero_video_url ? (
                    <button
                      type="button"
                      onClick={() => {
                        setVideoAtivo(true);
                        track("viu_video");
                      }}
                      className="mx-auto inline-flex items-center gap-2 rounded-full bg-[#85CED1] px-4 py-2 text-xs font-bold text-[#0E3C40] hover:bg-[#9cd9dc] cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Assistir em 1 minuto
                    </button>
                  ) : (
                    <p className="text-center text-[11px] text-white/60">
                      Vídeo de apresentação entra aqui em breve
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 3. NOSSA HISTÓRIA + TELAS SIMULADAS (DADOS FICTÍCIOS) */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
          <div className="space-y-4 lg:col-span-5">
            <p className="text-xs font-bold uppercase tracking-wider text-[#14555A]">
              Nossa história
            </p>
            <h2 className="text-2xl font-bold tracking-tight text-[#0E3C40] sm:text-3xl">
              Clareza, controle e alívio no fim do dia.
            </h2>
            <p className="text-sm leading-relaxed text-[#35332F]/85 sm:text-base">
              A Trimmu nasceu dentro da rotina de {nomePiloto} — onde conferir
              comanda, comissão e quem sumiu tomava tempo toda semana. Em vez de
              encher a tela de gráfico difícil, criamos um jeito direto: abrir o
              celular e já saber o próximo passo.
            </p>
            {config.mostrar_resultado_piloto && config.resultado_piloto_texto && (
              <div className="rounded-2xl border border-[#85CED1] bg-[#85CED1]/15 p-4 text-sm font-medium text-[#0E3C40]">
                {config.resultado_piloto_texto}
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3 lg:col-span-7">
            <div className="rounded-2xl border border-[#E5DCCB] bg-white p-4 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#14555A]">
                Terça à tarde
              </p>
              <p className="mt-2 text-lg font-bold text-[#0E3C40]">
                4 horários vagos
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#35332F]/80">
                &ldquo;Sua terça está livre. Quer chamar 8 clientes?&rdquo;
              </p>
            </div>
            <div className="rounded-2xl border border-[#E5DCCB] bg-white p-4 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#14555A]">
                Comissão clara
              </p>
              <p className="mt-2 text-lg font-bold tabular-nums text-[#0E3C40]">
                R$ 1.240,00
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#35332F]/80">
                Dono e barbeiro olham exatamente o mesmo número.
              </p>
            </div>
            <div className="rounded-2xl border border-[#E5DCCB] bg-[#E5DCCB]/45 p-4 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#14555A]">
                Cliente sumido
              </p>
              <p className="mt-2 text-lg font-bold text-[#0E3C40]">
                João há 40 dias
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#35332F]/80">
                1 toque para mandar mensagem pronta no WhatsApp.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 4. CALCULADORA DE FALTAS */}
      <section id="calculadora" className="border-y border-[#E5DCCB] bg-[#E5DCCB]/35 py-16 sm:py-20">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <div className="rounded-3xl border border-[#D4C9B6] bg-[#FAF8F3] p-6 shadow-sm sm:p-8">
            <div className="grid gap-8 md:grid-cols-2 md:items-center">
              <div className="space-y-4">
                <p className="text-xs font-bold uppercase tracking-wider text-[#14555A]">
                  Calculadora de faltas
                </p>
                <h2 className="text-2xl font-bold tracking-tight text-[#0E3C40]">
                  Quanto deixa de entrar com faltas sem aviso?
                </h2>
                <div className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-[#35332F]">
                      Faltas por mês na barbearia
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      value={faltasMes}
                      onChange={(e) => {
                        setFaltasMes(Number(e.target.value));
                        if (!trackedCalcRef.current) {
                          trackedCalcRef.current = true;
                          track("usou_calculadora");
                        }
                      }}
                      className="h-11 w-full rounded-xl border border-[#D4C9B6] bg-white px-3.5 text-sm font-semibold tabular-nums focus:border-[#14555A] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-[#35332F]">
                      Valor médio do atendimento (R$)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={5000}
                      value={valorMedio}
                      onChange={(e) => {
                        setValorMedio(Number(e.target.value));
                        if (!trackedCalcRef.current) {
                          trackedCalcRef.current = true;
                          track("usou_calculadora");
                        }
                      }}
                      className="h-11 w-full rounded-xl border border-[#D4C9B6] bg-white px-3.5 text-sm font-semibold tabular-nums focus:border-[#14555A] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-4 rounded-2xl bg-[#14555A] p-6 text-[#FAF8F3]">
                <div>
                  <p className="text-xs uppercase tracking-wider text-[#85CED1]">
                    Deixam de entrar por mês
                  </p>
                  <p className="mt-1 text-3xl font-bold tabular-nums sm:text-4xl">
                    {formatReais(perda.mensal)}
                  </p>
                </div>
                <div className="border-t border-white/15 pt-3 text-sm text-[#FAF8F3]/85">
                  Em 12 meses, isso soma{" "}
                  <strong className="tabular-nums text-[#85CED1]">
                    {formatReais(perda.anual)}
                  </strong>
                  .
                </div>
                <p className="text-[11px] leading-snug text-[#FAF8F3]/65">
                  Não prometemos zerar todas as faltas — mostramos o número real
                  para você agir com antecedência e alerta de faltas repetidas.
                </p>
                <button
                  type="button"
                  onClick={() => abrirLead("teste_gratis")}
                  className="h-11 w-full rounded-xl bg-[#85CED1] text-sm font-bold text-[#0E3C40] hover:bg-[#9cd9dc] transition cursor-pointer"
                >
                  Quero reduzir minhas faltas
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. O QUE RESOLVE */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#14555A]">
            O que resolve no dia a dia
          </p>
          <h2 className="text-2xl font-bold tracking-tight text-[#0E3C40] sm:text-3xl">
            Tudo que a barbearia precisa, sem complicar a equipe.
          </h2>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: CalendarCheck2,
              titulo: "Agenda com link próprio",
              desc: "Seu cliente marca em segundos pelo celular, sem criar senha. Falta e cancelamento ficam registrados.",
            },
            {
              icon: Wallet,
              titulo: "Comissão sem discussão",
              desc: "Cada barbeiro vê exatamente quanto fez em serviços, produtos e gorjetas. Fechamento rápido e limpo.",
            },
            {
              icon: LineChart,
              titulo: "Dinheiro claro",
              desc: "Separa o que entrou, taxa de cartão, imposto, custos fixos e o que sobra de verdade no fim do mês.",
            },
            {
              icon: Crown,
              titulo: "Clube que dá lucro",
              desc: "Controle mensalidade, vencimento, visitas e rateio de comissão — sem lotar o sábado no prejuízo.",
            },
            {
              icon: Package,
              titulo: "Produtos e estoque",
              desc: "Comissão calculada sobre a margem do produto (bebida com 0%), com alerta quando o estoque está baixo.",
            },
            {
              icon: MessageCircle,
              titulo: "Cliente que volta",
              desc: "Identifica quem sumiu e já deixa a mensagem pronta para chamar no WhatsApp em 1 toque.",
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.titulo}
                className="rounded-2xl border border-[#E5DCCB] bg-white p-5 transition hover:border-[#85CED1]"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#85CED1]/22 text-[#14555A]">
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-3.5 text-base font-bold text-[#0E3C40]">
                  {item.titulo}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#35332F]/80">
                  {item.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 6. TROCA DE SISTEMA */}
      <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <div className="flex flex-col justify-between gap-6 rounded-3xl border border-[#D4C9B6] bg-[#E5DCCB]/45 p-6 sm:flex-row sm:items-center sm:p-8">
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
      </section>

      {/* 7. AVALIAÇÕES EM MOVIMENTO (oculta enquanto < 3 reais aprovadas!) */}
      {mostrarAvaliacoes && (
        <section className="border-y border-[#E5DCCB] bg-white py-14">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-6">
            <h2 className="text-center text-2xl font-bold text-[#0E3C40]">
              Quem usa a Trimmu no dia a dia
            </h2>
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
                  <div className="text-xs text-[#35332F]/75">
                    <strong className="text-[#0E3C40]">{av.nome_exibicao}</strong> ·{" "}
                    {av.barbearia_nome}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 8. PREÇO DINÂMICO (valores vindos da config — padrão do PDF de Marca) */}
      <section id="precos" className="mx-auto max-w-5xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="text-center space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-[#14555A]">
            Planos claros
          </p>
          <h2 className="text-2xl font-bold tracking-tight text-[#0E3C40] sm:text-3xl">
            A partir de R$ {config.precos_json[0]?.preco ?? 50},00 por mês
          </h2>
          <p className="text-sm text-[#35332F]/80">
            Quem trabalha sozinho entra pagando pouco e muda de faixa quando cresce.
          </p>
        </div>

        <div className="mt-8 rounded-3xl border border-[#D4C9B6] bg-white p-6 shadow-sm sm:p-8">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold text-[#0E3C40]">
                Quantos profissionais trabalham na barbearia?
              </p>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#85CED1]/25 px-3 py-1 text-xs font-bold text-[#14555A]">
                <Users className="h-3.5 w-3.5" />
                {qtdBarbeiros === 1 ? "1 profissional (autônomo)" : qtdBarbeiros >= 6 ? "6+ profissionais" : `${qtdBarbeiros} profissionais`}
              </span>
            </div>

            <div className="grid grid-cols-6 gap-2 sm:grid-cols-6">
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
                  {precoInfo.label}
                </p>
                <p className="mt-1 text-3xl font-bold tabular-nums text-[#0E3C40] sm:text-4xl">
                  {precoInfo.sobConsulta
                    ? config.preco_acima_texto
                    : `${formatReais(precoInfo.preco!)}`}
                  {!precoInfo.sobConsulta && (
                    <span className="text-base font-normal text-[#35332F]/70">/mês</span>
                  )}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-[#35332F]/75">
                  <Check className="h-3.5 w-3.5 text-[#14555A]" />
                  Sem fidelidade. Cancele quando quiser.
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
        </div>

        {/* 9. PERSONALIZADO / ACOMPANHAMENTO */}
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

      {/* 10. DÚVIDAS (FAQ) */}
      <section className="mx-auto max-w-3xl px-4 pb-16 sm:px-6 sm:pb-20">
        <h2 className="mb-6 text-center text-2xl font-bold text-[#0E3C40]">
          Dúvidas frequentes
        </h2>
        <div className="space-y-2.5">
          {FAQ_ITEMS.map((item, idx) => {
            const open = faqOpen === idx;
            return (
              <div
                key={item.q}
                className="overflow-hidden rounded-2xl border border-[#E5DCCB] bg-white"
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

      {/* FECHAMENTO ESCURO — Petróleo */}
      <footer className="bg-[#0E3C40] text-[#FAF8F3] py-14 pb-28 sm:pb-14">
        <div className="mx-auto max-w-4xl px-4 text-center space-y-5 sm:px-6">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Casa cheia só é bom negócio quando você sabe quanto sobra.
          </h2>
          <p className="text-sm text-[#FAF8F3]/80">
            Comece com o acompanhamento do nosso time e feche sua primeira semana com clareza.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => abrirLead("teste_gratis")}
              className="inline-flex h-12 items-center gap-2 rounded-xl bg-[#85CED1] px-6 text-sm font-bold text-[#0E3C40] hover:bg-[#9cd9dc] transition cursor-pointer"
            >
              Começar teste grátis
              <ArrowRight className="h-4 w-4" />
            </button>
            <Link
              href="/login"
              className="inline-flex h-12 items-center rounded-xl border border-white/25 px-6 text-sm font-semibold text-[#FAF8F3] hover:bg-white/10 transition"
            >
              Já tenho conta
            </Link>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4 border-t border-white/10 pt-8 text-xs text-[#FAF8F3]/65">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[#85CED1]" />
              Seus dados pertencem à sua barbearia
            </span>
            <Link href="/privacidade" className="hover:text-white underline">
              Privacidade
            </Link>
            <Link href="/termos" className="hover:text-white underline">
              Termos de uso
            </Link>
          </div>
        </div>
      </footer>

      {/* 11 e 12. WhatsApp flutuante + barra fixa mobile */}
      <WhatsAppFloat
        whatsapp={config.whatsapp_suporte}
        horarioTexto={config.horario_atendimento}
        inicioHora={config.horario_inicio_hora}
        fimHora={config.horario_fim_hora}
        hideMobileBar={otherCtaVisible || modalOpen}
        onClickTeste={() => abrirLead("teste_gratis")}
        onTrackWhatsApp={(motivo) => track("clicou_whatsapp", { motivo })}
      />

      {/* 13. Formulário Etapa 1 */}
      <LeadModal
        open={modalOpen}
        tipo={modalTipo}
        qtdInicial={qtdBarbeiros}
        varianteAb={varianteAb}
        origemUtm={origemUtm}
        onClose={() => setModalOpen(false)}
        onSuccess={(t) => track("enviou_lead", { tipo: t })}
      />

      {/* 14. Banner LGPD para medição de anúncios */}
      <CookieConsentBanner onChange={setConsentGranted} />
    </div>
  );
}
