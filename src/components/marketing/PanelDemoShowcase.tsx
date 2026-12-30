"use client";

import { useState } from "react";
import { CalendarDays, MessageCircle, Wallet } from "lucide-react";

type Aba = "agenda" | "comissao" | "sumidos";

export function PanelDemoShowcase() {
  const [aba, setAba] = useState<Aba>("agenda");

  return (
    <div className="space-y-5">
      {/* Seletor das 3 abas */}
      <div className="flex justify-center">
        <div className="inline-flex flex-wrap justify-center gap-1 rounded-2xl border border-[#D4C9B6] bg-white p-1.5 shadow-sm">
          {([
            ["agenda", "Agenda do dia", CalendarDays],
            ["comissao", "Comissão clara", Wallet],
            ["sumidos", "Quem sumiu", MessageCircle],
          ] as const).map(([id, label, Icon]) => {
            const active = aba === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setAba(id)}
                className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-bold transition cursor-pointer ${
                  active
                    ? "bg-[#14555A] text-[#FAF8F3]"
                    : "text-[#35332F]/75 hover:bg-[#E5DCCB]/45 hover:text-[#0E3C40]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Moldura realista de painel */}
      <div className="overflow-hidden rounded-3xl border border-[#D4C9B6] bg-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5DCCB] bg-[#FAF8F3] px-5 py-3 text-[11px]">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-[#D4C9B6]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#D4C9B6]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#85CED1]" />
            <span className="ml-2 font-semibold text-[#35332F]/75">
              Barbearia Central · Visão do dono
            </span>
          </div>
          <span className="rounded-full bg-[#E5DCCB]/75 px-2.5 py-0.5 font-semibold text-[#35332F]">
            Ambiente demonstrativo (dados fictícios)
          </span>
        </div>

        <div className="p-5 sm:p-7">
          {aba === "agenda" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl bg-[#FAF8F3] p-3.5 border border-[#E5DCCB]">
                  <p className="text-[11px] text-[#35332F]/65">Já entrou hoje</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-[#14555A]">R$ 680</p>
                </div>
                <div className="rounded-2xl bg-[#FAF8F3] p-3.5 border border-[#E5DCCB]">
                  <p className="text-[11px] text-[#35332F]/65">Falta receber</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-[#0E3C40]">R$ 345</p>
                </div>
                <div className="rounded-2xl bg-[#FAF8F3] p-3.5 border border-[#E5DCCB]">
                  <p className="text-[11px] text-[#35332F]/65">Atendimentos</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-[#0E3C40]">14</p>
                </div>
                <div className="rounded-2xl bg-[#85CED1]/20 p-3.5 border border-[#85CED1]/60">
                  <p className="text-[11px] text-[#14555A]">Horários vagos</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-[#0E3C40]">3</p>
                </div>
              </div>
              <div className="divide-y divide-[#E5DCCB] rounded-2xl border border-[#E5DCCB]">
                {[
                  { hora: "13:30", cli: "Caio Ribeiro", serv: "Corte + Barba", barb: "Rafael", val: "R$ 95", st: "Concluído" },
                  { hora: "14:30", cli: "Pedro Henrique", serv: "Corte degradê", barb: "Diego", val: "R$ 55", st: "Agendado" },
                  { hora: "15:15", cli: "Lucas Martins", serv: "Visita do Clube", barb: "Rafael", val: "R$ 0 (Clube)", st: "Agendado" },
                ].map((r) => (
                  <div key={r.hora} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-bold text-[#14555A]">{r.hora}</span>
                      <div>
                        <p className="font-bold text-[#0E3C40]">{r.cli}</p>
                        <p className="text-[#35332F]/70">{r.serv} · {r.barb}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold tabular-nums text-[#0E3C40]">{r.val}</span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          r.st === "Concluído"
                            ? "bg-[#14555A]/12 text-[#14555A]"
                            : "bg-[#85CED1]/30 text-[#0E3C40]"
                        }`}
                      >
                        {r.st}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {aba === "comissao" && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  { nome: "Rafael", serv: "R$ 3.200", prod: "R$ 145 (lucro)", gorj: "R$ 90", total: "R$ 1.762,50" },
                  { nome: "Diego", serv: "R$ 2.650", prod: "R$ 80 (lucro)", gorj: "R$ 45", total: "R$ 1.410,00" },
                  { nome: "Sobra da casa", serv: "Após taxas", prod: "e custos fixos", gorj: "Gorjeta à parte", total: "R$ 2.340,00", destaque: true },
                ].map((c) => (
                  <div
                    key={c.nome}
                    className={`rounded-2xl border p-4 space-y-2 ${
                      c.destaque
                        ? "border-[#14555A] bg-[#14555A] text-[#FAF8F3]"
                        : "border-[#E5DCCB] bg-[#FAF8F3] text-[#35332F]"
                    }`}
                  >
                    <p className={`text-sm font-bold ${c.destaque ? "text-[#85CED1]" : "text-[#0E3C40]"}`}>
                      {c.nome}
                    </p>
                    <div className="space-y-0.5 text-[11px] opacity-80">
                      <p>Serviços: {c.serv}</p>
                      <p>Produtos: {c.prod}</p>
                      <p>Extra: {c.gorj}</p>
                    </div>
                    <p className="border-t border-current/15 pt-2 text-lg font-bold tabular-nums">
                      {c.total}
                    </p>
                  </div>
                ))}
              </div>
              <p className="text-center text-xs text-[#35332F]/75">
                Bebida não gera comissão, produto calcula sobre o lucro e gorjeta nunca infla o faturamento da barbearia.
              </p>
            </div>
          )}

          {aba === "sumidos" && (
            <div className="space-y-3">
              <p className="text-xs font-semibold text-[#14555A]">
                Estes clientes já costumam cortar a cada 25 dias — e ainda não voltaram:
              </p>
              <div className="divide-y divide-[#E5DCCB] rounded-2xl border border-[#E5DCCB]">
                {[
                  { nome: "João Silva", dias: "42 dias sem vir", serv: "Corte degradê" },
                  { nome: "Marcos Oliveira", dias: "38 dias sem vir", serv: "Corte + Barba" },
                  { nome: "Gabriel Costa", dias: "34 dias sem vir", serv: "Barba terapia" },
                ].map((c) => (
                  <div key={c.nome} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                    <div>
                      <p className="font-bold text-[#0E3C40]">{c.nome}</p>
                      <p className="text-[#35332F]/70">{c.dias} · último: {c.serv}</p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#1FA855] px-3 py-1.5 text-[11px] font-bold text-white">
                      <MessageCircle className="h-3.5 w-3.5" />
                      Chamar no WhatsApp
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 3 pílulas de benefício */}
      <div className="flex flex-wrap justify-center gap-2 text-xs font-semibold text-[#14555A]">
        <span className="rounded-full border border-[#85CED1] bg-[#85CED1]/18 px-3.5 py-1.5">
          • Zero horário encavalado
        </span>
        <span className="rounded-full border border-[#85CED1] bg-[#85CED1]/18 px-3.5 py-1.5">
          • Comissão igual para dono e barbeiro
        </span>
        <span className="rounded-full border border-[#85CED1] bg-[#85CED1]/18 px-3.5 py-1.5">
          • Baixa no Pix ou dinheiro em 1 toque
        </span>
      </div>
    </div>
  );
}
