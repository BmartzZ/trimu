"use client";

import { useState } from "react";
import {
  Bell,
  CalendarDays,
  Check,
  ChevronRight,
  MessageCircle,
  Play,
  RotateCcw,
  Wallet,
} from "lucide-react";

type VisaoId = "caixa" | "link" | "video";

interface ResumoCaixa {
  id: string;
  label: string;
  servicosContexto: string;
  atendimentos: number;
  entrou: string;
  comissao: string;
  ficaCasa: string;
  detalhe: string;
  alertaTitulo: string;
  alertaTexto: string;
  alertaAcao: string;
}

const RESUMOS_CAIXA: ResumoCaixa[] = [
  {
    id: "todos",
    label: "Casa toda",
    servicosContexto: "Corte degradê · Corte e barba · Barba completa",
    atendimentos: 14,
    entrou: "R$ 1.840",
    comissao: "R$ 842",
    ficaCasa: "R$ 998",
    detalhe: "Bebidas (0%) e gorjetas (R$ 45) separados automaticamente",
    alertaTitulo: "Próximo passo",
    alertaTexto: "O João não volta há 42 dias. Sua terça às 15h está livre.",
    alertaAcao: "Ver mensagem pronta",
  },
  {
    id: "rafael",
    label: "Rafael",
    servicosContexto: "Corte degradê · Corte e barba",
    atendimentos: 8,
    entrou: "R$ 1.020",
    comissao: "R$ 492",
    ficaCasa: "R$ 528",
    detalhe: "Serviços (50%) + pomada sobre o lucro (R$ 13,55)",
    alertaTitulo: "Agenda de amanhã",
    alertaTexto: "16:30 e 18:00 ainda vazios na cadeira do Rafael.",
    alertaAcao: "Copiar link direto",
  },
  {
    id: "diego",
    label: "Diego",
    servicosContexto: "Barba completa · Corte clássico",
    atendimentos: 6,
    entrou: "R$ 820",
    comissao: "R$ 350",
    ficaCasa: "R$ 470",
    detalhe: "2 visitas do Clube inclusas · 1 extra cobrado normal",
    alertaTitulo: "Comissão pronta",
    alertaTexto: "Rafael e Diego já enxergam o mesmo valor no celular.",
    alertaAcao: "Ver resumo",
  },
];

const SERVICOS = [
  { nome: "Corte degradê", duracao: "40 min", preco: "R$ 55" },
  { nome: "Corte + Barba", duracao: "60 min", preco: "R$ 95" },
  { nome: "Barba terapia", duracao: "30 min", preco: "R$ 45" },
];

const BARBEIROS = [
  { nome: "Rafael", tag: "Degradê · Navalhado", cor: "#14555A" },
  { nome: "Diego", tag: "Barba · Clássico", cor: "#21696E" },
  { nome: "Qualquer livre", tag: "Mais horários hoje", cor: "#4E6A6D" },
];

const HORARIOS = ["10:30", "14:00", "16:30", "18:00"];

