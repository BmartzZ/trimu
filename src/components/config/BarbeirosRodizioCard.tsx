"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Clock, Loader2, RefreshCw, Scissors } from "lucide-react";
import { Switch } from "@/components/ui/Switch";

interface RodizioBarber {
  id: string;
  nome: string;
  apelido: string | null;
  ativo: boolean;
  ordem: number;
  ordem_fila_rodizio: number;
}

interface ServicoSimples {
  id: string;
  nome: string;
  duracao_min: number;
  preco_centavos: number;
  ativo: boolean;
}

interface VinculoRow {
  barbeiro_id: string;
  servico_id: string;
  habilitado: boolean;
  duracao_min_custom: number | null;
}

export function BarbeirosRodizioCard() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [migrationPendente, setMigrationPendente] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  const [modoRodizio, setModoRodizio] = useState<"menos_atendimentos" | "fila_ordem">(
    "menos_atendimentos"
  );
  const [barbeiros, setBarbeiros] = useState<RodizioBarber[]>([]);
  const [servicos, setServicos] = useState<ServicoSimples[]>([]);
  const [vinculos, setVinculos] = useState<VinculoRow[]>([]);
  const [selectedBarberId, setSelectedBarberId] = useState<string>("");

  useEffect(() => {
    let active = true;
    fetch("/api/config/barbeiro-servicos", { cache: "no-store" })
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (!active || !ok) return;
        setMigrationPendente(Boolean(json.migrationPendente));
        setModoRodizio(
          json.modo_rodizio === "fila_ordem" ? "fila_ordem" : "menos_atendimentos"
        );
        const barbs = ((json.barbeiros ?? []) as RodizioBarber[])
          .filter((b) => b.ativo)
          .sort(
            (a, b) =>
              (a.ordem_fila_rodizio ?? a.ordem) - (b.ordem_fila_rodizio ?? b.ordem)
          );
        setBarbeiros(barbs);
        setServicos(((json.servicos ?? []) as ServicoSimples[]).filter((s) => s.ativo));
        setVinculos((json.vinculos ?? []) as VinculoRow[]);
        if (barbs.length > 0) {
          setSelectedBarberId((prev) => prev || barbs[0].id);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function getVinculo(barbeiroId: string, servicoId: string): VinculoRow {
    const found = vinculos.find(
      (v) => v.barbeiro_id === barbeiroId && v.servico_id === servicoId
    );
    return (
      found ?? {
        barbeiro_id: barbeiroId,
        servico_id: servicoId,
        habilitado: true,
        duracao_min_custom: null,
      }
    );
  }

  function updateVinculo(
    barbeiroId: string,
    servicoId: string,
    patch: Partial<Pick<VinculoRow, "habilitado" | "duracao_min_custom">>
  ) {
    setVinculos((prev) => {
      const idx = prev.findIndex(
        (v) => v.barbeiro_id === barbeiroId && v.servico_id === servicoId
      );
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], ...patch };
        return copy;
      }
      return [
        ...prev,
        {
          barbeiro_id: barbeiroId,
          servico_id: servicoId,
          habilitado: patch.habilitado ?? true,
          duracao_min_custom: patch.duracao_min_custom ?? null,
        },
      ];
    });
  }

  function moveBarber(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= barbeiros.length) return;
    setBarbeiros((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy.map((b, i) => ({ ...b, ordem_fila_rodizio: i }));
    });
  }

  async function salvarTudo() {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/config/barbeiro-servicos", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          modo_rodizio: modoRodizio,
          ordens_fila: barbeiros.map((b, i) => ({
            barbeiro_id: b.id,
            ordem_fila_rodizio: i,
          })),
          vinculos,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", msg: json.error ?? "Não foi possível salvar." });
        return;
      }
      setFeedback({ type: "ok", msg: "Serviços, durações e rodízio salvos com sucesso." });
    } catch {
      setFeedback({ type: "err", msg: "Erro de conexão ao salvar." });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-border-subtle bg-surface p-5 text-sm text-ink-muted flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin text-accent" />
        Carregando serviços por barbeiro e rodízio...
      </div>
    );
  }

  return (
    <div className="space-y-5 rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-ink">
            <Scissors className="h-4 w-4 text-accent" />
            Serviços, Duração por Barbeiro e Rodízio Justo
          </h3>
          <p className="mt-0.5 text-xs text-ink-muted">
            Defina quem realiza cada serviço, tempo customizado (em minutos) e a regra de distribuição do &ldquo;Qualquer disponível&rdquo;.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void salvarTudo()}
          disabled={saving || migrationPendente}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
        >
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Salvar regras
        </button>
      </div>

      {migrationPendente && (
        <div className="rounded-xl border border-warning-border bg-warning-bg/70 px-3.5 py-2.5 text-xs text-warning-ink">
          Para salvar alterações aqui, execute a migration{" "}
          <strong className="font-mono">0022_prompt9_agenda_e_publico.sql</strong> no SQL Editor do Supabase.
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            feedback.type === "ok"
              ? "border-success-border bg-success-bg text-success-ink"
              : "border-danger-border bg-danger-bg text-danger-ink"
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* C3: Rodízio justo */}
      <div className="space-y-3 rounded-xl border border-border-subtle bg-canvas/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <RefreshCw className="h-4 w-4 text-accent" />
            <p className="text-sm font-semibold text-ink">
              Rodízio do &ldquo;Qualquer disponível&rdquo;
            </p>
          </div>
          <div className="flex rounded-lg border border-border-subtle bg-surface p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setModoRodizio("menos_atendimentos")}
              className={`rounded-md px-2.5 py-1.5 font-medium transition cursor-pointer ${
                modoRodizio === "menos_atendimentos"
                  ? "bg-accent text-on-accent"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Menos atendimentos
            </button>
            <button
              type="button"
              onClick={() => setModoRodizio("fila_ordem")}
              className={`rounded-md px-2.5 py-1.5 font-medium transition cursor-pointer ${
                modoRodizio === "fila_ordem"
                  ? "bg-accent text-on-accent"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Ordem da fila
            </button>
          </div>
        </div>
        <p className="text-[11px] text-ink-muted">
          {modoRodizio === "menos_atendimentos"
            ? "Prioriza quem tem menos atendimentos no dia; em empate, quem está há mais tempo sem receber cliente."
            : "Alterna seguindo a ordem abaixo (quem está há mais tempo sem receber cliente vai primeiro)."}
        </p>

        <div className="flex flex-wrap gap-2">
          {barbeiros.map((b, idx) => (
            <div
              key={b.id}
              className="flex items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-2.5 py-1.5 text-xs"
            >
              <span className="font-mono font-bold text-accent-ink">{idx + 1}.</span>
              <span className="font-medium text-ink">{b.apelido || b.nome}</span>
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => moveBarber(idx, -1)}
                aria-label="Subir na fila"
                className="rounded p-0.5 text-ink-muted hover:bg-surface-muted hover:text-ink disabled:opacity-30 cursor-pointer"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={idx === barbeiros.length - 1}
                onClick={() => moveBarber(idx, 1)}
                aria-label="Descer na fila"
                className="rounded p-0.5 text-ink-muted hover:bg-surface-muted hover:text-ink disabled:opacity-30 cursor-pointer"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* B8 + C2: Serviços habilitados e duração customizada */}
      {barbeiros.length > 0 && servicos.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {barbeiros.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setSelectedBarberId(b.id)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  selectedBarberId === b.id
                    ? "border-accent bg-accent-soft text-accent-ink"
                    : "border-border-subtle bg-input text-ink-muted hover:text-ink"
                }`}
              >
                {b.apelido || b.nome}
              </button>
            ))}
          </div>

          {selectedBarberId && (
            <div className="divide-y divide-border-subtle rounded-xl border border-border-subtle bg-canvas/30">
              {servicos.map((s) => {
                const v = getVinculo(selectedBarberId, s.id);
                return (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Switch
                        checked={v.habilitado}
                        onChange={(val) =>
                          updateVinculo(selectedBarberId, s.id, { habilitado: val })
                        }
                        label={`Habilitar ${s.nome}`}
                      />
                      <div className="min-w-0">
                        <p className={`text-sm font-medium ${v.habilitado ? "text-ink" : "text-ink-muted line-through"}`}>
                          {s.nome}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          Padrão: {s.duracao_min} min
                        </p>
                      </div>
                    </div>
                    <label className="flex items-center gap-1.5 text-xs text-ink-muted">
                      <Clock className="h-3.5 w-3.5" />
                      <input
                        type="number"
                        min={5}
                        max={480}
                        step={5}
                        disabled={!v.habilitado}
                        value={v.duracao_min_custom ?? ""}
                        onChange={(e) => {
                          const raw = e.target.value;
                          updateVinculo(selectedBarberId, s.id, {
                            duracao_min_custom: raw === "" ? null : Number(raw),
                          });
                        }}
                        placeholder={`${s.duracao_min}`}
                        className="h-8 w-16 rounded-lg border border-border-subtle bg-input px-2 text-center text-xs tabular-nums text-ink focus:border-accent focus:outline-none disabled:opacity-45"
                      />
                      <span>min</span>
                    </label>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
