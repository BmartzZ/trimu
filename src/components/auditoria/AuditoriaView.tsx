"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  History,
  Loader2,
  Lock,
  RefreshCw,
} from "lucide-react";
import { DatePicker } from "@/components/ui/DatePicker";
import { formatTimeInTz } from "@/lib/slots";

interface AuditRow {
  id: string;
  usuario_id: string | null;
  usuario_nome: string;
  usuario_email: string | null;
  entidade: string;
  entidade_id: string | null;
  acao: string;
  antes: Record<string, unknown> | null;
  depois: Record<string, unknown> | null;
  motivo: string | null;
  created_at: string;
}

interface PerfilOpcao {
  id: string;
  nome: string;
  papel: string;
  ativo: boolean;
}

const ENTIDADE_LABELS: Record<string, string> = {
  agendamentos: "Agenda / Comandas",
  agendamento_extras: "Itens da comanda",
  clientes: "Clientes",
  servicos: "Catálogo / Preços",
  servicos_estoque: "Estoque",
  fechamentos_caixa: "Caixa diário",
  planos_clube: "Planos do Clube",
  assinaturas_clube: "Assinaturas do Clube",
  barbeiros: "Equipe",
  configuracoes_barbearia: "Configurações",
  admin_pins: "PIN de segurança",
  pin_admin: "PIN de segurança",
  autenticacao: "Acesso / Login",
  metas_mensais: "Metas mensais",
  custos_fixos: "Custos fixos",
};

const ACAO_LABELS: Record<string, string> = {
  criado: "Criado",
  concluido: "Comanda fechada",
  fechado: "Comanda fechada",
  cancelado: "Cancelado",
  faltou: "Falta registrada",
  falta: "Falta registrada",
  reaberto: "Comanda reaberta",
  comanda_reaberta_com_pin: "Comanda reaberta (PIN)",
  pagamento_corrigido_com_pin: "Pagamento corrigido (PIN)",
  remarcado: "Horário remarcado",
  nota_atualizada: "Nota atualizada",
  financeiro_ajustado: "Financeiro ajustado",
  config_atualizada: "Configuração atualizada",
  privacidade_alterada: "Privacidade alterada",
  minimo_garantido_configurado: "Mínimo garantido configurado",
  barbeiro_desligado: "Barbeiro desligado",
  item_adicionado: "Item lançado na comanda",
  item_removido: "Item removido da comanda",
  comissao_override: "Comissão ajustada manualmente",
  comissao_override_restaurada: "Comissão restaurada",
  cliente_editado: "Cliente editado",
  cliente_arquivado: "Cliente arquivado",
  cliente_reativado: "Cliente reativado",
  servico_criado: "Item criado no catálogo",
  servico_editado: "Item/preço editado",
  plano_criado: "Plano do Clube criado",
  plano_editado: "Plano do Clube editado",
  clube_config_alterada: "Configuração do Clube alterada",
  clube_assinatura_criada: "Assinatura do Clube criada",
  clube_renovado: "Assinatura do Clube renovada",
  clube_assinatura_cancelada: "Assinatura do Clube cancelada",
  estoque_modulo_alterado: "Controle de estoque alterado",
  entrada: "Entrada de estoque",
  ajuste_contagem: "Contagem de estoque",
  venda: "Baixa por venda",
  estorno: "Estorno de estoque",
  caixa_conferido: "Caixa conferido",
  caixa_reconferido: "Caixa reconferido",
  pin_invalido: "Tentativa de PIN incorreto",
  pin_incorreto: "Tentativa de PIN incorreto",
  pin_bloqueado: "PIN bloqueado por tentativas",
  pin_definido: "PIN cadastrado/trocado",
  pin_atualizado: "PIN cadastrado/trocado",
  login_realizado: "Login realizado",
  meta_mensal_salva: "Meta mensal salva",
  compartilhamento_alterado: "Privacidade alterada",
};

function formatHumanLabel(map: Record<string, string>, raw: string): string {
  if (map[raw]) return map[raw];
  const cleaned = raw.replace(/_/g, " ").trim();
  return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : raw;
}

const MOTIVO_LABELS: Record<string, string> = {
  visita_clube: "Visita do Clube",
  cliente_modelo: "Cliente modelo",
  voucher_cortesia: "Voucher de cortesia",
  vale_presente: "Vale-presente",
  fidelidade: "Fidelidade",
  desconto: "Desconto",
  outro: "Outro",
};

function formatMotivo(motivo: string | null): string | null {
  if (!motivo) return null;
  return MOTIVO_LABELS[motivo] ?? motivo;
}

