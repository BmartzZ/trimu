"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Check,
  Copy,
  History,
  Loader2,
  MessageCircle,
  Pencil,
  Search,
  Upload,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { formatBRL } from "@/lib/money";
import { buildWhatsAppUrl, formatPhoneBR } from "@/lib/phone";
import {
  buildRemarketingMsg,
  getOrigemLabel,
  getPagamentoLabel,
  ORIGENS_CLIENTE,
  STATUS_META,
} from "@/lib/constants";
import { formatDateShortPt, formatTimeInTz } from "@/lib/slots";
import { clearDraft, loadDraft, saveDraft } from "@/lib/form-draft";
import { isLoggingOut, LOGOUT_EVENT } from "@/lib/logout-signal";
import { emitSessionExpired } from "@/components/layout/SessionGuard";
import { Select } from "@/components/ui/Select";
import { ModalImportarClientes } from "@/components/clientes/ModalImportarClientes";
import { ModalImportarHistorico } from "@/components/clientes/ModalImportarHistorico";
import { ModalNovoCliente } from "@/components/clientes/ModalNovoCliente";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import type {
  FormaPagamento,
  OrigemCliente,
  StatusAgendamento,
} from "@/types/database";

interface ClienteRow {
  id: string;
  nome: string;
  email: string | null;
  telefone_whatsapp: string;
  sem_contato?: boolean;
  ativo?: boolean;
  origem_inicial: OrigemCliente;
  observacoes: string | null;
  total_visitas: number;
  total_gasto_centavos: number;
  ultima_visita_em: string | null;
  ultimo_servico: string | null;
  ultimo_barbeiro: string | null;
  dias_sem_voltar: number | null;
  status_retencao: "sumido" | "recorrente" | "novo" | "sem_visita";
}

interface ClientesPayload {
  diasClienteSumido: number;
  contadores: {
    todos: number;
    sumidos: number;
    recorrentes: number;
    novos: number;
    arquivados?: number;
  };
  clientes: ClienteRow[];
}

interface HistoricoItem {
  id: string;
  inicio: string;
  servico_nome: string;
  valor_centavos: number;
  status: StatusAgendamento;
  forma_pagamento: FormaPagamento | null;
  origem_cliente: OrigemCliente;
  importado_historico?: boolean;
  barbeiro_nome: string;
}

const BADGE_MAP = {
  sumido: {
    label: "Sumido",
    cls: "border-warning-border bg-warning-bg text-warning-ink",
  },
  recorrente: {
    label: "Recorrente",
    cls: "border-success-border bg-success-bg text-success-ink",
  },
  novo: {
    label: "Novo",
    cls: "border-info-border bg-info-bg text-info-ink",
  },
  sem_visita: {
    label: "Sem visita",
    cls: "border-border-subtle bg-surface-muted text-ink-muted",
  },
} as const;

