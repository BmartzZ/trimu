"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Loader2,
  Percent,
  RefreshCw,
} from "lucide-react";
import { Switch } from "@/components/ui/Switch";
import { buildPartialPatch } from "@/lib/patch-diff";

interface TaxasState {
  imposto_percentual: number;
  taxa_cartao_percentual: number;
  descontar_taxas_antes_comissao: boolean;
  pin_bloqueio_min: number;
}

export function TaxasImpostosCard() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [conflito, setConflito] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [migrationPendente, setMigrationPendente] = useState(false);
  const [tick, setTick] = useState(0);

  const [baseline, setBaseline] = useState<TaxasState>({
    imposto_percentual: 0,
    taxa_cartao_percentual: 0,
    descontar_taxas_antes_comissao: false,
    pin_bloqueio_min: 15,
  });

  const [impostoPct, setImpostoPct] = useState("0");
  const [taxaCartaoPct, setTaxaCartaoPct] = useState("0");
  const [descontarAntes, setDescontarAntes] = useState(false);
  const [pinBloqueioMin, setPinBloqueioMin] = useState("15");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/config/taxas", { signal: controller.signal })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error ?? "Erro ao carregar taxas.");
        return json;
      })
      .then((json) => {
        const nextBase: TaxasState = {
          imposto_percentual: Number(json.imposto_percentual ?? 0),
          taxa_cartao_percentual: Number(json.taxa_cartao_percentual ?? 0),
          descontar_taxas_antes_comissao: Boolean(
            json.descontar_taxas_antes_comissao ?? false
          ),
          pin_bloqueio_min: Number(json.pin_bloqueio_min ?? 15),
        };
        setBaseline(nextBase);
        setImpostoPct(String(nextBase.imposto_percentual));
        setTaxaCartaoPct(String(nextBase.taxa_cartao_percentual));
        setDescontarAntes(nextBase.descontar_taxas_antes_comissao);
        setPinBloqueioMin(String(nextBase.pin_bloqueio_min));
        setUpdatedAt(json.updated_at ?? null);
        setMigrationPendente(Boolean(json.migrationPendente));
        setConflito(null);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [tick]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setConflito(null);
    setSaved(false);

    const current: TaxasState = {
      imposto_percentual: Number(impostoPct.replace(",", ".")) || 0,
      taxa_cartao_percentual: Number(taxaCartaoPct.replace(",", ".")) || 0,
      descontar_taxas_antes_comissao: descontarAntes,
      pin_bloqueio_min: Math.max(1, Math.min(1440, Math.trunc(Number(pinBloqueioMin) || 15))),
    };

    const { patch, hasChanges } = buildPartialPatch(
      baseline as unknown as Record<string, unknown>,
      current as unknown as Record<string, unknown>
    );

    if (!hasChanges) {
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/config/taxas", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...patch,
          ...(updatedAt ? { expected_updated_at: updatedAt } : {}),
        }),
      });
      const json = await res.json();
      if (res.status === 409 && json.code === "CONFLITO_VERSAO") {
        setConflito(json.error);
        return;
      }
      if (!res.ok) {
        setError(json.error ?? "Não foi possível salvar.");
        return;
      }
      const nextBase: TaxasState = {
        imposto_percentual: Number(json.imposto_percentual ?? current.imposto_percentual),
        taxa_cartao_percentual: Number(
          json.taxa_cartao_percentual ?? current.taxa_cartao_percentual
        ),
        descontar_taxas_antes_comissao: Boolean(
          json.descontar_taxas_antes_comissao ?? current.descontar_taxas_antes_comissao
        ),
        pin_bloqueio_min: Number(json.pin_bloqueio_min ?? current.pin_bloqueio_min),
      };
      setBaseline(nextBase);
      setUpdatedAt(json.updated_at ?? updatedAt);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch {
      setError("Sem conexão ao salvar taxas.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6 space-y-4">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
          <Percent className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-base font-semibold text-ink">
            Imposto e taxa de cartão (%) — B9
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
            Descontados automaticamente do faturamento para calcular o{" "}
            <strong>Lucro líquido real</strong> no Painel de Controle. A taxa de
            cartão incide apenas sobre pagamentos em Crédito e Débito.
          </p>
        </div>
      </div>

      {migrationPendente && (
        <div className="flex items-start gap-2 rounded-xl border border-warning-border bg-warning-bg px-3.5 py-2.5 text-xs text-warning-ink">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Execute a migration{" "}
            <strong className="font-mono">0016_prompt5_seguranca_taxas.sql</strong>{" "}
            no SQL Editor para liberar o tempo de bloqueio configurável do PIN.
          </p>
        </div>
      )}

      {conflito && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning-border bg-warning-bg px-3.5 py-2.5 text-xs text-warning-ink">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {conflito}
          </span>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setTick((t) => t + 1);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-warning-border bg-surface px-2.5 font-semibold text-ink hover:bg-surface-muted cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Recarregar dados atuais
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
          {error}
        </div>
      )}

      {saved && (
        <div className="flex items-center gap-2 rounded-xl border border-success-border bg-success-bg px-3.5 py-2.5 text-xs text-success-ink">
          <Check className="h-4 w-4" />
          Taxas percentuais salvas com sucesso.
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 py-4 text-xs text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          Carregando taxas...
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label htmlFor="taxa-cartao" className="block text-xs font-medium text-ink">
                Taxa média de cartão (%)
              </label>
              <input
                id="taxa-cartao"
                type="number"
                step="0.01"
                min={0}
                max={30}
                value={taxaCartaoPct}
                onChange={(e) => setTaxaCartaoPct(e.target.value)}
                className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm tabular-nums focus:border-accent focus:outline-none"
              />
              <p className="text-[11px] text-ink-muted">
                Aplicada sobre crédito e débito.
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="imposto-pct" className="block text-xs font-medium text-ink">
                Imposto sobre faturamento (%)
              </label>
              <input
                id="imposto-pct"
                type="number"
                step="0.01"
                min={0}
                max={50}
                value={impostoPct}
                onChange={(e) => setImpostoPct(e.target.value)}
                className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm tabular-nums focus:border-accent focus:outline-none"
              />
              <p className="text-[11px] text-ink-muted">
                Ex.: Simples Nacional / alíquota média.
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="pin-bloq" className="block text-xs font-medium text-ink">
                Bloqueio do PIN (min)
              </label>
              <input
                id="pin-bloq"
                type="number"
                min={1}
                max={1440}
                value={pinBloqueioMin}
                onChange={(e) => setPinBloqueioMin(e.target.value)}
                className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm tabular-nums focus:border-accent focus:outline-none"
              />
              <p className="text-[11px] text-ink-muted">
                Após 5 erros seguidos no PIN do dono.
              </p>
            </div>
          </div>

          <div className="flex items-start justify-between gap-4 rounded-xl border border-border-subtle bg-canvas/60 p-4">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-ink">
                Descontar taxas antes da comissão dos barbeiros
              </p>
              <p className="text-xs leading-relaxed text-ink-muted">
                {descontarAntes
                  ? "Ativada: imposto e taxa de cartão são abatidos antes de calcular a comissão efetiva exibida no Painel."
                  : "Desligada (padrão): imposto e taxa de cartão descontam apenas do lucro da barbearia."}
              </p>
            </div>
            <Switch
              checked={descontarAntes}
              onChange={setDescontarAntes}
              label="Descontar taxas antes da comissão"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-5 text-xs font-bold text-on-accent hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Salvar taxas
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
