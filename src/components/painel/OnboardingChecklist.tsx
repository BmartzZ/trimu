"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Circle, Rocket, X } from "lucide-react";

export interface OnboardingStep {
  id: string;
  label: string;
  href: string;
  done: boolean;
  optional?: boolean;
}

const DISMISS_KEY = "trimu-onboarding-dismissed";
const listeners = new Set<() => void>();

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
function getSnapshot() {
  try {
    return localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}
function getServerSnapshot() {
  return false;
}

export function OnboardingChecklist({ steps }: { steps: OnboardingStep[] }) {
  const dismissed = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [hiddenNow, setHiddenNow] = useState(false);

  const doneCount = steps.filter((s) => s.done).length;
  const totalCount = steps.length;
  const allDone = doneCount === totalCount;
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  if (allDone || dismissed || hiddenNow) return null;

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignora erro de storage
    }
    setHiddenNow(true);
    listeners.forEach((cb) => cb());
  }

  return (
    <section className="rounded-2xl border border-accent/35 bg-gradient-to-br from-accent-soft/45 via-surface to-surface p-4 shadow-calm sm:p-5 space-y-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent/35 bg-accent-soft text-accent-ink">
            <Rocket className="h-4 w-4" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-ink">
                Primeiros passos da barbearia
              </h2>
              <span className="rounded-full border border-accent/35 bg-accent-soft px-2 py-0.5 text-[10px] font-semibold tabular-nums text-accent-ink">
                {doneCount} de {totalCount} prontos
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              Finalize estes ajustes para deixar o link de agendamento e o lucro líquido prontos.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Ocultar checklist"
          title="Ocultar"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
        <div
          className="h-full rounded-full bg-accent transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {steps.map((step) => (
          <Link
            key={step.id}
            href={step.href}
            className={`group flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs transition ${
              step.done
                ? "border-success-border/60 bg-success-bg/50 text-success-ink"
                : "border-border-subtle bg-surface text-ink hover:border-accent/50"
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              {step.done ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-success-ink" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-ink-muted/60 group-hover:text-accent" />
              )}
              <span className="truncate font-semibold">{step.label}</span>
            </span>
            {!step.done && (
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-accent-ink opacity-70 group-hover:translate-x-0.5 transition-transform" />
            )}
          </Link>
        ))}
      </div>
    </section>
  );
}