export function ClientesView({
  nomeBarbearia,
  bookingUrl,
}: {
  nomeBarbearia: string;
  bookingUrl?: string;
}) {
  const searchParams = useSearchParams();
  const initialFiltro = searchParams.get("filtro") ?? "todos";

  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState(initialFiltro);
  const [statusAtivo, setStatusAtivo] = useState<"ativos" | "arquivados">("ativos");
  const [origemFiltro, setOrigemFiltro] = useState("todas");
  const [payload, setPayload] = useState<ClientesPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  // Modal de edição e histórico
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importHistOpen, setImportHistOpen] = useState(false);
  const [novoOpen, setNovoOpen] = useState(false);

  useEffect(() => {
    if (isLoggingOut()) return;
    const controller = new AbortController();
    const onLogout = () => controller.abort();
    window.addEventListener(LOGOUT_EVENT, onLogout);
    const timer = setTimeout(() => {
      const qs = new URLSearchParams({
        filtro,
        origem: origemFiltro,
        statusAtivo,
        q: busca.trim(),
      });
      fetch(`/api/clientes?${qs.toString()}`, { signal: controller.signal })
        .then(async (r) => {
          if (isLoggingOut()) {
            controller.abort();
            return null;
          }
          if (r.status === 401) {
            emitSessionExpired();
            throw new Error("Sua sessão expirou. Entre novamente para carregar os clientes.");
          }
          const json = await r.json();
          if (!r.ok) throw new Error(json.error ?? "Erro ao carregar clientes.");
          return json as ClientesPayload;
        })
        .then((json) => {
          if (!json) return;
          setPayload(json);
          setError(null);
          setLoading(false);
        })
        .catch((err) => {
          if (controller.signal.aborted || isLoggingOut()) return;
          setError(
            err instanceof Error
              ? err.message
              : "Erro de conexão ao carregar clientes."
          );
          setLoading(false);
        });
    }, 180);

    return () => {
      window.removeEventListener(LOGOUT_EVENT, onLogout);
      clearTimeout(timer);
      controller.abort();
    };
  }, [busca, filtro, origemFiltro, statusAtivo, refreshTick]);

  async function copiarMensagem(id: string, msg: string) {
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignora erro de clipboard
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Clientes</h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            Filtre por origem (ex.: Anúncios / Ads), edite cadastros, veja o histórico e resgate sumidos em 1 toque.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setNovoOpen(true)}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent shadow-calm transition hover:bg-accent-hover cursor-pointer"
          >
            <UserPlus className="h-4 w-4" />
            Novo cliente
          </button>
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-accent/45 bg-accent-soft px-4 text-xs font-bold text-accent-ink shadow-calm transition hover:bg-accent hover:text-on-accent cursor-pointer"
          >
            <Upload className="h-4 w-4" />
            Importar clientes
          </button>
          <button
            type="button"
            onClick={() => setImportHistOpen(true)}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-border-subtle bg-surface px-4 text-xs font-bold text-ink shadow-calm transition hover:border-accent/50 cursor-pointer"
          >
            <History className="h-4 w-4 text-accent" />
            Importar histórico
          </button>
        </div>
      </div>

      {/* Busca + filtros */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-surface p-3.5 shadow-calm">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              value={busca}
              onChange={(e) => {
                setBusca(e.target.value);
                setLoading(true);
              }}
              placeholder="Buscar por nome, e-mail ou WhatsApp..."
              className="h-10 w-full rounded-xl border border-border-subtle bg-input pl-9 pr-3 text-sm focus:border-accent focus:outline-none"
            />
          </div>
          <div className="w-full sm:w-52">
            <Select
              value={origemFiltro}
              onChange={(val) => {
                setOrigemFiltro(val);
                setLoading(true);
              }}
              options={[
                { value: "todas", label: "Todas as origens" },
                ...ORIGENS_CLIENTE.map((o) => ({
                  value: o.value,
                  label: o.label,
                })),
              ]}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["todos", `Todos (${payload?.contadores.todos ?? 0})`],
                ["sumidos", `Sumidos (${payload?.contadores.sumidos ?? 0})`],
                ["recorrentes", `Recorr. (${payload?.contadores.recorrentes ?? 0})`],
                ["novos", `Novos (${payload?.contadores.novos ?? 0})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setStatusAtivo("ativos");
                  setFiltro(key);
                  setLoading(true);
                }}
                className={`h-9 rounded-xl border px-3 text-xs font-semibold transition cursor-pointer ${
                  statusAtivo === "ativos" && filtro === key
                    ? "border-accent/50 bg-accent-soft text-accent-ink"
                    : "border-border-subtle bg-input text-ink-muted hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setStatusAtivo(statusAtivo === "arquivados" ? "ativos" : "arquivados");
                setFiltro("todos");
                setLoading(true);
              }}
              className={`h-9 rounded-xl border px-3 text-xs font-semibold transition cursor-pointer ${
                statusAtivo === "arquivados"
                  ? "border-border-strong bg-surface-muted text-ink"
                  : "border-border-subtle bg-input text-ink-muted hover:text-ink"
              }`}
            >
              Arquivados ({payload?.contadores.arquivados ?? 0})
            </button>
          </div>
          <p className="text-[11px] text-ink-muted">
            Sumidos = sem atendimento concluído acima do limite configurado em Barbearia.
          </p>
          {loading && payload && (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
              Atualizando...
            </span>
          )}
        </div>
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-ink">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setError(null);
              setRefreshTick((t) => t + 1);
            }}
            className="rounded-lg border border-danger-border bg-surface px-3 py-1 text-xs font-semibold text-ink transition hover:bg-surface-muted cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Lista */}
      {loading && !payload ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-border-subtle bg-surface py-16 text-sm text-ink-muted">
          <Loader2 className="h-5 w-5 animate-spin text-accent" />
          Carregando clientes...
        </div>
      ) : error && !payload ? (
        <div className="rounded-2xl border border-danger-border bg-danger-bg/60 p-10 text-center text-sm text-danger-ink space-y-2">
          <p className="font-semibold">Não foi possível carregar os clientes</p>
          <p className="text-xs opacity-90">{error}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setError(null);
              setRefreshTick((t) => t + 1);
            }}
            className="mt-1 inline-flex h-9 items-center rounded-lg border border-danger-border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-muted cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      ) : (payload?.clientes.length ?? 0) === 0 ? (
        <div className="rounded-2xl border border-dashed border-border-subtle bg-surface p-10 text-center text-sm text-ink-muted">
          <Users className="mx-auto mb-2 h-6 w-6 text-ink-muted/70" />
          Nenhum cliente encontrado com este filtro.
        </div>
      ) : (
        <div
          className={`grid gap-3 transition-opacity sm:grid-cols-2 ${
            loading ? "opacity-65" : ""
          }`}
        >
          {payload?.clientes.map((c) => {
            const badge = BADGE_MAP[c.status_retencao];
            const msg =
              c.status_retencao === "sumido"
                ? buildRemarketingMsg({
                    clienteNome: c.nome,
                    nomeBarbearia,
                    diasSemVoltar: c.dias_sem_voltar,
                    bookingUrl,
                  })
                : `Olá ${c.nome.split(" ")[0]}! Tudo bem? Aqui é da ${nomeBarbearia}.`;
            const copied = copiedId === c.id;
            return (
              <div
                key={c.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-border-subtle bg-surface p-4 shadow-calm transition hover:border-border-strong"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-bold text-ink hover:text-accent-ink transition">
                        {c.nome}
                      </p>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs tabular-nums text-ink-muted">
                      {c.sem_contato || !c.telefone_whatsapp ? (
                        <span className="rounded bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium">
                          Sem contato
                        </span>
                      ) : (
                        formatPhoneBR(c.telefone_whatsapp)
                      )}{" "}
                      · Origem: {getOrigemLabel(c.origem_inicial)}
                    </p>
                    {c.observacoes && (
                      <p className="mt-1 truncate text-[11px] italic text-ink-muted/90">
                        “{c.observacoes}”
                      </p>
                    )}
                  </button>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedId(c.id)}
                      title="Ver histórico e editar"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border-subtle bg-input text-ink-muted transition hover:border-accent/50 hover:text-ink cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    {c.status_retencao === "sumido" && (
                      <button
                        type="button"
                        onClick={() => copiarMensagem(c.id, msg)}
                        title="Copiar mensagem de resgate com link"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border-subtle bg-input text-ink-muted transition hover:border-accent/50 hover:text-ink cursor-pointer"
                      >
                        {copied ? (
                          <Check className="h-3.5 w-3.5 text-success-ink" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                    {!c.sem_contato && c.telefone_whatsapp && (
                      <a
                        href={buildWhatsAppUrl(c.telefone_whatsapp, msg)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-success-border bg-success-bg px-3 text-xs font-semibold text-success-ink hover:opacity-90"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        {c.status_retencao === "sumido" ? "Resgatar" : "WhatsApp"}
                      </a>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle/70 pt-2.5 text-[11px] text-ink-muted">
                  <span>
                    <strong className="text-ink tabular-nums">
                      {c.total_visitas}
                    </strong>{" "}
                    {c.total_visitas === 1 ? "visita" : "visitas"} · Total:{" "}
                    <strong className="text-ink tabular-nums">
                      {formatBRL(c.total_gasto_centavos)}
                    </strong>
                  </span>
                  {c.dias_sem_voltar !== null && (
                    <span className="tabular-nums">
                      {c.dias_sem_voltar === 0
                        ? "Veio hoje"
                        : `Há ${c.dias_sem_voltar} dia(s)`}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedId && (
        <ClienteDetalheModal
          key={selectedId}
          clienteId={selectedId}
          onClose={() => setSelectedId(null)}
          onSaved={() => setRefreshTick((t) => t + 1)}
        />
      )}

      {importOpen && (
        <ModalImportarClientes
          open={importOpen}
          onClose={() => setImportOpen(false)}
          onImported={() => setRefreshTick((t) => t + 1)}
        />
      )}

      {importHistOpen && (
        <ModalImportarHistorico
          open={importHistOpen}
          onClose={() => setImportHistOpen(false)}
          onImported={() => setRefreshTick((t) => t + 1)}
        />
      )}

      {novoOpen && (
        <ModalNovoCliente
          open={novoOpen}
          onClose={() => setNovoOpen(false)}
          onCreated={() => setRefreshTick((t) => t + 1)}
        />
      )}
    </div>
  );
}

function ClienteDetalheModal({
  clienteId,
  onClose,
  onSaved,
}: {
  clienteId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  useEscapeKey(true, onClose);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState(false);
  const [fuso, setFuso] = useState("America/Sao_Paulo");
  const [historico, setHistorico] = useState<HistoricoItem[]>([]);

  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [semContato, setSemContato] = useState(false);
  const [email, setEmail] = useState("");
  const [origem, setOrigem] = useState<OrigemCliente>("nao_informada");
  const [observacoes, setObservacoes] = useState("");
  const [ativo, setAtivo] = useState(true);
  const [draftRestored, setDraftRestored] = useState(false);

  const draftKey = `cliente:${clienteId}`;

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/clientes/${clienteId}`, { signal: controller.signal })
      .then(async (res) => {
        if (res.status === 401) {
          emitSessionExpired();
          throw new Error("Sua sessão expirou. Entre novamente para editar este cliente.");
        }
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Erro ao carregar cliente.");
        return json;
      })
      .then((json) => {
        const cli = json.cliente as {
          nome: string;
          telefone_whatsapp: string;
          sem_contato?: boolean;
          ativo?: boolean;
          email: string | null;
          origem_inicial: OrigemCliente;
          observacoes: string | null;
        };
        const saved = loadDraft<{
          nome: string;
          telefone: string;
          email: string;
          origem: OrigemCliente;
          observacoes: string;
        }>(draftKey);
        if (saved) {
          setNome(saved.nome);
          setTelefone(saved.telefone);
          setEmail(saved.email);
          setOrigem(saved.origem);
          setObservacoes(saved.observacoes);
          setDraftRestored(true);
        } else {
          setNome(cli.nome);
          setTelefone(formatPhoneBR(cli.telefone_whatsapp));
          setSemContato(Boolean(cli.sem_contato) || !cli.telefone_whatsapp);
          setEmail(cli.email ?? "");
          setOrigem(cli.origem_inicial);
          setObservacoes(cli.observacoes ?? "");
          setAtivo(cli.ativo !== false);
        }
        setHistorico((json.historico ?? []) as HistoricoItem[]);
        setFuso((json.fusoHorario as string) ?? "America/Sao_Paulo");
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [clienteId, draftKey]);

  useEffect(() => {
    if (loading) return;
    const timer = window.setTimeout(() => {
      saveDraft(draftKey, { nome, telefone, email, origem, observacoes });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [loading, draftKey, nome, telefone, email, origem, observacoes]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedMsg(false);
    try {
      const res = await fetch(`/api/clientes/${clienteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome,
          telefone_whatsapp: semContato ? "" : telefone,
          sem_contato: semContato,
          email: email.trim(),
          origem_inicial: origem,
          observacoes: observacoes.trim() || null,
        }),
      });
      if (res.status === 401) {
        emitSessionExpired();
        setError("Sua sessão expirou. Seu rascunho foi salvo — entre novamente.");
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível salvar.");
        return;
      }
      clearDraft(draftKey);
      setDraftRestored(false);
      setSavedMsg(true);
      onSaved();
      setTimeout(() => setSavedMsg(false), 2000);
    } catch {
      setError("Erro ao salvar cliente.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleArquivar() {
    setSaving(true);
    setError(null);
    try {
      const nextAtivo = !ativo;
      const res = await fetch(`/api/clientes/${clienteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ativo: nextAtivo }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível atualizar o status.");
        return;
      }
      setAtivo(nextAtivo);
      onSaved();
      onClose();
    } catch {
      setError("Erro de conexão.");
    } finally {
      setSaving(false);
    }
  }

  function getLocalDateStr(iso: string) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: fuso,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(iso));
  }

  return (
    <div
      onClick={onClose}
      className="animate-trimu-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4 sm:backdrop-blur-[2px]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Detalhes do cliente"
        onClick={(e) => e.stopPropagation()}
        className="animate-trimu-sheet flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-border-strong/70 bg-surface shadow-pop sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-border-subtle p-4 sm:p-5">
          <div>
            <h3 className="text-lg font-bold text-ink">Detalhes do cliente</h3>
            <p className="text-xs text-ink-muted">
              Edite os dados e confira os atendimentos anteriores.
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

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin text-accent" />
              Carregando ficha...
            </div>
          ) : (
            <>
              <form onSubmit={handleSave} className="space-y-3.5">
                {draftRestored && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-info-border bg-info-bg px-3 py-2 text-[11px] text-info-ink">
                    <span>Rascunho restaurado automaticamente.</span>
                    <button
                      type="button"
                      onClick={() => {
                        clearDraft(draftKey);
                        setDraftRestored(false);
                      }}
                      className="font-semibold underline cursor-pointer"
                    >
                      Dispensar
                    </button>
                  </div>
                )}
                {error && (
                  <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
                    {error}
                  </div>
                )}
                {savedMsg && (
                  <div className="flex items-center gap-2 rounded-xl border border-success-border bg-success-bg px-3.5 py-2.5 text-xs text-success-ink">
                    <Check className="h-3.5 w-3.5" />
                    Cadastro atualizado!
                  </div>
                )}

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-ink">Nome</label>
                  <input
                    required
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm focus:border-accent focus:outline-none"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-ink">
                      WhatsApp {semContato && "(dispensado)"}
                    </label>
                    <input
                      required={!semContato}
                      disabled={semContato}
                      type="tel"
                      value={semContato ? "" : telefone}
                      onChange={(e) => setTelefone(formatPhoneBR(e.target.value))}
                      placeholder={
                        semContato ? "Cliente sem contato" : "(11) 99999-9999"
                      }
                      className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm tabular-nums focus:border-accent focus:outline-none disabled:opacity-55"
                    />
                    <label className="flex items-center gap-1.5 pt-0.5 text-[11px] text-ink-muted cursor-pointer">
                      <input
                        type="checkbox"
                        checked={semContato}
                        onChange={(e) => {
                          setSemContato(e.target.checked);
                          if (e.target.checked) setTelefone("");
                        }}
                        className="h-3.5 w-3.5 rounded accent-accent"
                      />
                      Sem contato
                    </label>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-ink">
                      E-mail <span className="font-normal text-ink-muted">(opc.)</span>
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="cliente@email.com"
                      className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-ink">
                    Origem inicial
                  </label>
                  <Select
                    value={origem}
                    onChange={(val) => setOrigem(val as OrigemCliente)}
                    options={ORIGENS_CLIENTE.map((o) => ({
                      value: o.value,
                      label: o.label,
                    }))}
                  />
                  <p className="text-[11px] leading-snug text-ink-muted">
                    Canal por onde o cliente chegou pela primeira vez (usado como padrão nos próximos atendimentos).
                  </p>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-ink">
                    Observações <span className="font-normal text-ink-muted">(ex.: preferência de corte)</span>
                  </label>
                  <textarea
                    rows={2}
                    value={observacoes}
                    onChange={(e) => setObservacoes(e.target.value)}
                    placeholder="Ex.: degradê baixo na zero, prefere sábado pela manhã"
                    className="w-full rounded-xl border border-border-subtle bg-input px-3 py-2 text-sm focus:border-accent focus:outline-none"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-accent text-xs font-bold text-on-accent hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
                  >
                    {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                    Salvar alterações
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleToggleArquivar()}
                    className="inline-flex h-10 items-center justify-center rounded-xl border border-border-subtle bg-input px-3.5 text-xs font-semibold text-ink-muted hover:bg-surface-muted hover:text-ink disabled:opacity-60 cursor-pointer"
                  >
                    {ativo ? "Arquivar" : "Reativar"}
                  </button>
                </div>
              </form>

              <div className="border-t border-border-subtle pt-4 space-y-2.5">
                <p className="flex items-center gap-1.5 text-xs font-bold text-ink">
                  <History className="h-3.5 w-3.5 text-accent" />
                  Histórico de atendimentos ({historico.length})
                </p>
                {historico.length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    Nenhum atendimento registrado ainda.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {historico.map((h) => (
                      <div
                        key={h.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas/55 px-3 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-ink">
                            {h.servico_nome}{" "}
                            <span className="font-normal text-ink-muted">
                              · {h.barbeiro_nome}
                            </span>
                            {h.importado_historico && (
                              <span className="ml-1.5 rounded border border-info-border bg-info-bg px-1.5 py-[1px] text-[9px] font-semibold text-info-ink">
                                Histórico importado
                              </span>
                            )}
                          </p>
                          <p className="tabular-nums text-[11px] text-ink-muted">
                            {formatDateShortPt(getLocalDateStr(h.inicio), fuso)} às{" "}
                            {formatTimeInTz(h.inicio, fuso)}
                            {h.forma_pagamento
                              ? ` · ${getPagamentoLabel(h.forma_pagamento)}`
                              : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-0.5">
                          <span className="font-bold tabular-nums text-ink">
                            {formatBRL(h.valor_centavos)}
                          </span>
                          <span
                            className={`rounded px-1.5 py-[1px] text-[9px] font-semibold ${STATUS_META[h.status].badgeClass}`}
                          >
                            {STATUS_META[h.status].label}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
