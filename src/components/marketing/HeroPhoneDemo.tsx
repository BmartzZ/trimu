"use client";

import { useState } from "react";
import { Bell, Check, Play, RotateCcw, Sparkles } from "lucide-react";

const SERVICOS = [
  { nome: "Corte degradê", duracao: "40 min", preco: "R$ 55" },
  { nome: "Corte + Barba", duracao: "60 min", preco: "R$ 95" },
  { nome: "Barba terapia", duracao: "30 min", preco: "R$ 45" },
];

const BARBEIROS = [
  { nome: "Rafael", tag: "Degradê · Navalhado", cor: "#14555A" },
  { nome: "Diego", tag: "Barba · Clássico", cor: "#2D6A6F" },
  { nome: "Qualquer livre", tag: "Mais horários hoje", cor: "#4B6F73" },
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

  function reiniciar() {
    setPasso(1);
  }

  return (
    <div className="mx-auto w-full max-w-[320px] space-y-3">
      {videoUrl && (
        <div className="flex justify-center">
          <div className="inline-flex rounded-full border border-white/20 bg-white/10 p-1 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setModo("demo")}
              className={`rounded-full px-3 py-1 transition cursor-pointer ${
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
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 transition cursor-pointer ${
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

      {/* Moldura limpa de iPhone */}
      <div className="relative overflow-hidden rounded-[2.4rem] border-[6px] border-[#092629] bg-[#FAF8F3] text-[#35332F] shadow-[0_24px_70px_-18px_rgba(0,0,0,0.6)]">
        {/* Topo do aparelho */}
        <div className="flex items-center justify-between bg-[#14555A] px-5 pt-3 pb-3 text-[#FAF8F3]">
          <span className="text-[10px] font-semibold opacity-80">14:12</span>
          <div className="h-3 w-16 rounded-full bg-[#092629]" />
          <span className="text-[10px] font-semibold text-[#85CED1]">Sem senha</span>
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
          <div className="min-h-[370px] flex flex-col justify-between p-4">
            <div className="space-y-3">
              {/* Barra de progresso dos 4 passos */}
              <div className="flex items-center justify-between gap-1.5">
                {[1, 2, 3, 4].map((n) => (
                  <span
                    key={n}
                    className={`h-1 flex-1 rounded-full transition-colors ${
                      passo >= n ? "bg-[#14555A]" : "bg-[#E5DCCB]"
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#14555A]">
                    Barbearia Exemplo
                  </p>
                  <p className="text-sm font-bold text-[#0E3C40]">
                    {passo === 1 && "1. Escolha o serviço"}
                    {passo === 2 && "2. Escolha o barbeiro"}
                    {passo === 3 && "3. Escolha o horário"}
                    {passo === 4 && "Horário confirmado!"}
                  </p>
                </div>
                {passo === 1 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#85CED1]/30 px-2 py-0.5 text-[9px] font-bold text-[#14555A]">
                    <Sparkles className="h-2.5 w-2.5" />
                    Toque
                  </span>
                )}
              </div>

              {passo === 1 && (
                <div className="space-y-2 pt-1">
                  {SERVICOS.map((s) => (
                    <button
                      key={s.nome}
                      type="button"
                      onClick={() => {
                        setServico(s);
                        setPasso(2);
                      }}
                      className="flex w-full items-center justify-between rounded-xl border border-[#E5DCCB] bg-white px-3.5 py-3 text-left transition hover:border-[#14555A] active:scale-[0.98] cursor-pointer"
                    >
                      <div>
                        <p className="text-xs font-bold text-[#0E3C40]">{s.nome}</p>
                        <p className="text-[10px] text-[#35332F]/65">{s.duracao}</p>
                      </div>
                      <span className="rounded-lg bg-[#E5DCCB]/55 px-2 py-1 text-[11px] font-bold tabular-nums text-[#14555A]">
                        {s.preco}
                      </span>
                    </button>
                  ))}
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
                      className="flex w-full items-center gap-3 rounded-xl border border-[#E5DCCB] bg-white px-3.5 py-2.5 text-left transition hover:border-[#14555A] active:scale-[0.98] cursor-pointer"
                    >
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
                        style={{ backgroundColor: b.cor }}
                      >
                        {b.nome.slice(0, 2).toUpperCase()}
                      </span>
                      <div>
                        <p className="text-xs font-bold text-[#0E3C40]">{b.nome}</p>
                        <p className="text-[10px] text-[#35332F]/65">{b.tag}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {passo === 3 && (
                <div className="space-y-3 pt-1">
                  <div className="flex gap-1.5 text-[10px] font-bold">
                    <span className="rounded-lg bg-[#14555A] px-2.5 py-1.5 text-[#FAF8F3]">
                      Hoje
                    </span>
                    <span className="rounded-lg border border-[#E5DCCB] bg-white px-2.5 py-1.5 text-[#35332F]/70">
                      Amanhã
                    </span>
                    <span className="rounded-lg border border-[#E5DCCB] bg-white px-2.5 py-1.5 text-[#35332F]/70">
                      Sáb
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
                        className="h-11 rounded-xl border border-[#E5DCCB] bg-white text-xs font-bold tabular-nums text-[#0E3C40] transition hover:border-[#14555A] hover:bg-[#85CED1]/20 cursor-pointer"
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {passo === 4 && (
                <div className="space-y-3 pt-2">
                  <div className="rounded-2xl border border-[#85CED1] bg-[#85CED1]/20 p-3.5 text-center">
                    <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-[#14555A] text-[#FAF8F3]">
                      <Check className="h-5 w-5" />
                    </span>
                    <p className="mt-2 text-xs font-bold text-[#0E3C40]">
                      {servico.nome} · Hoje às {hora}
                    </p>
                    <p className="text-[10px] text-[#35332F]/75">
                      com {barbeiro.nome} · {servico.preco} no local
                    </p>
                  </div>
                  <div className="flex items-start gap-2 rounded-xl border border-[#14555A]/20 bg-white p-2.5 text-[10px] shadow-sm">
                    <Bell className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#14555A]" />
                    <div>
                      <p className="font-bold text-[#0E3C40]">Aviso no celular do barbeiro</p>
                      <p className="text-[#35332F]/75">
                        Novo agendamento: {servico.nome} hoje às {hora}.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[#E5DCCB] pt-3 text-[10px] text-[#35332F]/65">
              <span>Simulação interativa</span>
              {passo > 1 && (
                <button
                  type="button"
                  onClick={reiniciar}
                  className="inline-flex items-center gap-1 font-bold text-[#14555A] hover:underline cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  Refazer
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
