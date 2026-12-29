"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, Power, X } from "lucide-react";
import { formatDateShortPt, formatTimeInTz } from "@/lib/slots";
import { formatBRL } from "@/lib/money";
import { DatePicker } from "@/components/ui/DatePicker";
import { Select } from "@/components/ui/Select";
import { useEscapeKey } from "@/hooks/useEscapeKey";

interface FuturoItem {
  id: string;
  inicio: string;
  fim: string;
  servico_nome: string;
  preco_centavos: number;
  cliente_nome: string;
  cliente_whatsapp: string;
}

interface DestinoBarber {
  id: string;
  nome: string;
  apelido: string | null;
  cor_agenda: string;
}

interface ItemActionState {
  acao: "transferir" | "cancelar";
  destino_barbeiro_id: string;
}

export function DesligarBarbeiroModal({
  barbeiroId,
  barbeiroNome,
  onClose,
  onCompleted,
}: {
  barbeiroId: string | null;
  barbeiroNome: string;
  onClose: () => void;
  onCompleted: () => void;
}) {
  useEscapeKey(Boolean(barbeiroId), onClose);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fuso, setFuso] = useState("America/Sao_Paulo");
  const [futuros, setFuturos] = useState<FuturoItem[]>([]);
  const [destinos, setDestinos] = useState<DestinoBarber[]>([]);
  const [dataSaida, setDataSaida] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  });
  const [acoesMap, setAcoesMap] = useState<Record<string, ItemActionState>>({});
  const [bulkDestino, setBulkDestino] = useState("");
  const [confirmCheck, setConfirmCheck] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  useEffect(() => {
    if (!barbeiroId) return;
    const controller = new AbortController();
    fetch(`/api/admin/barbeiros/${barbeiroId}/desligar`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Erro ao carregar agenda futura.");
        return json;
      })
      .then((json) => {
        const list = (json.agendamentosFuturos ?? []) as FuturoItem[];
        const destList = (json.barbeirosDestino ?? []) as DestinoBarber[];
        const defaultDest = destList[0]?.id ?? "";
        const map: Record<string, ItemActionState> = {};
        for (const item of list) {
          map[item.id] = {
            acao: defaultDest ? "transferir" : "cancelar",
            destino_barbeiro_id: defaultDest,
          };
        }
        setFuturos(list);
        setDestinos(destList);
        setBulkDestino(defaultDest);
        setAcoesMap(map);
        setFuso((json.fusoHorario as string) || "America/Sao_Paulo");
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [barbeiroId]);

  if (!barbeiroId) return null;

  const canceladosCount = Object.values(acoesMap).filter(
    (a) => a.acao === "cancelar"
  ).length;
  const exigeDigitarApagar = canceladosCount > 0;
  const confirmado = exigeDigitarApagar
    ? confirmText.trim().toUpperCase() === "APAGAR"
    : confirmCheck;

  function applyBulkTransfer(destId: string) {
    setBulkDestino(destId);
    setAcoesMap(() => {
      const next: Record<string, ItemActionState> = {};
      for (const item of futuros) {
        next[item.id] = { acao: "transferir", destino_barbeiro_id: destId };
      }
      return next;
    });
  }

  function applyBulkCancel() {
    setAcoesMap((prev) => {
      const next: Record<string, ItemActionState> = { ...prev };
      for (const item of futuros) {
        next[item.id] = {
          acao: "cancelar",
          destino_barbeiro_id: prev[item.id]?.destino_barbeiro_id ?? "",
        };
      }
      return next;
    });
  }

  async function handleConfirm() {
    if (!confirmado) return;
    setBusy(true);
    setError(null);
    try {
      const acoes = futuros.map((item) => ({
        agendamento_id: item.id,
        acao: acoesMap[item.id]?.acao ?? "cancelar",
        destino_barbeiro_id:
          acoesMap[item.id]?.acao === "transferir"
            ? acoesMap[item.id]?.destino_barbeiro_id || null
            : null,
      }));
      const res = await fetch(`/api/admin/barbeiros/${barbeiroId}/desligar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data_saida: dataSaida, acoes }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível concluir o desligamento.");
        return;
      }
      onCompleted();
      onClose();
    } catch {
      setError("Erro de conexão ao desligar barbeiro.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      onClick={onClose}
      className="animate-trimu-backdrop fixed inset-0 z-[60] flex items-end justify-center bg-black/65 p-0 sm:items-center sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Desligar ${barbeiroNome}`}
        onClick={(e) => e.stopPropagation()}
        className="animate-trimu-sheet flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-danger-border/70 bg-surface shadow-pop sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border-subtle p-4 sm:p-5">
          <div>
            <h3 className="text-lg font-bold text-ink">
              Desligar / Desativar barbeiro
            </h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              <strong>{barbeiroNome}</strong> perderá o acesso na hora. Histórico
              e comissões antigas ficam 100% preservados.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-ink">
              Data de saída
            </label>
            <DatePicker value={dataSaida} onChange={setDataSaida} />
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin text-accent" />
              Verificando horários futuros...
            </div>
          ) : futuros.length === 0 ? (
            <div className="rounded-xl border border-border-subtle bg-canvas/60 p-4 text-xs text-ink-muted">
              Este barbeiro não possui agendamentos futuros abertos. Ao confirmar,
              ele será removido do link de agendamento e terá o login bloqueado
              imediatamente.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-ink">
                  {futuros.length}{" "}
                  {futuros.length === 1
                    ? "agendamento futuro"
                    : "agendamentos futuros"}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {destinos.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        applyBulkTransfer(bulkDestino || destinos[0].id)
                      }
                      className="h-7 rounded-lg border border-accent/40 bg-accent-soft px-2.5 text-[11px] font-semibold text-accent-ink cursor-pointer"
                    >
                      Transferir todos
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={applyBulkCancel}
                    className="h-7 rounded-lg border border-danger-border bg-danger-bg px-2.5 text-[11px] font-semibold text-danger-ink cursor-pointer"
                  >
                    Cancelar todos
                  </button>
                </div>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {futuros.map((item) => {
                  const st = acoesMap[item.id] ?? {
                    acao: "cancelar",
                    destino_barbeiro_id: "",
                  };
                  const localDay = new Intl.DateTimeFormat("en-CA", {
                    timeZone: fuso,
                    year: "numeric",
                    month: "2-digit",
                    day: "2-digit",
                  }).format(new Date(item.inicio));
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-border-subtle bg-canvas/55 p-3 space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-bold text-ink">
                            {item.cliente_nome}
                          </p>
                          <p className="text-[11px] text-ink-muted tabular-nums">
                            {formatDateShortPt(localDay, fuso)} às{" "}
                            {formatTimeInTz(item.inicio, fuso)} ·{" "}
                            {item.servico_nome} ({formatBRL(item.preco_centavos)})
                          </p>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          {destinos.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setAcoesMap((p) => ({
                                  ...p,
                                  [item.id]: {
                                    acao: "transferir",
                                    destino_barbeiro_id:
                                      st.destino_barbeiro_id || destinos[0].id,
                                  },
                                }))
                              }
                              className={`h-7 rounded-md border px-2 text-[10px] font-semibold cursor-pointer ${
                                st.acao === "transferir"
                                  ? "border-accent bg-accent-soft text-accent-ink"
                                  : "border-border-subtle bg-surface text-ink-muted"
                              }`}
                            >
                              Transferir
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setAcoesMap((p) => ({
                                ...p,
                                [item.id]: {
                                  ...st,
                                  acao: "cancelar",
                                },
                              }))
                            }
                            className={`h-7 rounded-md border px-2 text-[10px] font-semibold cursor-pointer ${
                              st.acao === "cancelar"
                                ? "border-danger-border bg-danger-bg text-danger-ink"
                                : "border-border-subtle bg-surface text-ink-muted"
                            }`}
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                      {st.acao === "transferir" && destinos.length > 0 && (
                        <Select
                          value={st.destino_barbeiro_id || destinos[0].id}
                          onChange={(val) =>
                            setAcoesMap((p) => ({
                              ...p,
                              [item.id]: {
                                acao: "transferir",
                                destino_barbeiro_id: val,
                              },
                            }))
                          }
                          options={destinos.map((d) => ({
                            value: d.id,
                            label: d.apelido || d.nome,
                            dotColor: d.cor_agenda,
                          }))}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* S4: confirmação explícita */}
          {exigeDigitarApagar ? (
            <div className="space-y-1.5 rounded-xl border border-danger-border bg-danger-bg/50 p-3">
              <label
                htmlFor="s10-apagar"
                className="block text-xs text-danger-ink"
              >
                Você optou por cancelar <strong>{canceladosCount}</strong>{" "}
                horário(s) futuro(s). Digite{" "}
                <strong className="font-mono">APAGAR</strong> para confirmar o
                desligamento:
              </label>
              <input
                id="s10-apagar"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="APAGAR"
                className="h-10 w-full rounded-lg border border-danger-border bg-surface px-3 font-mono text-sm uppercase tracking-wider text-ink focus:outline-none"
              />
            </div>
          ) : (
            <label className="flex items-start gap-2.5 rounded-xl border border-border-subtle bg-canvas/50 p-3 text-xs text-ink-muted cursor-pointer">
              <input
                type="checkbox"
                checked={confirmCheck}
                onChange={(e) => setConfirmCheck(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded accent-danger-ink"
              />
              <span>
                Confirmo o desligamento imediato de{" "}
                <strong className="text-ink">{barbeiroNome}</strong> (o histórico
                e comissões serão preservados).
              </span>
            </label>
          )}
        </div>

        <div className="flex gap-2 border-t border-border-subtle p-4">
          <button
            type="button"
            onClick={onClose}
            className="h-11 flex-1 rounded-xl border border-border-subtle text-sm font-medium text-ink hover:bg-surface-muted cursor-pointer"
          >
            Voltar
          </button>
          <button
            type="button"
            disabled={busy || loading || !confirmado}
            onClick={handleConfirm}
            className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-danger-ink text-sm font-bold text-canvas transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Power className="h-4 w-4" />
            )}
            Confirmar saída
          </button>
        </div>
      </div>
    </div>
  );
}