function getAcaoTone(acao: string): string {
  if (
    acao.includes("pin_invalido") ||
    acao.includes("pin_incorreto") ||
    acao.includes("pin_bloqueado") ||
    acao.includes("removido") ||
    acao.includes("cancelado") ||
    acao.includes("cancelada") ||
    acao.includes("desligado") ||
    acao.includes("arquivado") ||
    acao.includes("falta")
  ) {
    return "border-danger-border bg-danger-bg text-danger-ink";
  }
  if (
    acao.includes("reaberto") ||
    acao.includes("override") ||
    acao.includes("reconferido")
  ) {
    return "border-warning-border bg-warning-bg text-warning-ink";
  }
  if (
    acao.includes("concluido") ||
    acao.includes("fechado") ||
    acao.includes("conferido") ||
    acao.includes("criado") ||
    acao.includes("reativado")
  ) {
    return "border-success-border bg-success-bg text-success-ink";
  }
  return "border-border-subtle bg-surface-muted text-ink-muted";
}

function getEntityLink(row: AuditRow): { href: string; label: string } | null {
  if (row.entidade === "agendamentos" && row.entidade_id) {
    return { href: `/app/agenda?agendamento=${row.entidade_id}`, label: "Abrir comanda" };
  }
  if (row.entidade === "agendamento_extras") {
    const agId = row.depois?.agendamento_id ?? row.antes?.agendamento_id;
    if (typeof agId === "string" && agId) {
      return { href: `/app/agenda?agendamento=${agId}`, label: "Abrir comanda" };
    }
  }
  if (row.entidade === "clientes") {
    return { href: "/app/clientes", label: "Ver clientes" };
  }
  if (row.entidade === "fechamentos_caixa") {
    return { href: "/app/caixa", label: "Ver caixa" };
  }
  if (row.entidade === "planos_clube" || row.entidade === "assinaturas_clube") {
    return { href: "/app/clube", label: "Ver Clube" };
  }
  if (row.entidade === "servicos") {
    return { href: "/app/config/servicos", label: "Ver serviços" };
  }
  if (row.entidade === "servicos_estoque") {
    return { href: "/app/estoque", label: "Ver estoque" };
  }
  return null;
}

