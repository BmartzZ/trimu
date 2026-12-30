"use client";

import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";

const PASSOS = [
  {
    numero: "1",
    texto:
      "Importe sua lista de clientes acima — sua base já fica salva no Trimmu.",
  },
  {
    numero: "2",
    texto:
      "Troque o link da bio do Instagram e do WhatsApp pelo seu link do Trimmu para que todo novo agendamento já caia aqui.",
  },
  {
    numero: "3",
    texto:
      "Para os horários já marcados nos próximos dias no app antigo, lance como encaixe rápido na Agenda (ou atenda normalmente por lá). Em cerca de 1 semana a transição termina naturalmente.",
  },
];

export function GuiaTransicaoAgenda({
  showClientesLink = false,
  compact = false,
}: {
  showClientesLink?: boolean;
  compact?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl border border-accent/35 bg-accent-soft/45 ${
        compact ? "p-4 space-y-3" : "p-4 sm:p-5 space-y-3.5"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent/35 bg-accent-soft text-accent-ink">
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold leading-snug text-ink">
              Migrando de outro app? Como fazer a transição da agenda sem dor de cabeça
            </h3>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              Não precisa importar horários antigos — faça em 3 passos simples:
            </p>
          </div>
        </div>
        {showClientesLink && (
          <Link
            href="/app/clientes"
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-accent/40 bg-surface px-2.5 text-xs font-semibold text-accent-ink transition hover:bg-accent-soft"
          >
            Importar clientes
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      <ol className="space-y-2">
        {PASSOS.map((passo) => (
          <li
            key={passo.numero}
            className="flex items-start gap-2.5 rounded-xl border border-border-subtle/70 bg-surface/85 px-3 py-2.5 text-xs leading-relaxed text-ink-soft"
          >
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-bold text-on-accent tabular-nums">
              {passo.numero}
            </span>
            <span>{passo.texto}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
