"use client";

import { useMemo, useState } from "react";
import { CalendarOff, Crown } from "lucide-react";
import { calcularPerdaFaltas } from "@/lib/marketing-config";

function formatReais(val: number): string {
  return val.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  });
}

export function DualCalculator({
  onUsou,
  onClickCta,
}: {
  onUsou: (tipo: "faltas" | "clube") => void;
  onClickCta: () => void;
}) {
  const [aba, setAba] = useState<"faltas" | "clube">("faltas");
  const [faltasMes, setFaltasMes] = useState(12);
  const [valorMedio, setValorMedio] = useState(60);
  const [valorClube, setValorClube] = useState(149);
  const [qtdAssinantes, setQtdAssinantes] = useState(30);

  const perda = useMemo(
    () => calcularPerdaFaltas(faltasMes, valorMedio),
    [faltasMes, valorMedio]
  );

  const clubeMensal = Math.max(0, (Number(valorClube) || 0) * (Number(qtdAssinantes) || 0));

  return (
    <div className="rounded-3xl border border-[#D4C9B6] bg-white p-6 shadow-[0_20px_50px_-28px_rgba(20,85,90,0.22)] sm:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#14555A]">
            Faça a conta do que escapa
          </p>
          <h2 className="font-display mt-0.5 text-2xl font-bold tracking-[-0.02em] text-[#0E3C40] sm:text-3xl">
            Quanto fica na mesa todo mês?
          </h2>
        </div>
        <div className="inline-flex rounded-xl border border-[#D4C9B6] bg-[#FAF8F3] p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setAba("faltas")}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 transition cursor-pointer ${
              aba === "faltas"
                ? "bg-[#14555A] text-[#FAF8F3]"
                : "text-[#35332F]/75 hover:text-[#0E3C40]"
            }`}
          >
            <CalendarOff className="h-3.5 w-3.5" />
            Faltas sem aviso
          </button>
          <button
            type="button"
            onClick={() => setAba("clube")}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 transition cursor-pointer ${
              aba === "clube"
                ? "bg-[#14555A] text-[#FAF8F3]"
                : "text-[#35332F]/75 hover:text-[#0E3C40]"
            }`}
          >
            <Crown className="h-3.5 w-3.5" />
            Potencial do Clube
          </button>
        </div>
      </div>

      {aba === "faltas" ? (
        <div className="grid gap-8 md:grid-cols-2 md:items-center">
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#35332F]">
                Quantas faltas por mês acontecem na sua barbearia?
              </label>
              <input
                type="number"
                min={0}
                max={500}
                value={faltasMes}
                onChange={(e) => {
                  setFaltasMes(Number(e.target.value));
                  onUsou("faltas");
                }}
                className="h-11 w-full rounded-xl border border-[#D4C9B6] bg-white px-3.5 text-sm font-semibold tabular-nums focus:border-[#14555A] focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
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
                  onUsou("faltas");
                }}
                className="h-11 w-full rounded-xl border border-[#D4C9B6] bg-white px-3.5 text-sm font-semibold tabular-nums focus:border-[#14555A] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-4 rounded-2xl bg-[#14555A] p-6 text-[#FAF8F3]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#85CED1]">
                Deixam de entrar por mês
              </p>
              <p className="font-display mt-1 text-3xl font-extrabold tabular-nums tracking-[-0.03em] sm:text-4xl">
                {formatReais(perda.mensal)}
              </p>
            </div>
            <p className="border-t border-white/15 pt-3 text-sm text-[#FAF8F3]/85">
              Em 12 meses: <strong className="tabular-nums text-[#85CED1]">{formatReais(perda.anual)}</strong>.
            </p>
            <p className="text-[11px] leading-snug text-[#FAF8F3]/70">
              Às vezes, evitar 1 ou 2 faltas no mês já paga a assinatura. Não
              prometemos zerar todas — mostramos o número real para você agir.
            </p>
            <button
              type="button"
              onClick={onClickCta}
              className="h-11 w-full rounded-xl bg-[#85CED1] text-sm font-bold text-[#0E3C40] hover:bg-[#9cd9dc] transition cursor-pointer"
            >
              Quero reduzir minhas faltas
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-8 md:grid-cols-2 md:items-center">
          <div className="space-y-5">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-[#35332F]">
                <label>Mensalidade do seu plano</label>
                <span className="tabular-nums text-[#14555A]">{formatReais(valorClube)}</span>
              </div>
              <input
                type="range"
                min={79}
                max={349}
                step={10}
                value={valorClube}
                onChange={(e) => {
                  setValorClube(Number(e.target.value));
                  onUsou("clube");
                }}
                className="w-full accent-[#14555A] cursor-pointer"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-[#35332F]">
                <label>Clientes assinantes</label>
                <span className="tabular-nums text-[#14555A]">{qtdAssinantes} pessoas</span>
              </div>
              <input
                type="range"
                min={5}
                max={150}
                step={5}
                value={qtdAssinantes}
                onChange={(e) => {
                  setQtdAssinantes(Number(e.target.value));
                  onUsou("clube");
                }}
                className="w-full accent-[#14555A] cursor-pointer"
              />
            </div>
          </div>

          <div className="space-y-4 rounded-2xl bg-[#14555A] p-6 text-[#FAF8F3]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#85CED1]">
                Receita recorrente estimada por mês
              </p>
              <p className="font-display mt-1 text-3xl font-extrabold tabular-nums tracking-[-0.03em] sm:text-4xl">
                {formatReais(clubeMensal)}
              </p>
            </div>
            <p className="border-t border-white/15 pt-3 text-sm text-[#FAF8F3]/85">
              Sem começar o faturamento do zero no dia 1.
            </p>
            <p className="text-[11px] leading-snug text-[#FAF8F3]/70">
              Simulação ilustrativa. O resultado real depende de adesão, renovações,
              serviços incluídos e custo de comissão da sua barbearia.
            </p>
            <button
              type="button"
              onClick={onClickCta}
              className="h-11 w-full rounded-xl bg-[#85CED1] text-sm font-bold text-[#0E3C40] hover:bg-[#9cd9dc] transition cursor-pointer"
            >
              Quero montar meu Clube
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
