"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, Loader2, Search, UserCheck, X } from "lucide-react";
import { formatBRL } from "@/lib/money";
import { formatPhoneBR } from "@/lib/phone";
import { ORIGENS_SELECIONAVEIS } from "@/lib/constants";
import { getDayOfWeekFromDateStr, hhmmToMinutes } from "@/lib/slots";
import { Select } from "@/components/ui/Select";
import { DatePicker } from "@/components/ui/DatePicker";
import { TimePicker } from "@/components/ui/TimePicker";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { clearDraft, loadDraft, saveDraft } from "@/lib/form-draft";
import { emitSessionExpired } from "@/components/layout/SessionGuard";
import type {
  Barbeiro,
  HorarioBarbearia,
  HorarioBarbeiro,
  OrigemCliente,
  Servico,
} from "@/types/database";

interface ClienteResumo {
  id: string;
  nome: string;
  telefone_whatsapp: string;
  origem_inicial: OrigemCliente;
}

export function ModalEncaixe({
  open,
  onClose,
  onSaved,
  isDono,
  barbeiros,
  servicos,
  defaultBarbeiroId,
  defaultData,
  defaultHora,
  horariosLoja = [],
  horariosBarbeiros = [],
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  isDono: boolean;
  barbeiros: Barbeiro[];
  servicos: Servico[];
  defaultBarbeiroId: string;
  defaultData: string;
  defaultHora: string;
  horariosLoja?: HorarioBarbearia[];
  horariosBarbeiros?: HorarioBarbeiro[];
}) {
  const [barbeiroId, setBarbeiroId] = useState(defaultBarbeiroId);
  // C6: Múltiplos serviços no mesmo encaixe
  const [selectedServicoIds, setSelectedServicoIds] = useState<string[]>(
    servicos[0]?.id ? [servicos[0].id] : []
  );
  const [data, setData] = useState(defaultData);
  const [hora, setHora] = useState(defaultHora);

  const [busca, setBusca] = useState("");
  const [resultados, setResultados] = useState<ClienteResumo[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [clienteSelecionado, setClienteSelecionado] =
    useState<ClienteResumo | null>(null);

  const [novoNome, setNovoNome] = useState("");
  const [novoTelefone, setNovoTelefone] = useState("");
  const [semContato, setSemContato] = useState(false);
  const [origem, setOrigem] = useState<OrigemCliente>("porta");
  const [observacoes, setObservacoes] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // B8: Confirmação explícita para encaixe sobreposto (somente dono)
  const [confirmSobrepor, setConfirmSobrepor] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);

  const draftKey = "modal-encaixe";

  useEscapeKey(open, onClose);

  const resumoServicos = useMemo(() => {
    const escolhidos = servicos.filter((s) => selectedServicoIds.includes(s.id));
    return {
      preco: escolhidos.reduce((sum, s) => sum + s.preco_centavos, 0),
      duracao: escolhidos.reduce((sum, s) => sum + s.duracao_min, 0),
      qtd: escolhidos.length,
    };
  }, [servicos, selectedServicoIds]);

  function toggleServicoId(id: string) {
    setConfirmSobrepor(false);
    setSelectedServicoIds((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((x) => x !== id)
          : prev
        : [...prev, id]
    );
  }

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      const saved = loadDraft<{
        novoNome: string;
        novoTelefone: string;
        servicoId: string;
        origem: OrigemCliente;
        observacoes: string;
      }>(draftKey);
      if (
        saved &&
        (saved.novoNome.trim() ||
          saved.novoTelefone.trim() ||
          saved.observacoes.trim())
      ) {
        setNovoNome(saved.novoNome);
        setNovoTelefone(saved.novoTelefone);
        if (saved.servicoId && servicos.some((s) => s.id === saved.servicoId)) {
          setSelectedServicoIds([saved.servicoId]);
        }
        if (saved.origem) setOrigem(saved.origem);
        setObservacoes(saved.observacoes);
        setDraftRestored(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, servicos]);

  useEffect(() => {
    if (!open || clienteSelecionado) return;
    const timer = window.setTimeout(() => {
      if (novoNome.trim() || novoTelefone.trim() || observacoes.trim()) {
        saveDraft(draftKey, {
          novoNome,
          novoTelefone,
          servicoId: selectedServicoIds[0] ?? "",
          origem,
          observacoes,
        });
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [open, clienteSelecionado, novoNome, novoTelefone, selectedServicoIds, origem, observacoes]);

  useEffect(() => {
    if (!open || clienteSelecionado || busca.trim().length < 2) {
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/clientes/buscar?q=${encodeURIComponent(busca.trim())}`, {
        signal: controller.signal,
      })
        .then((r) => r.json())
        .then((json) => {
          setResultados((json.clientes ?? []) as ClienteResumo[]);
          setBuscando(false);
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setResultados([]);
            setBuscando(false);
          }
        });
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [busca, open, clienteSelecionado]);

  if (!open) return null;

  async function enviar(permitirSobreposto: boolean) {
    setSaving(true);
    setError(null);

    try {
      const res = await fetch("/api/agenda/agendamentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          barbeiroId,
          servicoIds: selectedServicoIds,
          data,
          hora,
          clienteId: clienteSelecionado?.id ?? null,
          clienteNome: clienteSelecionado ? null : (novoNome || busca).trim(),
          clienteTelefone:
            clienteSelecionado || semContato ? null : novoTelefone,
          semContato: clienteSelecionado ? false : semContato,
          permitirSobreposto,
          origemCliente: origem,
          observacoes: observacoes || null,
        }),
      });
      if (res.status === 401) {
        emitSessionExpired();
        setError("Sua sessão expirou. Seu rascunho foi salvo — entre novamente.");
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        if (res.status === 409 && json.code === "HORARIO_OCUPADO" && json.podeSobrepor) {
          setConfirmSobrepor(true);
        }
        setError(json.error ?? "Não foi possível criar o encaixe.");
        return;
      }
      clearDraft(draftKey);
      setDraftRestored(false);
      setConfirmSobrepor(false);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void enviar(false);
  }

  return (
    <div
      onClick={onClose}
      className="animate-trimu-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4 sm:backdrop-blur-[2px]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Novo encaixe ou agendamento"
        onClick={(e) => e.stopPropagation()}
        className="animate-trimu-sheet max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-border-strong/70 bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6"
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-ink">Novo encaixe / agendamento</h3>
            <p className="text-xs text-ink-muted">
              Para cliente de porta ou que chamou no WhatsApp.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {draftRestored && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-info-border bg-info-bg px-3 py-2 text-xs text-info-ink">
              <span>Rascunho restaurado automaticamente.</span>
              <button
                type="button"
                onClick={() => {
                  clearDraft(draftKey);
                  setDraftRestored(false);
                  setNovoNome("");
                  setNovoTelefone("");
                  setObservacoes("");
                }}
                className="font-semibold underline cursor-pointer"
              >
                Dispensar
              </button>
            </div>
          )}

          {confirmSobrepor ? (
            <div className="space-y-3 rounded-xl border border-warning-border bg-warning-bg/85 p-3.5 text-warning-ink">
              <div className="flex items-start gap-2 text-xs">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-bold">Confirmar encaixe sobreposto?</p>
                  <p className="mt-0.5">
                    Já existe um atendimento nesse horário. Ao confirmar, o encaixe ficará salvo na agenda interna e registrado na auditoria.
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmSobrepor(false);
                    setError(null);
                  }}
                  className="h-9 flex-1 rounded-lg border border-warning-border bg-surface text-xs font-semibold text-ink cursor-pointer"
                >
                  Trocar horário
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void enviar(true)}
                  className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-warning-ink text-xs font-bold text-white hover:opacity-90 disabled:opacity-60 cursor-pointer"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Confirmar sobreposto
                </button>
              </div>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger-ink">
              {error}
            </div>
          ) : null}

          {/* Busca rápida de cliente */}
          {clienteSelecionado ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-success-border bg-success-bg p-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <UserCheck className="h-4 w-4 shrink-0 text-success-ink" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-success-ink">
                    {clienteSelecionado.nome}
                  </p>
                  <p className="text-xs tabular-nums text-success-ink/80">
                    {formatPhoneBR(clienteSelecionado.telefone_whatsapp)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setClienteSelecionado(null);
                  setBusca("");
                }}
                className="text-xs font-medium text-success-ink underline cursor-pointer"
              >
                Trocar
              </button>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-border-subtle bg-canvas/60 p-3.5">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Buscar cliente (nome ou WhatsApp)
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                  <input
                    value={busca}
                    onChange={(e) => {
                      const val = e.target.value;
                      setBusca(val);
                      if (val.trim().length < 2) {
                        setResultados([]);
                        setBuscando(false);
                      } else {
                        setBuscando(true);
                      }
                    }}
                    placeholder="Digite nome ou telefone..."
                    className="h-10 w-full rounded-lg border border-border-subtle bg-input pl-9 pr-3 text-sm focus:border-accent focus:outline-none"
                  />
                  {buscando && (
                    <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-accent" />
                  )}
                </div>
                {resultados.length > 0 && (
                  <div className="max-h-40 overflow-y-auto rounded-lg border border-border-subtle bg-surface divide-y divide-border-subtle">
                    {resultados.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setClienteSelecionado(c);
                          if (c.origem_inicial !== "nao_informada") {
                            setOrigem(c.origem_inicial);
                          }
                        }}
                        className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-surface-muted cursor-pointer"
                      >
                        <span className="font-medium text-ink">{c.nome}</span>
                        <span className="text-xs tabular-nums text-ink-muted">
                          {formatPhoneBR(c.telefone_whatsapp)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2 border-t border-border-subtle/70 pt-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-ink-muted">
                    Ou novo cliente — Nome
                  </label>
                  <input
                    required={!clienteSelecionado}
                    value={novoNome}
                    onChange={(e) => setNovoNome(e.target.value)}
                    placeholder="Ex.: João Silva"
                    className="h-10 w-full rounded-lg border border-border-subtle bg-input px-3 text-sm focus:border-accent focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-ink-muted">
                    WhatsApp {semContato && "(dispensado)"}
                  </label>
                  <input
                    required={!clienteSelecionado && !semContato}
                    disabled={semContato}
                    type="tel"
                    value={semContato ? "" : novoTelefone}
                    onChange={(e) => setNovoTelefone(formatPhoneBR(e.target.value))}
                    placeholder={
                      semContato ? "Cliente sem contato" : "(11) 99999-9999"
                    }
                    className="h-10 w-full rounded-lg border border-border-subtle bg-input px-3 text-sm tabular-nums focus:border-accent focus:outline-none disabled:opacity-55"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-ink-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={semContato}
                  onChange={(e) => {
                    setSemContato(e.target.checked);
                    if (e.target.checked) setNovoTelefone("");
                  }}
                  className="h-4 w-4 rounded accent-accent"
                />
                <span>
                  Cliente sem contato (cliente de porta — fora de envios de mensagem)
                </span>
              </label>
            </div>
          )}

          {/* Serviços (C6: seleção múltipla) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-sm font-medium text-ink">
                Serviço(s)
              </label>
              <span className="text-xs font-semibold tabular-nums text-accent-ink">
                {resumoServicos.duracao} min · {formatBRL(resumoServicos.preco)}
              </span>
            </div>
            <div className="max-h-36 overflow-y-auto rounded-xl border border-border-subtle bg-canvas/40 divide-y divide-border-subtle">
              {servicos.map((s) => {
                const checked = selectedServicoIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleServicoId(s.id)}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition cursor-pointer ${
                      checked ? "bg-accent-soft/50 text-ink" : "hover:bg-surface-muted text-ink-muted"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          checked
                            ? "border-accent bg-accent text-on-accent"
                            : "border-border-strong bg-input"
                        }`}
                      >
                        {checked && <Check className="h-3 w-3" />}
                      </span>
                      <span className="truncate font-medium">{s.nome}</span>
                    </span>
                    <span className="shrink-0 tabular-nums opacity-85">
                      {s.duracao_min}m · {formatBRL(s.preco_centavos)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-ink">Barbeiro</label>
            <Select
              disabled={!isDono}
              value={barbeiroId}
              onChange={(val) => {
                setConfirmSobrepor(false);
                setBarbeiroId(val);
              }}
              options={barbeiros.map((b) => ({
                value: b.id,
                label: b.apelido || b.nome,
                dotColor: b.cor_agenda,
              }))}
            />
          </div>

          {/* Data e hora */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-ink">Data</label>
              <DatePicker
                value={data}
                onChange={(val) => {
                  setConfirmSobrepor(false);
                  setData(val);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-ink">Horário</label>
              <TimePicker
                value={hora}
                onChange={(val) => {
                  setConfirmSobrepor(false);
                  setHora(val);
                }}
                minuteStep={5}
                className="w-full h-11 rounded-xl px-3.5"
              />
            </div>
          </div>

          {(() => {
            if (!data || !hora) return null;
            const dow = getDayOfWeekFromDateStr(data);
            const esc = horariosBarbeiros.find(
              (h) => h.barbeiro_id === barbeiroId && h.dia_semana === dow
            );
            const loja = horariosLoja.find((h) => h.dia_semana === dow);
            const almIni = esc ? esc.almoco_inicio : loja?.intervalo_inicio;
            const almFim = esc ? esc.almoco_fim : loja?.intervalo_fim;
            const as = hhmmToMinutes(almIni);
            const ae = hhmmToMinutes(almFim);
            const hs = hhmmToMinutes(hora);
            const dur = resumoServicos.duracao || 30;
            if (as === null || ae === null || hs === null) return null;
            const he = hs + dur;
            if (hs >= ae || he <= as) return null;
            const barbNome =
              barbeiros.find((b) => b.id === barbeiroId)?.apelido ||
              barbeiros.find((b) => b.id === barbeiroId)?.nome ||
              "profissional";
            return (
              <div className="flex items-start gap-2 rounded-xl border border-warning-border bg-warning-bg/75 px-3 py-2 text-xs text-warning-ink">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Atenção: este horário cai no intervalo de almoço de{" "}
                  <strong>{barbNome}</strong> ({String(almIni).slice(0, 5)}–{String(almFim).slice(0, 5)}).
                </span>
              </div>
            );
          })()}

          {/* Origem */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Origem do cliente
            </p>
            <div className="flex flex-wrap gap-1.5">
              {ORIGENS_SELECIONAVEIS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => setOrigem(o.value)}
                  className={`h-8 rounded-lg border px-2.5 text-xs font-medium transition cursor-pointer ${
                    origem === o.value
                      ? "border-accent bg-accent-soft text-accent-ink"
                      : "border-border-subtle bg-input text-ink-muted hover:text-ink"
                  }`}
                >
                  {o.short}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-ink">
              Observação <span className="font-normal text-ink-muted">(opcional)</span>
            </label>
            <input
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Anotação rápida do atendimento"
              className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => {
                clearDraft(draftKey);
                setDraftRestored(false);
                onClose();
              }}
              className="h-11 flex-1 rounded-xl border border-border-subtle text-sm font-medium text-ink hover:bg-surface-muted cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || selectedServicoIds.length === 0 || barbeiros.length === 0}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-bold text-on-accent hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {saving ? "Salvando..." : "Confirmar encaixe"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
