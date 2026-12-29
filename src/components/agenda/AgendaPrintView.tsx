"use client";

import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";

export interface PrintAgendamentoItem {
  id: string;
  hora: string;
  fimHora: string;
  clienteNome: string;
  telefone: string;
  servico: string;
  status: string;
  observacoes: string | null;
}

export interface PrintBarbeiroGroup {
  barbeiroId: string;
  nome: string;
  itens: PrintAgendamentoItem[];
}

export function AgendaPrintView({
  barbeariaNome,
  dataLabel,
  geradoEmLabel,
  groups,
}: {
  barbeariaNome: string;
  dataLabel: string;
  geradoEmLabel: string;
  groups: PrintBarbeiroGroup[];
}) {
  return (
    <div className="min-h-dvh bg-white text-slate-900 p-4 sm:p-8 print:p-0">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Barra de ação oculta na impressão */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 print:hidden">
          <Link
            href="/app/agenda"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar para a Agenda
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            Imprimir / Salvar em PDF
          </button>
        </div>

        <header className="border-b-2 border-slate-900 pb-3">
          <h1 className="text-xl font-bold tracking-tight">
            {barbeariaNome} — Agenda do dia
          </h1>
          <p className="text-sm text-slate-600">
            {dataLabel} · Gerado em {geradoEmLabel}
          </p>
        </header>

        {groups.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            Nenhum atendimento agendado para esta data.
          </p>
        ) : (
          <div className="space-y-6">
            {groups.map((g) => (
              <section key={g.barbeiroId} className="break-inside-avoid space-y-2">
                <h2 className="text-base font-bold border-b border-slate-300 pb-1">
                  {g.nome} ({g.itens.length}{" "}
                  {g.itens.length === 1 ? "atendimento" : "atendimentos"})
                </h2>
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-300 text-slate-600">
                      <th className="py-1.5 pr-3 font-semibold w-24">Horário</th>
                      <th className="py-1.5 pr-3 font-semibold">Cliente</th>
                      <th className="py-1.5 pr-3 font-semibold">Telefone</th>
                      <th className="py-1.5 pr-3 font-semibold">Serviço</th>
                      <th className="py-1.5 font-semibold w-24">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.itens.map((item) => (
                      <tr key={item.id} className="border-b border-slate-200 align-top">
                        <td className="py-2 pr-3 font-mono font-semibold whitespace-nowrap">
                          {item.hora}–{item.fimHora}
                        </td>
                        <td className="py-2 pr-3">
                          <span className="font-semibold">{item.clienteNome}</span>
                          {item.observacoes && (
                            <span className="block text-[10px] text-slate-500">
                              Obs.: {item.observacoes}
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-3 font-mono whitespace-nowrap">
                          {item.telefone || "—"}
                        </td>
                        <td className="py-2 pr-3">{item.servico}</td>
                        <td className="py-2 uppercase text-[10px] font-semibold text-slate-600">
                          {item.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