export function AuditoriaView({ timeZone }: { timeZone: string }) {
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [perfis, setPerfis] = useState<PerfilOpcao[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 40;

  const [usuarioId, setUsuarioId] = useState("todos");
  const [entidade, setEntidade] = useState("todas");
  const [inicio, setInicio] = useState("");
  const [fim, setFim] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const qs = new URLSearchParams({
      page: String(page),
      usuarioId,
      entidade,
      inicio,
      fim,
    });
    fetch(`/api/auditoria?${qs.toString()}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Erro ao carregar histórico.");
        return json;
      })
      .then((json) => {
        setLogs((json.logs ?? []) as AuditRow[]);
        setPerfis((json.perfis ?? []) as PerfilOpcao[]);
        setTotal(Number(json.total ?? 0));
        setError(null);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar histórico.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [page, usuarioId, entidade, inicio, fim, refreshTick]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const dateFmt = new Intl.DateTimeFormat("pt-BR", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink flex items-center gap-2.5">
            <History className="h-6 w-6 text-accent" />
            Histórico e Auditoria
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Acompanhe quem fez cada ação sensível na sua barbearia, quando aconteceu e o que mudou.
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border-subtle bg-surface px-3 py-1.5 text-[11px] font-semibold text-ink-muted">
          <Lock className="h-3.5 w-3.5 text-accent" />
          Registro imutável · ninguém edita ou apaga
        </span>
      </header>

      {/* Filtros */}
      <div className="grid gap-3 rounded-2xl border border-border-subtle bg-surface p-3.5 shadow-calm sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Pessoa
          </label>
          <select
            value={usuarioId}
            onChange={(e) => {
              setUsuarioId(e.target.value);
              setPage(1);
              setLoading(true);
            }}
            className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-xs text-ink"
          >
            <option value="todos">Todas as pessoas</option>
            {perfis.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome} ({p.papel === "dono" ? "Admin" : "Barbeiro"})
                {!p.ativo ? " · inativo" : ""}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Área / Módulo
          </label>
          <select
            value={entidade}
            onChange={(e) => {
              setEntidade(e.target.value);
              setPage(1);
              setLoading(true);
            }}
            className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-xs text-ink"
          >
            <option value="todas">Todas as áreas</option>
            {Object.entries(ENTIDADE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            De
          </label>
          <DatePicker
            size="sm"
            placeholder="Todas"
            className="w-full"
            value={inicio}
            onChange={(val) => {
              setInicio(val);
              setPage(1);
              setLoading(true);
            }}
          />
        </div>

        <div className="space-y-1">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Até
          </label>
          <div className="flex gap-1.5">
            <div className="flex-1">
              <DatePicker
                size="sm"
                placeholder="Todas"
                className="w-full"
                value={fim}
                onChange={(val) => {
                  setFim(val);
                  setPage(1);
                  setLoading(true);
                }}
              />
            </div>
            {(inicio || fim || usuarioId !== "todos" || entidade !== "todas") && (
              <button
                type="button"
                onClick={() => {
                  setInicio("");
                  setFim("");
                  setUsuarioId("todos");
                  setEntidade("todas");
                  setPage(1);
                  setLoading(true);
                }}
                className="h-9 rounded-xl border border-border-subtle px-2.5 text-[11px] font-semibold text-ink-muted hover:text-ink cursor-pointer"
              >
                Limpar
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-ink">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setRefreshTick((t) => t + 1);
            }}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-danger-border bg-surface px-2.5 text-xs font-semibold text-ink cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Tentar novamente
          </button>
        </div>
      )}

      {/* Lista de eventos */}
      <section className="rounded-2xl border border-border-subtle bg-surface overflow-hidden shadow-calm">
        <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3 sm:px-6">
          <p className="text-xs font-semibold text-ink-muted tabular-nums">
            {total} {total === 1 ? "registro encontrado" : "registros encontrados"}
          </p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setRefreshTick((t) => t + 1);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-subtle px-2.5 text-[11px] font-semibold text-ink hover:bg-surface-muted cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Atualizar
          </button>
        </div>

        {loading && logs.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-ink-muted">
            <Loader2 className="h-5 w-5 animate-spin text-accent" />
            Carregando histórico...
          </div>
        ) : logs.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-ink-muted">
            Nenhum registro encontrado para os filtros selecionados.
          </div>
        ) : (
          <div className="divide-y divide-border-subtle">
            {logs.map((row) => {
              const expanded = expandedId === row.id;
              const link = getEntityLink(row);
              const hasDiff = Boolean(row.antes || row.depois);
              return (
                <div key={row.id} className="px-4 py-3.5 sm:px-6 space-y-2">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${getAcaoTone(
                            row.acao
                          )}`}
                        >
                          {formatHumanLabel(ACAO_LABELS, row.acao)}
                        </span>
                        <span className="text-[11px] font-semibold text-ink-muted">
                          {formatHumanLabel(ENTIDADE_LABELS, row.entidade)}
                        </span>
                      </div>
                      <p className="text-sm text-ink">
                        <strong className="font-semibold">{row.usuario_nome}</strong>
                        {row.motivo && (
                          <span className="text-ink-muted">
                            {" "}· {formatMotivo(row.motivo)}
                          </span>
                        )}
                      </p>
                      <p className="font-mono text-[11px] tabular-nums text-ink-muted">
                        {dateFmt.format(new Date(row.created_at))} às{" "}
                        {formatTimeInTz(row.created_at, timeZone)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {link && (
                        <Link
                          href={link.href}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-subtle bg-input px-2.5 text-[11px] font-semibold text-ink hover:bg-surface-muted"
                        >
                          {link.label}
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      )}
                      {hasDiff && (
                        <button
                          type="button"
                          onClick={() => setExpandedId(expanded ? null : row.id)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-subtle bg-input px-2.5 text-[11px] font-semibold text-ink-muted hover:text-ink cursor-pointer"
                        >
                          Detalhes
                          {expanded ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {expanded && hasDiff && (
                    <div className="grid gap-2 pt-1 sm:grid-cols-2">
                      {row.antes && (
                        <div className="rounded-xl border border-border-subtle bg-canvas/70 p-3">
                          <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                            Antes
                          </p>
                          <pre className="overflow-x-auto text-[11px] leading-relaxed text-ink-muted">
                            {JSON.stringify(row.antes, null, 2)}
                          </pre>
                        </div>
                      )}
                      {row.depois && (
                        <div className="rounded-xl border border-border-subtle bg-canvas/70 p-3">
                          <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-accent-ink">
                            Depois
                          </p>
                          <pre className="overflow-x-auto text-[11px] leading-relaxed text-ink">
                            {JSON.stringify(row.depois, null, 2)}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border-subtle px-4 py-3 sm:px-6 text-xs">
            <span className="text-ink-muted tabular-nums">
              Página <strong className="text-ink">{page}</strong> de{" "}
              <strong className="text-ink">{totalPages}</strong>
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => {
                  setPage((p) => Math.max(1, p - 1));
                  setLoading(true);
                }}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-subtle px-2.5 font-semibold disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Anterior
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => {
                  setPage((p) => Math.min(totalPages, p + 1));
                  setLoading(true);
                }}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-border-subtle px-2.5 font-semibold disabled:opacity-40 cursor-pointer"
              >
                Próxima
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