export function HeroPhoneDemo({
  videoUrl,
  videoLegendaUrl,
  onPlayVideo,
}: {
  videoUrl: string | null;
  videoLegendaUrl: string | null;
  onPlayVideo: () => void;
}) {
  const [visao, setVisao] = useState<VisaoId>("caixa");
  const [barbeiroCaixaId, setBarbeiroCaixaId] = useState("todos");
  const [feedbackExemplo, setFeedbackExemplo] = useState<string | null>(null);

  const [passo, setPasso] = useState<1 | 2 | 3 | 4>(1);
  const [servico, setServico] = useState(SERVICOS[1]);
  const [barbeiro, setBarbeiro] = useState(BARBEIROS[0]);
  const [hora, setHora] = useState(HORARIOS[1]);

  const resumo =
    RESUMOS_CAIXA.find((r) => r.id === barbeiroCaixaId) ?? RESUMOS_CAIXA[0];

  function triggerFeedback() {
    setFeedbackExemplo(
      barbeiroCaixaId === "todos"
        ? "Exemplo: \"Oi, João! Faz tempo que não te vemos por aqui. Quer separar um horário na terça às 15h?\""
        : barbeiroCaixaId === "rafael"
          ? "Exemplo: link direto da cadeira do Rafael pronto para enviar."
          : "Exemplo: fechamento auditado — comissão conferida por ambos os lados."
    );
  }

  return (
    <div className="mx-auto w-full max-w-[390px] lg:max-w-[410px]">
      {/* Alternador discreto acima do celular */}
      <div className="mb-4 flex justify-center">
        <div
          role="tablist"
          aria-label="Alternar demonstração"
          className="inline-flex items-center gap-1 rounded-full border border-[#D9CFBD] bg-[#E5DCCB]/55 p-1 text-xs font-semibold"
        >
          <button
            type="button"
            role="tab"
            aria-selected={visao === "caixa"}
            onClick={() => setVisao("caixa")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition cursor-pointer ${
              visao === "caixa"
                ? "bg-[#14555A] text-[#FAF8F3] shadow-sm"
                : "text-[#35332F]/80 hover:text-[#14555A]"
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            Fechamento do dia
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={visao === "link"}
            onClick={() => setVisao("link")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition cursor-pointer ${
              visao === "link"
                ? "bg-[#14555A] text-[#FAF8F3] shadow-sm"
                : "text-[#35332F]/80 hover:text-[#14555A]"
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            Link do cliente
          </button>
          {videoUrl && (
            <button
              type="button"
              role="tab"
              aria-selected={visao === "video"}
              onClick={() => {
                setVisao("video");
                onPlayVideo();
              }}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 transition cursor-pointer ${
                visao === "video"
                  ? "bg-[#14555A] text-[#FAF8F3] shadow-sm"
                  : "text-[#35332F]/80 hover:text-[#14555A]"
              }`}
            >
              <Play className="h-3 w-3 fill-current" />
              Vídeo
            </button>
          )}
        </div>
      </div>

      {/* Cartão / Mockup editorial limpo e arejado */}
      <div className="relative overflow-hidden rounded-[2rem] border border-[#D4C9B6] bg-white shadow-[0_24px_60px_-24px_rgba(20,85,90,0.22)]">
        {/* Linha sutil superior Aqua Splash (assinatura pontual) */}
        <div className="h-1 w-full bg-gradient-to-r from-[#14555A] via-[#85CED1] to-[#14555A]" />

        {/* Cabeçalho interno discreto */}
        <div className="flex items-center justify-between border-b border-[#E5DCCB] bg-[#FAF8F3] px-5 py-3">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#85CED1]" />
            <span className="text-[11px] font-semibold text-[#14555A]">
              {visao === "caixa" && "Fechamento do dia · Exemplo"}
              {visao === "link" && "Link público · Exemplo"}
              {visao === "video" && "Demonstração em vídeo"}
            </span>
          </div>
          <span className="text-[10px] font-medium text-[#35332F]/55">
            {visao === "caixa" ? "Hoje, 19:00" : "Sem senha"}
          </span>
        </div>

        {visao === "video" && videoUrl ? (
          <div className="aspect-[9/13] bg-black">
            <video
              src={videoUrl}
              controls
              autoPlay
              playsInline
              className="h-full w-full object-cover"
            >
              {videoLegendaUrl && (
                <track
                  kind="subtitles"
                  srcLang="pt"
                  label="Português"
                  src={videoLegendaUrl}
                  default
                />
              )}
            </video>
          </div>
        ) : visao === "caixa" ? (
          <div className="space-y-4 p-5 sm:p-6">
            {/* Filtro interativo por profissional */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1.5">
                  {RESUMOS_CAIXA.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setBarbeiroCaixaId(r.id);
                        setFeedbackExemplo(null);
                      }}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                        barbeiroCaixaId === r.id
                          ? "bg-[#14555A] text-[#FAF8F3]"
                          : "bg-[#E5DCCB]/55 text-[#35332F]/80 hover:bg-[#E5DCCB]"
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] font-medium text-[#35332F]/60 tabular-nums">
                  {resumo.atendimentos} atend.
                </span>
              </div>
              <p className="text-[11px] text-[#35332F]/60">
                {resumo.servicosContexto}
              </p>
            </div>

            {/* Número principal: Quanto entrou hoje */}
            <div className="rounded-2xl border border-[#E5DCCB] bg-[#FAF8F3] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#35332F]/60">
                Entrou hoje
              </p>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <p className="font-display text-[2.35rem] font-extrabold leading-none tracking-[-0.03em] tabular-nums text-[#14555A]">
                  {resumo.entrou}
                </p>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#85CED1]/25 px-2.5 py-0.5 text-[10px] font-bold text-[#14555A]">
                  <Check className="h-3 w-3" />
                  Caixa batido
                </span>
              </div>
            </div>

            {/* Divisão limpa: Barbeiro vs. Casa */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-[#E5DCCB] bg-[#E5DCCB]/35 p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#35332F]/65">
                  Vai p/ barbeiro
                </p>
                <p className="mt-1.5 text-2xl font-bold tabular-nums text-[#35332F]">
                  {resumo.comissao}
                </p>
                <p className="mt-1 text-[10px] text-[#35332F]/60">
                  comissão pronta
                </p>
              </div>
              <div className="rounded-2xl border border-[#14555A]/20 bg-[#14555A]/[0.05] p-3.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#14555A]">
                  Fica na casa
                </p>
                <p className="mt-1.5 text-2xl font-bold tabular-nums text-[#14555A]">
                  {resumo.ficaCasa}
                </p>
                <p className="mt-1 text-[10px] text-[#35332F]/60">
                  antes de custos fixos
                </p>
              </div>
            </div>

            <p className="border-t border-[#E5DCCB] pt-3 text-[11px] leading-relaxed text-[#35332F]/70">
              {resumo.detalhe}
            </p>

            {/* Alerta acionável — tom de sócio experiente */}
            <div className="rounded-2xl border border-[#85CED1]/70 bg-[#85CED1]/14 p-3.5">
              <div className="flex items-start justify-between gap-2.5">
                <div className="space-y-0.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#14555A]">
                    {resumo.alertaTitulo}
                  </p>
                  <p className="text-xs font-semibold leading-snug text-[#35332F]">
                    {resumo.alertaTexto}
                  </p>
                </div>
                <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#14555A]" />
              </div>

              <button
                type="button"
                onClick={triggerFeedback}
                className="mt-2.5 inline-flex items-center gap-1 rounded-lg bg-[#14555A] px-3 py-1.5 text-[11px] font-semibold text-[#FAF8F3] transition hover:bg-[#0E3C40] cursor-pointer"
              >
                {resumo.alertaAcao}
                <ChevronRight className="h-3 w-3" />
              </button>

              {feedbackExemplo && (
                <p className="mt-2.5 rounded-xl bg-white/85 px-3 py-2 text-[11px] leading-snug text-[#35332F]">
                  {feedbackExemplo}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between pt-0.5 text-[10px] text-[#35332F]/55">
              <span>Números fictícios para ilustração</span>
              <button
                type="button"
                onClick={() => setVisao("link")}
                className="font-semibold text-[#14555A] hover:underline cursor-pointer"
              >
                Ver link do cliente →
              </button>
            </div>
          </div>
        ) : (
          <div className="flex min-h-[396px] flex-col justify-between p-5 sm:p-6">
            <div className="space-y-3.5">
              {/* Stepper */}
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4].map((n) => (
                  <span
                    key={n}
                    className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
                      passo >= n ? "bg-[#14555A]" : "bg-[#E5DCCB]"
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#14555A]">
                    Barbearia Exemplo
                  </p>
                  <p className="font-display text-xl font-bold leading-tight tracking-[-0.02em] text-[#14555A]">
                    {passo === 1 && "Escolha o serviço"}
                    {passo === 2 && "Escolha o barbeiro"}
                    {passo === 3 && "Escolha o horário"}
                    {passo === 4 && "Horário confirmado"}
                  </p>
                </div>
                {passo === 1 && (
                  <span className="mt-1 inline-flex shrink-0 items-center rounded-full bg-[#85CED1]/30 px-2.5 py-0.5 text-[10px] font-bold text-[#14555A]">
                    Toque e teste
                  </span>
                )}
              </div>

              {passo === 1 && (
                <div className="space-y-2 pt-1">
                  {SERVICOS.map((s, idx) => (
                    <button
                      key={s.nome}
                      type="button"
                      onClick={() => {
                        setServico(s);
                        setPasso(2);
                      }}
                      className={`group flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left transition active:scale-[0.98] cursor-pointer ${
                        idx === 1
                          ? "border-[#14555A] bg-[#FAF8F3] shadow-sm"
                          : "border-[#E5DCCB] bg-white hover:border-[#14555A]"
                      }`}
                    >
                      <div>
                        <p className="text-xs font-bold text-[#35332F]">{s.nome}</p>
                        <p className="text-[10px] text-[#35332F]/60">{s.duracao}</p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[#E5DCCB]/65 px-2.5 py-1 text-[11px] font-bold tabular-nums text-[#14555A] transition group-hover:bg-[#14555A] group-hover:text-[#FAF8F3]">
                        {s.preco}
                        <ChevronRight className="h-3 w-3" />
                      </span>
                    </button>
                  ))}
                  <p className="pt-1 text-center text-[10px] text-[#35332F]/55">
                    Direto no navegador — o cliente não baixa aplicativo
                  </p>
                </div>
              )}

              {passo === 2 && (
                <div className="space-y-2 pt-1">
                  {BARBEIROS.map((b) => (
                    <button
                      key={b.nome}
                      type="button"
                      onClick={() => {
                        setBarbeiro(b);
                        setPasso(3);
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[#E5DCCB] bg-white px-4 py-3 text-left transition hover:border-[#14555A] active:scale-[0.98] cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white"
                          style={{ backgroundColor: b.cor }}
                        >
                          {b.nome.slice(0, 2).toUpperCase()}
                        </span>
                        <div>
                          <p className="text-xs font-bold text-[#35332F]">{b.nome}</p>
                          <p className="text-[10px] text-[#35332F]/60">{b.tag}</p>
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 text-[#14555A]" />
                    </button>
                  ))}
                </div>
              )}

              {passo === 3 && (
                <div className="space-y-3 pt-1">
                  <div className="flex gap-1.5 text-[10px] font-bold">
                    <span className="rounded-xl bg-[#14555A] px-3 py-1.5 text-[#FAF8F3]">
                      Hoje
                    </span>
                    <span className="rounded-xl border border-[#E5DCCB] bg-white px-3 py-1.5 text-[#35332F]/70">
                      Amanhã
                    </span>
                    <span className="rounded-xl border border-[#E5DCCB] bg-white px-3 py-1.5 text-[#35332F]/70">
                      Sábado
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {HORARIOS.map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => {
                          setHora(h);
                          setPasso(4);
                        }}
                        className="h-12 rounded-xl border border-[#E5DCCB] bg-white text-sm font-bold tabular-nums text-[#14555A] transition hover:border-[#14555A] hover:bg-[#85CED1]/20 active:scale-[0.98] cursor-pointer"
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {passo === 4 && (
                <div className="space-y-3 pt-1">
                  <div className="rounded-2xl border border-[#85CED1] bg-[#85CED1]/18 p-4 text-center">
                    <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[#14555A] text-[#FAF8F3]">
                      <Check className="h-6 w-6" />
                    </span>
                    <p className="mt-2.5 text-sm font-bold text-[#14555A]">
                      {servico.nome} · Hoje às {hora}
                    </p>
                    <p className="text-[11px] text-[#35332F]/75">
                      com {barbeiro.nome} · {servico.preco} no local
                    </p>
                  </div>
                  <div className="flex items-start gap-2.5 rounded-2xl border border-[#E5DCCB] bg-[#FAF8F3] p-3 text-[11px]">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#14555A] text-[#85CED1]">
                      <Bell className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p className="font-bold text-[#14555A]">Já caiu no caixa do dia</p>
                      <p className="text-[#35332F]/75">
                        Ao fechar a comanda, a comissão já aparece pronta para você e para {barbeiro.nome}.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[#E5DCCB] pt-3 text-[10px] text-[#35332F]/60">
              <span>Demonstração do link público</span>
              {passo > 1 ? (
                <button
                  type="button"
                  onClick={() => setPasso(1)}
                  className="inline-flex items-center gap-1 font-bold text-[#14555A] hover:underline cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  Testar de novo
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setVisao("caixa")}
                  className="font-semibold text-[#14555A] hover:underline cursor-pointer"
                >
                  ← Ver fechamento
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
