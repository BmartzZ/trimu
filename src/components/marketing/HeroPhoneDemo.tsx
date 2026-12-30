"use client";

import { useState } from "react";
import { Bell, Check, ChevronRight, Play, RotateCcw, Wallet } from "lucide-react";

const SERVICOS = [
  { nome: "Corte degradê", duracao: "40 min", preco: "R$ 55" },
  { nome: "Corte + Barba", duracao: "60 min", preco: "R$ 95" },
  { nome: "Barba terapia", duracao: "30 min", preco: "R$ 45" },
];

const BARBEIROS = [
  { nome: "Rafael", tag: "Degradê · Navalhado", cor: "#14555A" },
  { nome: "Diego", tag: "Barba · Clássico", cor: "#21696E" },
  { nome: "Qualquer livre", tag: "Mais horários hoje", cor: "#3E6B6F" },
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
  const [modo, setModo] = useState<"demo" | "video">("demo");
  const [passo, setPasso] = useState<1 | 2 | 3 | 4>(1);
  const [servico, setServico] = useState(SERVICOS[1]);
  const [barbeiro, setBarbeiro] = useState(BARBEIROS[0]);
  const [hora, setHora] = useState(HORARIOS[1]);

  return (
    <div className="relative mx-auto w-full max-w-[330px] lg:max-w-[340px]">
      {/* Aura luminosa Aqua Splash atrás do aparelho */}
      <div className="pointer-events-none absolute -inset-6 rounded-full bg-[#85CED1]/18 blur-3xl" />

      {/* Card flutuante superior esquerdo — desktop */}
      <div className="animate-mkt-float pointer-events-none absolute -left-16 top-12 z-20 hidden w-48 rounded-2xl border border-[#85CED1]/35 bg-[#0A2C30]/92 p-3 text-[#FAF8F3] shadow-2xl backdrop-blur-md xl:block">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#85CED1]/20 text-[#85CED1]">
            <Bell className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-bold text-[#85CED1]">Novo horário · 14:30</p>
            <p className="truncate text-[11px] font-semibold">Corte + Barba · R$ 95</p>
          </div>
        </div>
      </div>

      {/* Card flutuante inferior direito — desktop */}
      <div className="animate-mkt-float-rev pointer-events-none absolute -right-10 bottom-16 z-20 hidden w-48 rounded-2xl border border-[#E5DCCB] bg-[#FAF8F3] p-3 text-[#35332F] shadow-2xl xl:block">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#14555A] text-[#FAF8F3]">
            <Wallet className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-bold text-[#14555A]">Comissão fechada</p>
            <p className="truncate text-[11px] font-bold text-[#0E3C40]">Cada um já viu a sua</p>
          </div>
        </div>
      </div>

      {videoUrl && (
        <div className="relative z-10 mb-3 flex justify-center">
          <div className="inline-flex rounded-full border border-white/20 bg-[#082225]/80 p-1 text-[11px] font-semibold backdrop-blur-md">
            <button
              type="button"
              onClick={() => setModo("demo")}
              className={`rounded-full px-3.5 py-1 transition cursor-pointer ${
                modo === "demo"
                  ? "bg-[#85CED1] text-[#0E3C40]"
                  : "text-white/80 hover:text-white"
              }`}
            >
              Testar em 4 toques
            </button>
            <button
              type="button"
              onClick={() => {
                setModo("video");
                onPlayVideo();
              }}
              className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1 transition cursor-pointer ${
                modo === "video"
                  ? "bg-[#85CED1] text-[#0E3C40]"
                  : "text-white/80 hover:text-white"
              }`}
            >
              <Play className="h-3 w-3 fill-current" />
              Vídeo 1 min
            </button>
          </div>
        </div>
      )}

      {/* Moldura Titanium do iPhone */}
      <div className="relative z-10 overflow-hidden rounded-[2.6rem] border-[7px] border-[#0A2528] bg-[#FAF8F3] text-[#35332F] ring-1 ring-[#85CED1]/35 shadow-[0_30px_90px_-20px_rgba(0,0,0,0.75)]">
        {/* Reflexo sutil */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-white/15 to-transparent" />

        {/* Dynamic Island + barra de status */}
        <div className="flex items-center justify-between bg-[#0E3C40] px-5 pt-3 pb-3 text-[#FAF8F3]">
          <span className="text-[10px] font-semibold opacity-90">14:12</span>
          <div className="h-3.5 w-20 rounded-full bg-[#051618]" />
          <span className="text-[9px] font-bold uppercase tracking-wide text-[#85CED1]">
            Ao vivo
          </span>
        </div>

        {modo === "video" && videoUrl ? (
          <div className="aspect-[9/14] bg-black">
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
        ) : (
          <div className="flex min-h-[388px] flex-col justify-between p-4">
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
                  <p className="font-editorial text-2xl leading-tight text-[#0E3C40]">
                    {passo === 1 && "Escolha o serviço"}
                    {passo === 2 && "Escolha o barbeiro"}
                    {passo === 3 && "Escolha o horário"}
                    {passo === 4 && "Confirmado!"}
                  </p>
                </div>
                {passo === 1 && (
                  <span className="mt-1 inline-flex shrink-0 items-center gap-1 rounded-full bg-[#14555A] px-2.5 py-1 text-[9px] font-bold text-[#85CED1] shadow-sm">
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
                      className={`group flex w-full items-center justify-between rounded-2xl border px-3.5 py-3 text-left transition active:scale-[0.98] cursor-pointer ${
                        idx === 1
                          ? "border-[#14555A] bg-white shadow-md ring-2 ring-[#85CED1]/40"
                          : "border-[#E5DCCB] bg-white hover:border-[#14555A]"
                      }`}
                    >
                      <div>
                        <p className="text-xs font-bold text-[#0E3C40]">{s.nome}</p>
                        <p className="text-[10px] text-[#35332F]/65">{s.duracao}</p>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[#E5DCCB]/60 px-2 py-1 text-[11px] font-bold tabular-nums text-[#14555A] group-hover:bg-[#14555A] group-hover:text-[#FAF8F3] transition">
                        {s.preco}
                        <ChevronRight className="h-3 w-3" />
                      </span>
                    </button>
                  ))}
                  <p className="pt-1 text-center text-[10px] text-[#35332F]/60">
                    Cliente não baixa app nem cria senha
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
                      className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[#E5DCCB] bg-white px-3.5 py-3 text-left transition hover:border-[#14555A] active:scale-[0.98] cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white"
                          style={{ backgroundColor: b.cor }}
                        >
                          {b.nome.slice(0, 2).toUpperCase()}
                        </span>
                        <div>
                          <p className="text-xs font-bold text-[#0E3C40]">{b.nome}</p>
                          <p className="text-[10px] text-[#35332F]/65">{b.tag}</p>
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
                        className="h-12 rounded-xl border border-[#E5DCCB] bg-white text-sm font-bold tabular-nums text-[#0E3C40] transition hover:border-[#14555A] hover:bg-[#85CED1]/25 active:scale-[0.98] cursor-pointer"
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {passo === 4 && (
                <div className="space-y-3 pt-1">
                  <div className="rounded-2xl border border-[#85CED1] bg-[#85CED1]/22 p-4 text-center">
                    <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[#14555A] text-[#FAF8F3] shadow-md">
                      <Check className="h-6 w-6" />
                    </span>
                    <p className="mt-2.5 text-sm font-bold text-[#0E3C40]">
                      {servico.nome} · Hoje às {hora}
                    </p>
                    <p className="text-[11px] text-[#35332F]/75">
                      com {barbeiro.nome} · {servico.preco} no local
                    </p>
                  </div>
                  <div className="flex items-start gap-2.5 rounded-2xl border border-[#14555A]/25 bg-white p-3 text-[11px] shadow-md">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#14555A] text-[#85CED1]">
                      <Bell className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p className="font-bold text-[#0E3C40]">Trimmu · Agora</p>
                      <p className="text-[#35332F]/80">
                        Novo horário: {servico.nome} hoje às {hora}.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[#E5DCCB] pt-3 text-[10px] text-[#35332F]/65">
              <span>Demonstração do link público</span>
              {passo > 1 && (
                <button
                  type="button"
                  onClick={() => setPasso(1)}
                  className="inline-flex items-center gap-1 font-bold text-[#14555A] hover:underline cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  Testar de novo
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
