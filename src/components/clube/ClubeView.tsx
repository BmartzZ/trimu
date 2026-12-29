"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Crown,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Users,
  X,
} from "lucide-react";
import { formatBRL, parseBRLToCentavos } from "@/lib/money";
import { buildWhatsAppUrl, formatPhoneBR } from "@/lib/phone";
import { Switch } from "@/components/ui/Switch";
import { DatePicker } from "@/components/ui/DatePicker";
import { useEscapeKey } from "@/hooks/useEscapeKey";

interface ClubeConfig {
  clube_ativo: boolean;
  clube_divisao_por_visitas: boolean;
  clube_dias_alerta_vencimento: number;
  clube_comissao_pct_padrao: number | null;
}

interface ServicoOpcao {
  id: string;
  nome: string;
  preco_centavos: number;
}

interface PlanoItem {
  id: string;
  nome: string;
  descricao: string | null;
  valor_mensal: number;
  validade_dias: number;
  servicos_incluidos: string[];
  ativo: boolean;
}

interface RateioItem {
  barbeiroId: string;
  barbeiro_nome: string;
  visitas: number;
  comissaoCentavos: number;
}

interface AssinaturaItem {
  id: string;
  cliente_id: string;
  plano_id: string;
  data_pagamento: string;
  data_vencimento: string;
  barbeiro_vendedor_id: string | null;
  status: string;
  status_efetivo: string;
  valor_pago: number;
  forma_pagamento: string;
  comissao_total_centavos: number;
  comissao_pct_snapshot: number;
  divisao_por_visitas_snapshot: boolean;
  dias_para_vencer: number;
  perto_de_vencer: boolean;
  vencida_recente: boolean;
  ciclo_encerrado: boolean;
  qtd_visitas: number;
  cliente_nome: string;
  cliente_telefone: string;
  cliente_sem_contato: boolean;
  plano_nome: string;
  plano_validade_dias: number;
  vendedor_nome: string;
  rateio: RateioItem[];
  mensagem_whatsapp: string;
}

interface ClubePayload {
  todayStr: string;
  diasAlerta: number;
  assinaturas: AssinaturaItem[];
  alertas: AssinaturaItem[];
  barbeiros: { id: string; nome: string; apelido: string | null; ativo: boolean }[];
  planos: PlanoItem[];
  clientes: { id: string; nome: string; telefone_whatsapp: string; sem_contato?: boolean }[];
  resumo: {
    ativas: number;
    vencendo: number;
    vencidas: number;
    receita_ativa_centavos: number;
  };
}

type AbaClube = "alertas" | "assinantes" | "planos" | "rateio";

function formatDateBR(dateStr: string): string {
  return dateStr ? dateStr.split("-").reverse().join("/") : "—";
}

export function ClubeView({ initialToday }: { initialToday: string }) {
  const [aba, setAba] = useState<AbaClube>("alertas");
  const [config, setConfig] = useState<ClubeConfig>({
    clube_ativo: false,
    clube_divisao_por_visitas: false,
    clube_dias_alerta_vencimento: 5,
    clube_comissao_pct_padrao: null,
  });
  const [payload, setPayload] = useState<ClubePayload | null>(null);
  const [planos, setPlanos] = useState<PlanoItem[]>([]);
  const [servicosOpcoes, setServicosOpcoes] = useState<ServicoOpcao[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingCfg, setSavingCfg] = useState(false);
  const [pctPadraoInput, setPctPadraoInput] = useState("");
  const [diasAlertaInput, setDiasAlertaInput] = useState("5");
  const [buscaAssinante, setBuscaAssinante] = useState("");
  const [filtroStatus, setFiltroStatus] = useState<
    "vigentes" | "todas" | "cancelada"
  >("vigentes");

  // Modal Cancelar / Remover do ciclo
  const [cancelTarget, setCancelTarget] = useState<AssinaturaItem | null>(null);
  const [cancelMotivo, setCancelMotivo] = useState("");
  const [cancelSaving, setCancelSaving] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  // Modal Plano
  const [planoModalOpen, setPlanoModalOpen] = useState(false);
  const [editingPlano, setEditingPlano] = useState<PlanoItem | null>(null);
  const [plNome, setPlNome] = useState("");
  const [plDesc, setPlDesc] = useState("");
  const [plValor, setPlValor] = useState("");
  const [plDias, setPlDias] = useState("30");
  const [plServicos, setPlServicos] = useState<string[]>([]);
  const [plSaving, setPlSaving] = useState(false);
  const [plError, setPlError] = useState<string | null>(null);

  // Modal Nova Assinatura
  const [assinModalOpen, setAssinModalOpen] = useState(false);
  const [asClienteId, setAsClienteId] = useState("");
  const [asClienteBusca, setAsClienteBusca] = useState("");
  const [asPlanoId, setAsPlanoId] = useState("");
  const [asDataPag, setAsDataPag] = useState(initialToday);
  const [asVendedorId, setAsVendedorId] = useState("");
  const [asForma, setAsForma] = useState<"pix" | "credito" | "debito" | "dinheiro" | "outro">("pix");
  const [asSaving, setAsSaving] = useState(false);
  const [asError, setAsError] = useState<string | null>(null);
  const [duplicidadeAviso, setDuplicidadeAviso] = useState<string | null>(null);

  // Modal Renovação
  const [renovTarget, setRenovTarget] = useState<AssinaturaItem | null>(null);
  const [renDataPag, setRenDataPag] = useState(initialToday);
  const [renForma, setRenForma] = useState<"pix" | "credito" | "debito" | "dinheiro" | "outro">("pix");
  const [renVendedorId, setRenVendedorId] = useState("");
  const [renSaving, setRenSaving] = useState(false);
  const [renError, setRenError] = useState<string | null>(null);

  useEscapeKey(planoModalOpen, () => setPlanoModalOpen(false));
  useEscapeKey(assinModalOpen, () => setAssinModalOpen(false));
  useEscapeKey(Boolean(renovTarget), () => setRenovTarget(null));
  useEscapeKey(Boolean(cancelTarget), () => setCancelTarget(null));

  async function reloadAll() {
    setError(null);
    try {
      const [cfgRes, assRes, plRes] = await Promise.all([
        fetch("/api/clube/config", { cache: "no-store" }),
        fetch("/api/clube/assinaturas", { cache: "no-store" }),
        fetch("/api/clube/planos", { cache: "no-store" }),
      ]);
      const [cfgJson, assJson, plJson] = await Promise.all([
        cfgRes.json(),
        assRes.json(),
        plRes.json(),
      ]);
      if (!cfgRes.ok) {
        setError(cfgJson.error ?? "Erro ao carregar Clube.");
        return;
      }
      if (!assRes.ok) {
        setError(assJson.error ?? "Erro ao carregar assinaturas.");
        return;
      }
      if (!plRes.ok) {
        setError(plJson.error ?? "Erro ao carregar planos.");
        return;
      }
      setConfig(cfgJson as ClubeConfig);
      setPctPadraoInput(
        cfgJson.clube_comissao_pct_padrao === null ||
          cfgJson.clube_comissao_pct_padrao === undefined
          ? ""
          : String(cfgJson.clube_comissao_pct_padrao)
      );
      setDiasAlertaInput(String(cfgJson.clube_dias_alerta_vencimento ?? 5));
      setPayload(assJson as ClubePayload);
      setPlanos((plJson.planos ?? []) as PlanoItem[]);
      setServicosOpcoes((plJson.servicos ?? []) as ServicoOpcao[]);
    } catch {
      setError("Erro de conexão ao carregar dados do Clube.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/clube/config", { cache: "no-store" }).then((r) =>
        r.json().then((j) => ({ ok: r.ok, j }))
      ),
      fetch("/api/clube/assinaturas", { cache: "no-store" }).then((r) =>
        r.json().then((j) => ({ ok: r.ok, j }))
      ),
      fetch("/api/clube/planos", { cache: "no-store" }).then((r) =>
        r.json().then((j) => ({ ok: r.ok, j }))
      ),
    ])
      .then(([cfgR, assR, plR]) => {
        if (!active) return;
        if (!cfgR.ok) {
          setError(cfgR.j.error ?? "Erro ao carregar Clube.");
          return;
        }
        if (!assR.ok) {
          setError(assR.j.error ?? "Erro ao carregar assinaturas.");
          return;
        }
        if (!plR.ok) {
          setError(plR.j.error ?? "Erro ao carregar planos.");
          return;
        }
        setConfig(cfgR.j as ClubeConfig);
        setPctPadraoInput(
          cfgR.j.clube_comissao_pct_padrao === null ||
            cfgR.j.clube_comissao_pct_padrao === undefined
            ? ""
            : String(cfgR.j.clube_comissao_pct_padrao)
        );
        setDiasAlertaInput(String(cfgR.j.clube_dias_alerta_vencimento ?? 5));
        setPayload(assR.j as ClubePayload);
        setPlanos((plR.j.planos ?? []) as PlanoItem[]);
        setServicosOpcoes((plR.j.servicos ?? []) as ServicoOpcao[]);
      })
      .catch(() => {
        if (!active) return;
        setError("Erro de conexão ao carregar o Clube.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleTogglePlanoAtivo(p: PlanoItem) {
    setError(null);
    try {
      const res = await fetch(`/api/clube/planos/${p.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ativo: !p.ativo }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível atualizar o plano.");
        return;
      }
      setPlanos((prev) =>
        prev.map((item) => (item.id === p.id ? { ...item, ativo: !p.ativo } : item))
      );
    } catch {
      setError("Erro de conexão ao atualizar plano.");
    }
  }

  async function saveConfig(patch: Partial<ClubeConfig>) {
    setSavingCfg(true);
    setError(null);
    try {
      const res = await fetch("/api/clube/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível salvar configurações.");
        return;
      }
      setConfig(json as ClubeConfig);
      void reloadAll();
    } catch {
      setError("Erro de conexão ao salvar configurações.");
    } finally {
      setSavingCfg(false);
    }
  }

  function openNewPlano() {
    setEditingPlano(null);
    setPlNome("");
    setPlDesc("");
    setPlValor("");
    setPlDias("30");
    setPlServicos([]);
    setPlError(null);
    setPlanoModalOpen(true);
  }

  function openEditPlano(p: PlanoItem) {
    setEditingPlano(p);
    setPlNome(p.nome);
    setPlDesc(p.descricao ?? "");
    setPlValor(Number(p.valor_mensal).toFixed(2).replace(".", ","));
    setPlDias(String(p.validade_dias));
    setPlServicos(Array.isArray(p.servicos_incluidos) ? p.servicos_incluidos : []);
    setPlError(null);
    setPlanoModalOpen(true);
  }

  async function handleSavePlano(e: React.FormEvent) {
    e.preventDefault();
    setPlError(null);
    const valCent = parseBRLToCentavos(plValor);
    if (Number.isNaN(valCent) || valCent <= 0) {
      setPlError("Informe um valor mensal válido.");
      return;
    }
    setPlSaving(true);
    try {
      const url = editingPlano
        ? `/api/clube/planos/${editingPlano.id}`
        : "/api/clube/planos";
      const method = editingPlano ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome: plNome,
          descricao: plDesc || null,
          valor_mensal: Number((valCent / 100).toFixed(2)),
          validade_dias: Math.max(1, Math.trunc(Number(plDias || 30))),
          servicos_incluidos: plServicos,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setPlError(json.error ?? "Erro ao salvar plano.");
        return;
      }
      setPlanoModalOpen(false);
      await reloadAll();
    } catch {
      setPlError("Erro de conexão.");
    } finally {
      setPlSaving(false);
    }
  }

  async function handleCreateAssinatura(confirmarDuplicidade = false) {
    setAsError(null);
    if (!confirmarDuplicidade) setDuplicidadeAviso(null);
    if (!asClienteId || !asPlanoId) {
      setAsError("Selecione o cliente e o plano.");
      return;
    }
    setAsSaving(true);
    try {
      const res = await fetch("/api/clube/assinaturas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cliente_id: asClienteId,
          plano_id: asPlanoId,
          data_pagamento: asDataPag,
          barbeiro_vendedor_id: asVendedorId || null,
          forma_pagamento: asForma,
          confirmar_duplicidade: confirmarDuplicidade,
        }),
      });
      const json = await res.json();
      if (res.status === 409 && json.code === "ASSINATURA_ATIVA_EXISTENTE") {
        setDuplicidadeAviso(json.error);
        return;
      }
      if (!res.ok) {
        setAsError(json.error ?? "Não foi possível criar assinatura.");
        return;
      }
      setAssinModalOpen(false);
      setDuplicidadeAviso(null);
      setAsClienteId("");
      setAsPlanoId("");
      setAsVendedorId("");
      await reloadAll();
    } catch {
      setAsError("Erro de conexão.");
    } finally {
      setAsSaving(false);
    }
  }

  async function handleRenovar(e: React.FormEvent) {
    e.preventDefault();
    if (!renovTarget) return;
    setRenSaving(true);
    setRenError(null);
    try {
      const res = await fetch(`/api/clube/assinaturas/${renovTarget.id}/renovar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data_pagamento: renDataPag,
          forma_pagamento: renForma,
          barbeiro_vendedor_id: renVendedorId || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setRenError(json.error ?? "Não foi possível renovar.");
        return;
      }
      setRenovTarget(null);
      await reloadAll();
    } catch {
      setRenError("Erro de conexão.");
    } finally {
      setRenSaving(false);
    }
  }

  async function handleCancelarAssinatura(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelTarget) return;
    setCancelSaving(true);
    setCancelError(null);
    try {
      const res = await fetch(
        `/api/clube/assinaturas/${cancelTarget.id}/cancelar`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ motivo: cancelMotivo.trim() || null }),
        }
      );
      const json = await res.json();
      if (!res.ok) {
        setCancelError(json.error ?? "Não foi possível cancelar a assinatura.");
        return;
      }
      setCancelTarget(null);
      setCancelMotivo("");
      await reloadAll();
    } catch {
      setCancelError("Erro de conexão ao cancelar.");
    } finally {
      setCancelSaving(false);
    }
  }

  const assinaturasFiltradas = (payload?.assinaturas ?? []).filter((a) => {
    if (
      filtroStatus === "vigentes" &&
      (a.status_efetivo === "cancelada" || a.status_efetivo === "renovada")
    ) {
      return false;
    }
    if (filtroStatus === "cancelada" && a.status_efetivo !== "cancelada") {
      return false;
    }
    const q = buscaAssinante.trim().toLowerCase();
    if (!q) return true;
    return (
      a.cliente_nome.toLowerCase().includes(q) ||
      a.plano_nome.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-ink">
            <Crown className="h-6 w-6 text-accent" />
            Clube de assinatura
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Planos recorrentes, controle de vencimento, reconhecimento automático na comanda e rateio de comissão.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={openNewPlano}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface-muted cursor-pointer"
          >
            <Plus className="h-4 w-4 text-accent" />
            Novo plano
          </button>
          <button
            type="button"
            onClick={() => {
              setAsError(null);
              setDuplicidadeAviso(null);
              setAsDataPag(payload?.todayStr ?? initialToday);
              setAssinModalOpen(true);
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent hover:bg-accent-hover cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Novo assinante
          </button>
        </div>
      </header>

      {/* Switch geral + regras */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-ink">Ativar Clube de assinatura</h2>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                  config.clube_ativo
                    ? "border-success-border bg-success-bg text-success-ink"
                    : "border-border-subtle bg-surface-muted text-ink-muted"
                }`}
              >
                {config.clube_ativo ? "Ativo" : "Desligado"}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              Com o Clube ligado, comandas de assinantes ativos já reconhecem o plano (R$ 0,00 no serviço incluído; extras e bebidas cobrados normalmente).
            </p>
          </div>
          <Switch
            checked={config.clube_ativo}
            disabled={savingCfg || loading}
            onChange={(checked) => void saveConfig({ clube_ativo: checked })}
            label="Ativar Clube de assinatura"
          />
        </div>

        {config.clube_ativo && (
          <div className="grid gap-3 border-t border-border-subtle pt-4 sm:grid-cols-3">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas/55 px-3 py-2.5">
              <div>
                <p className="text-xs font-semibold text-ink">Dividir pelas visitas</p>
                <p className="text-[10px] text-ink-muted leading-snug">
                  Desligado = 100% ao vendedor. Mudanças valem só para novas assinaturas e próximas renovações.
                </p>
              </div>
              <Switch
                checked={config.clube_divisao_por_visitas}
                disabled={savingCfg}
                onChange={(checked) =>
                  void saveConfig({ clube_divisao_por_visitas: checked })
                }
                label="Dividir comissão pelas visitas"
              />
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas/55 px-3 py-2.5">
              <label className="text-xs font-medium text-ink">
                Alerta antes (dias)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={diasAlertaInput}
                  onChange={(e) => setDiasAlertaInput(e.target.value)}
                  className="h-8 w-16 rounded-lg border border-border-subtle bg-input px-2 text-right text-xs font-bold tabular-nums"
                />
                <button
                  type="button"
                  disabled={savingCfg}
                  onClick={() =>
                    void saveConfig({
                      clube_dias_alerta_vencimento: Math.max(
                        1,
                        Math.min(30, Math.trunc(Number(diasAlertaInput || 5)))
                      ),
                    })
                  }
                  className="h-8 rounded-lg bg-surface-muted px-2 text-[11px] font-semibold text-ink hover:bg-accent-soft cursor-pointer"
                >
                  OK
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas/55 px-3 py-2.5">
              <label className="text-xs font-medium text-ink">
                % comissão fixa <span className="text-[10px] text-ink-muted">(opc.)</span>
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={100}
                  value={pctPadraoInput}
                  onChange={(e) => setPctPadraoInput(e.target.value)}
                  placeholder="Barb."
                  className="h-8 w-16 rounded-lg border border-border-subtle bg-input px-2 text-right text-xs font-bold tabular-nums"
                />
                <button
                  type="button"
                  disabled={savingCfg}
                  onClick={() =>
                    void saveConfig({
                      clube_comissao_pct_padrao:
                        pctPadraoInput.trim() === ""
                          ? null
                          : Number(pctPadraoInput),
                    })
                  }
                  className="h-8 rounded-lg bg-surface-muted px-2 text-[11px] font-semibold text-ink hover:bg-accent-soft cursor-pointer"
                >
                  OK
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-ink">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void reloadAll()}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-danger-border bg-surface px-2.5 text-xs font-semibold text-ink cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Recarregar
          </button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-border-subtle bg-surface p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Assinantes ativos
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-ink">
            {loading ? "—" : (payload?.resumo.ativas ?? 0)}
          </p>
        </div>
        <div className="rounded-2xl border border-warning-border bg-warning-bg/35 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-warning-ink">
            Vencendo (≤{config.clube_dias_alerta_vencimento}d)
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-warning-ink">
            {loading ? "—" : (payload?.resumo.vencendo ?? 0)}
          </p>
        </div>
        <div className="rounded-2xl border border-danger-border bg-danger-bg/35 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-danger-ink">
            Vencidas
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-danger-ink">
            {loading ? "—" : (payload?.resumo.vencidas ?? 0)}
          </p>
        </div>
        <div className="rounded-2xl border border-border-subtle bg-surface p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Receita mensal ativa
          </p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums text-success-ink">
            {loading ? "—" : formatBRL(payload?.resumo.receita_ativa_centavos ?? 0)}
          </p>
        </div>
      </div>

      {/* Abas */}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            { key: "alertas", label: `Alertas (${payload?.alertas.length ?? 0})` },
            {
              key: "assinantes",
              label: `Assinantes (${(payload?.assinaturas ?? []).filter((a) => a.status_efetivo !== "cancelada" && a.status_efetivo !== "renovada").length})`,
            },
            { key: "planos", label: `Planos (${planos.length})` },
            { key: "rateio", label: "Rateio / Comissões" },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setAba(t.key)}
            className={`h-9 rounded-xl border px-3.5 text-xs font-semibold transition cursor-pointer ${
              aba === t.key
                ? "border-accent bg-accent-soft text-accent-ink"
                : "border-border-subtle bg-surface text-ink-muted hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-border-subtle bg-surface py-12 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          Carregando Clube...
        </div>
      ) : aba === "alertas" ? (
        <section className="rounded-2xl border border-border-subtle bg-surface overflow-hidden">
          {(payload?.alertas ?? []).length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-ink-muted">
              Nenhuma assinatura vencendo nos próximos {config.clube_dias_alerta_vencimento} dias ou vencida recentemente.
            </div>
          ) : (
            <div className="divide-y divide-border-subtle">
              {(payload?.alertas ?? []).map((a) => (
                <div
                  key={a.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-ink">{a.cliente_nome}</p>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${
                          a.status_efetivo === "vencida"
                            ? "border-danger-border bg-danger-bg text-danger-ink"
                            : "border-warning-border bg-warning-bg text-warning-ink"
                        }`}
                      >
                        {a.status_efetivo === "vencida"
                          ? `Vencida há ${Math.abs(a.dias_para_vencer)}d`
                          : a.dias_para_vencer === 0
                            ? "Vence hoje"
                            : `Vence em ${a.dias_para_vencer}d`}
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted">
                      {a.plano_nome} · Vencimento:{" "}
                      <strong className="text-ink">{formatDateBR(a.data_vencimento)}</strong>
                      {a.cliente_telefone && !a.cliente_sem_contato
                        ? ` · ${formatPhoneBR(a.cliente_telefone)}`
                        : " · Sem contato"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {a.cliente_telefone && !a.cliente_sem_contato && (
                      <a
                        href={buildWhatsAppUrl(a.cliente_telefone, a.mensagem_whatsapp)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-success-border bg-success-bg px-3 text-xs font-semibold text-success-ink hover:opacity-90"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        WhatsApp
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setRenovTarget(a);
                        setRenDataPag(payload?.todayStr ?? initialToday);
                        setRenVendedorId(a.barbeiro_vendedor_id ?? "");
                        setRenError(null);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-bold text-on-accent hover:bg-accent-hover cursor-pointer"
                    >
                      Renovar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCancelTarget(a);
                        setCancelMotivo("Não quis renovar");
                        setCancelError(null);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-danger-border bg-danger-bg px-3 text-xs font-semibold text-danger-ink hover:opacity-90 cursor-pointer"
                    >
                      Encerrar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : aba === "assinantes" ? (
        <section className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <input
              value={buscaAssinante}
              onChange={(e) => setBuscaAssinante(e.target.value)}
              placeholder="Buscar assinante por nome ou plano..."
              className="h-10 w-full max-w-sm rounded-xl border border-border-subtle bg-surface px-3.5 text-sm focus:border-accent focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { key: "vigentes", label: "Ativos / vencidos" },
                  { key: "todas", label: "Todas" },
                  { key: "cancelada", label: "Canceladas" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setFiltroStatus(opt.key)}
                  className={`h-8 rounded-lg border px-2.5 text-[11px] font-semibold cursor-pointer ${
                    filtroStatus === opt.key
                      ? "border-accent bg-accent-soft text-accent-ink"
                      : "border-border-subtle bg-surface text-ink-muted hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-border-subtle bg-surface overflow-hidden">
            {assinaturasFiltradas.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-ink-muted">
                Nenhum assinante encontrado para este filtro.
              </div>
            ) : (
              <div className="divide-y divide-border-subtle">
                {assinaturasFiltradas.map((a) => (
                  <div
                    key={a.id}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-ink">{a.cliente_nome}</p>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${
                            a.status_efetivo === "ativa"
                              ? "border-success-border bg-success-bg text-success-ink"
                              : a.status_efetivo === "vencida" ||
                                  a.status_efetivo === "cancelada"
                                ? "border-danger-border bg-danger-bg text-danger-ink"
                                : "border-border-subtle bg-surface-muted text-ink-muted"
                          }`}
                        >
                          {a.status_efetivo}
                        </span>
                      </div>
                      <p className="text-xs tabular-nums text-ink-muted">
                        <strong className="text-ink">{a.plano_nome}</strong> (
                        {formatBRL(Math.round(a.valor_pago * 100))}) · Pago{" "}
                        {formatDateBR(a.data_pagamento)} · Vence{" "}
                        {formatDateBR(a.data_vencimento)} · {a.qtd_visitas} visita(s) ·
                        Vendedor: {a.vendedor_nome}
                      </p>
                    </div>
                    {(a.status_efetivo === "ativa" ||
                      a.status_efetivo === "vencida") && (
                      <div className="flex flex-wrap gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setRenovTarget(a);
                            setRenDataPag(payload?.todayStr ?? initialToday);
                            setRenVendedorId(a.barbeiro_vendedor_id ?? "");
                            setRenError(null);
                          }}
                          className="inline-flex h-9 items-center justify-center rounded-lg border border-accent/40 bg-accent-soft px-3 text-xs font-semibold text-accent-ink hover:opacity-90 cursor-pointer"
                        >
                          Renovar ciclo
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCancelTarget(a);
                            setCancelMotivo("");
                            setCancelError(null);
                          }}
                          className="inline-flex h-9 items-center justify-center rounded-lg border border-danger-border bg-danger-bg px-3 text-xs font-semibold text-danger-ink hover:opacity-90 cursor-pointer"
                        >
                          Remover do ciclo
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : aba === "planos" ? (
        <section className="rounded-2xl border border-border-subtle bg-surface overflow-hidden">
          {planos.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-ink-muted">
              Nenhum plano criado. Clique em <strong>Novo plano</strong> para começar (ex.: Cabelo e Barba, Só Cabelo, Só Barba).
            </div>
          ) : (
            <div className="divide-y divide-border-subtle">
              {planos.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-ink">{p.nome}</p>
                      {!p.ativo && (
                        <span className="rounded bg-surface-muted px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                          Arquivado
                        </span>
                      )}
                      {p.servicos_incluidos.length === 0 && (
                        <span className="inline-flex items-center gap-1 rounded border border-warning-border bg-warning-bg px-2 py-0.5 text-[10px] font-bold text-warning-ink">
                          <AlertTriangle className="h-3 w-3" />
                          Sem serviços incluídos
                        </span>
                      )}
                    </div>
                    <p className="text-xs tabular-nums text-ink-muted">
                      <strong className="text-ink">
                        {formatBRL(Math.round(p.valor_mensal * 100))}
                      </strong>{" "}
                      · Validade: {p.validade_dias} dias ·{" "}
                      {p.servicos_incluidos.length} serviço(s) incluído(s)
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openEditPlano(p)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-subtle px-3 text-xs font-medium text-ink hover:bg-surface-muted cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleTogglePlanoAtivo(p)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-subtle px-3 text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
                    >
                      {p.ativo ? "Arquivar" : "Reativar"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="rounded-2xl border border-border-subtle bg-surface overflow-hidden">
          {(payload?.assinaturas ?? []).filter(
            (a) => a.status_efetivo !== "cancelada"
          ).length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-ink-muted">
              Nenhuma comissão de Clube registrada ainda.
            </div>
          ) : (
            <div className="divide-y divide-border-subtle">
              {(payload?.assinaturas ?? [])
                .filter((a) => a.status_efetivo !== "cancelada")
                .map((a) => (
                <div key={a.id} className="p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Users className="h-4 w-4 text-accent" />
                      <span className="text-sm font-semibold text-ink">
                        {a.cliente_nome} · {a.plano_nome}
                      </span>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${
                          a.divisao_por_visitas_snapshot && !a.ciclo_encerrado
                            ? "border-warning-border bg-warning-bg text-warning-ink"
                            : "border-success-border bg-success-bg text-success-ink"
                        }`}
                      >
                        {a.divisao_por_visitas_snapshot
                          ? a.ciclo_encerrado
                            ? "Rateio fechado"
                            : "Prévia em aberto"
                          : "100% vendedor"}
                      </span>
                    </div>
                    <strong className="text-sm tabular-nums text-ink">
                      {formatBRL(a.comissao_total_centavos)} ({a.comissao_pct_snapshot}%)
                    </strong>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {a.rateio.length === 0 ? (
                      <span className="text-xs text-ink-muted">
                        Sem barbeiro vendedor vinculado.
                      </span>
                    ) : (
                      a.rateio.map((r) => (
                        <span
                          key={`${a.id}-${r.barbeiroId}`}
                          className="rounded-lg border border-border-subtle bg-canvas px-2.5 py-1 text-xs tabular-nums text-ink"
                        >
                          {r.barbeiro_nome}:{" "}
                          <strong>{formatBRL(r.comissaoCentavos)}</strong>{" "}
                          {a.divisao_por_visitas_snapshot && (
                            <span className="text-ink-muted">
                              ({r.visitas} visita{r.visitas === 1 ? "" : "s"})
                            </span>
                          )}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Modal Plano */}
      {planoModalOpen && (
        <div
          onClick={() => setPlanoModalOpen(false)}
          className="animate-trimu-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editingPlano ? "Editar plano" : "Novo plano do Clube"}
            onClick={(e) => e.stopPropagation()}
            className="animate-trimu-sheet max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-border-strong/70 bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">
                {editingPlano ? "Editar plano" : "Novo plano do Clube"}
              </h3>
              <button
                type="button"
                onClick={() => setPlanoModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSavePlano} className="space-y-3.5">
              {plError && (
                <div className="rounded-xl border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-ink">
                  {plError}
                </div>
              )}
              <div className="space-y-1">
                <label className="block text-xs font-medium text-ink">Nome do plano</label>
                <input
                  required
                  value={plNome}
                  onChange={(e) => setPlNome(e.target.value)}
                  placeholder="Ex.: Cabelo e Barba"
                  className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-ink">Valor mensal (R$)</label>
                  <input
                    required
                    inputMode="decimal"
                    value={plValor}
                    onChange={(e) => setPlValor(e.target.value)}
                    placeholder="289,90"
                    className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm font-bold tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-ink">Validade (dias)</label>
                  <input
                    required
                    type="number"
                    min={1}
                    max={365}
                    value={plDias}
                    onChange={(e) => setPlDias(e.target.value)}
                    className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-ink">
                  Serviços incluídos no plano
                </label>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-border-subtle bg-canvas/55 p-2 space-y-1">
                  {servicosOpcoes.length === 0 ? (
                    <p className="p-2 text-xs text-ink-muted">Nenhum serviço ativo.</p>
                  ) : (
                    servicosOpcoes.map((srv) => {
                      const checked = plServicos.includes(srv.id);
                      return (
                        <label
                          key={srv.id}
                          className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-xs hover:bg-surface"
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setPlServicos((prev) =>
                                  checked
                                    ? prev.filter((id) => id !== srv.id)
                                    : [...prev, srv.id]
                                )
                              }
                            />
                            <span className="text-ink">{srv.nome}</span>
                          </span>
                          <span className="tabular-nums text-ink-muted">
                            {formatBRL(srv.preco_centavos)}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPlanoModalOpen(false)}
                  className="h-10 flex-1 rounded-xl border border-border-subtle text-sm font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={plSaving}
                  className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent text-sm font-bold text-on-accent disabled:opacity-60 cursor-pointer"
                >
                  {plSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Salvar plano
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Nova Assinatura */}
      {assinModalOpen && (
        <div
          onClick={() => setAssinModalOpen(false)}
          className="animate-trimu-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Nova assinatura do Clube"
            onClick={(e) => e.stopPropagation()}
            className="animate-trimu-sheet max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-border-strong/70 bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">Novo assinante</h3>
              <button
                type="button"
                onClick={() => setAssinModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {asError && (
              <div className="rounded-xl border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-ink">
                {asError}
              </div>
            )}
            {duplicidadeAviso && (
              <div className="space-y-2 rounded-xl border border-warning-border bg-warning-bg p-3 text-xs text-warning-ink">
                <p className="flex items-start gap-2 font-semibold">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  {duplicidadeAviso}
                </p>
                <button
                  type="button"
                  disabled={asSaving}
                  onClick={() => void handleCreateAssinatura(true)}
                  className="h-8 rounded-lg bg-warning-ink px-3 text-xs font-bold text-canvas cursor-pointer"
                >
                  Confirmar e renovar a partir de {formatDateBR(asDataPag)}
                </button>
              </div>
            )}
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-ink">Cliente</label>
                <input
                  value={asClienteBusca}
                  onChange={(e) => setAsClienteBusca(e.target.value)}
                  placeholder="Buscar cliente por nome ou WhatsApp..."
                  className="h-9 w-full rounded-xl border border-border-subtle bg-input px-3 text-xs focus:border-accent focus:outline-none"
                />
                {(() => {
                  const term = asClienteBusca.trim().toLowerCase();
                  const termDigits = term.replace(/\D/g, "");
                  const opcoes = (payload?.clientes ?? []).filter((c) => {
                    if (!term) return true;
                    const matchNome = c.nome.toLowerCase().includes(term);
                    const matchTel =
                      termDigits.length >= 2 &&
                      (c.telefone_whatsapp ?? "").replace(/\D/g, "").includes(termDigits);
                    return matchNome || matchTel || c.id === asClienteId;
                  });
                  return (
                    <>
                      <select
                        value={asClienteId}
                        onChange={(e) => {
                          setAsClienteId(e.target.value);
                          setDuplicidadeAviso(null);
                        }}
                        className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm"
                      >
                        <option value="">
                          {opcoes.length === 0
                            ? "Nenhum cliente encontrado..."
                            : `Selecione um cliente (${opcoes.length})...`}
                        </option>
                        {opcoes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nome}
                            {c.telefone_whatsapp && !c.sem_contato
                              ? ` · ${c.telefone_whatsapp}`
                              : ""}
                          </option>
                        ))}
                      </select>
                    </>
                  );
                })()}
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-ink">Plano</label>
                <select
                  value={asPlanoId}
                  onChange={(e) => setAsPlanoId(e.target.value)}
                  className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm"
                >
                  <option value="">Selecione um plano...</option>
                  {planos
                    .filter((p) => p.ativo)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome} — {formatBRL(Math.round(p.valor_mensal * 100))} ({p.validade_dias}d)
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-ink">Data do pagamento</label>
                  <DatePicker value={asDataPag} onChange={setAsDataPag} size="sm" />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-ink">Forma</label>
                  <select
                    value={asForma}
                    onChange={(e) =>
                      setAsForma(
                        e.target.value as "pix" | "credito" | "debito" | "dinheiro" | "outro"
                      )
                    }
                    className="h-9 w-full rounded-xl border border-border-subtle bg-input px-2.5 text-xs"
                  >
                    <option value="pix">Pix</option>
                    <option value="credito">Crédito</option>
                    <option value="debito">Débito</option>
                    <option value="dinheiro">Dinheiro</option>
                    <option value="outro">Outro</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-ink">
                  Barbeiro que vendeu <span className="text-ink-muted">(recebe comissão)</span>
                </label>
                <select
                  value={asVendedorId}
                  onChange={(e) => setAsVendedorId(e.target.value)}
                  className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm"
                >
                  <option value="">Barbearia / Dono (sem comissão)</option>
                  {(payload?.barbeiros ?? [])
                    .filter((b) => b.ativo)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.apelido || b.nome}
                      </option>
                    ))}
                </select>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setAssinModalOpen(false)}
                className="h-10 flex-1 rounded-xl border border-border-subtle text-sm font-medium cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={asSaving}
                onClick={() => void handleCreateAssinatura(false)}
                className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent text-sm font-bold text-on-accent disabled:opacity-60 cursor-pointer"
              >
                {asSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                Salvar assinatura
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Renovação */}
      {renovTarget && (
        <div
          onClick={() => setRenovTarget(null)}
          className="animate-trimu-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Renovar assinatura"
            onClick={(e) => e.stopPropagation()}
            className="animate-trimu-sheet w-full max-w-md rounded-t-2xl border border-border-strong/70 bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-ink">Renovar assinatura</h3>
                <p className="text-xs text-ink-muted">
                  {renovTarget.cliente_nome} · {renovTarget.plano_nome} (vence {formatDateBR(renovTarget.data_vencimento)})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRenovTarget(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="rounded-xl border border-info-border bg-info-bg/55 px-3 py-2 text-[11px] text-info-ink">
              Os novos <strong>{renovTarget.plano_validade_dias} dias</strong> sempre começam na <strong>data do novo pagamento</strong>.
            </p>
            <form onSubmit={handleRenovar} className="space-y-3">
              {renError && (
                <div className="rounded-xl border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-ink">
                  {renError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-ink">Data pagamento</label>
                  <DatePicker value={renDataPag} onChange={setRenDataPag} size="sm" />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-ink">Forma</label>
                  <select
                    value={renForma}
                    onChange={(e) =>
                      setRenForma(
                        e.target.value as "pix" | "credito" | "debito" | "dinheiro" | "outro"
                      )
                    }
                    className="h-9 w-full rounded-xl border border-border-subtle bg-input px-2.5 text-xs"
                  >
                    <option value="pix">Pix</option>
                    <option value="credito">Crédito</option>
                    <option value="debito">Débito</option>
                    <option value="dinheiro">Dinheiro</option>
                    <option value="outro">Outro</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-ink">Vendedor</label>
                <select
                  value={renVendedorId}
                  onChange={(e) => setRenVendedorId(e.target.value)}
                  className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm"
                >
                  <option value="">Barbearia / Dono (sem comissão)</option>
                  {(payload?.barbeiros ?? [])
                    .filter((b) => b.ativo)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.apelido || b.nome}
                      </option>
                    ))}
                </select>
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRenovTarget(null)}
                  className="h-10 flex-1 rounded-xl border border-border-subtle text-sm font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={renSaving}
                  className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent text-sm font-bold text-on-accent disabled:opacity-60 cursor-pointer"
                >
                  {renSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Confirmar renovação
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal Remover / Cancelar assinatura */}
      {cancelTarget && (
        <div
          onClick={() => setCancelTarget(null)}
          className="animate-trimu-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Remover assinante do ciclo"
            onClick={(e) => e.stopPropagation()}
            className="animate-trimu-sheet w-full max-w-md rounded-t-2xl border border-border-strong/70 bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-ink">
                  Remover assinante do ciclo
                </h3>
                <p className="text-xs text-ink-muted">
                  {cancelTarget.cliente_nome} · {cancelTarget.plano_nome}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="rounded-xl border border-danger-border bg-danger-bg/55 px-3 py-2 text-[11px] text-danger-ink">
              A assinatura será marcada como <strong>cancelada</strong>: some dos alertas e da receita ativa, e as próximas comandas voltam a cobrar o valor normal. O histórico permanece salvo.
            </p>
            <form onSubmit={handleCancelarAssinatura} className="space-y-3">
              {cancelError && (
                <div className="rounded-xl border border-danger-border bg-danger-bg px-3 py-2 text-xs text-danger-ink">
                  {cancelError}
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                {[
                  "Parou de pagar",
                  "Não quis renovar",
                  "Lançamento de teste",
                  "Cancelamento solicitado",
                ].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setCancelMotivo(m)}
                    className={`h-7 rounded-lg border px-2 text-[11px] font-medium cursor-pointer ${
                      cancelMotivo === m
                        ? "border-danger-ink bg-danger-bg text-danger-ink"
                        : "border-border-subtle bg-input text-ink-muted"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <input
                value={cancelMotivo}
                onChange={(e) => setCancelMotivo(e.target.value)}
                placeholder="Motivo opcional..."
                className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm focus:border-accent focus:outline-none"
              />
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="h-10 flex-1 rounded-xl border border-border-subtle text-sm font-medium cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={cancelSaving}
                  className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-danger-ink text-sm font-bold text-canvas disabled:opacity-60 cursor-pointer"
                >
                  {cancelSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Confirmar cancelamento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
