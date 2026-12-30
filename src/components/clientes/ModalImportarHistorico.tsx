"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import { MAX_IMPORT_BYTES, MAX_IMPORT_ROWS } from "@/lib/clientes-import";
import {
  buildModeloHistoricoCsv,
  type HistoricoImportMapping,
  type HistoricoPreviewItem,
} from "@/lib/historico-import";
import { formatBRL } from "@/lib/money";
import { Select } from "@/components/ui/Select";
import { useEscapeKey } from "@/hooks/useEscapeKey";

interface ParseResponse {
  fileName: string;
  headers: string[];
  totalRows: number;
  sampleRows: string[][];
  rows: string[][];
  autoMapping: HistoricoImportMapping;
}

interface PreviewResponse {
  resumo: {
    total: number;
    novos: number;
    clientes_a_criar: number;
    duplicados: number;
    duplicados_planilha: number;
    duplicados_banco: number;
    erros: number;
  };
  itens: HistoricoPreviewItem[];
}

type PreviewFilter = "todos" | "novo" | "duplicado" | "erro";
const PAGE_STEP = 50;

const STATUS_LABEL: Record<string, string> = {
  concluido: "Concluído",
  falta: "Faltou",
  cancelado: "Cancelado",
  agendado: "Agendado",
};

export function ModalImportarHistorico({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [parsed, setParsed] = useState<ParseResponse | null>(null);
  const [mapping, setMapping] = useState<HistoricoImportMapping>({
    data: -1,
    hora: -1,
    barbeiro: -1,
    cliente_nome: -1,
    cliente_telefone: -1,
    servico: -1,
    valor: -1,
    status: -1,
    observacoes: -1,
  });
  const [criarClientesFaltantes, setCriarClientesFaltantes] = useState(true);

  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [previewFilter, setPreviewFilter] = useState<PreviewFilter>("todos");
  const [visibleLimit, setVisibleLimit] = useState(PAGE_STEP);

  const [result, setResult] = useState<{
    importados: number;
    duplicados: number;
    clientes_criados: number;
  } | null>(null);

  useEscapeKey(open, () => {
    if (!busy) onClose();
  });

  const columnOptions = useMemo(() => {
    const base = [{ value: "-1", label: "— Não importar —" }];
    if (!parsed) return base;
    return [
      ...base,
      ...parsed.headers.map((header, idx) => {
        const sample = parsed.sampleRows[0]?.[idx]?.trim();
        return {
          value: String(idx),
          label: header,
          subtitle: sample ? `Ex.: ${sample.slice(0, 42)}` : undefined,
        };
      }),
    ];
  }, [parsed]);

  const filteredItems = useMemo(() => {
    if (!preview) return [];
    if (previewFilter === "todos") return preview.itens;
    if (previewFilter === "novo") return preview.itens.filter((i) => i.status === "novo");
    if (previewFilter === "duplicado") {
      return preview.itens.filter(
        (i) => i.status === "duplicado_banco" || i.status === "duplicado_planilha"
      );
    }
    return preview.itens.filter((i) => i.status === "erro");
  }, [preview, previewFilter]);

  if (!open) return null;

  function handleDownloadModelo() {
    const csv = buildModeloHistoricoCsv();
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "modelo-historico-trimmu.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function processFile(file: File) {
    setError(null);
    if (file.size === 0 || file.size > MAX_IMPORT_BYTES) {
      setError("Envie um arquivo não vazio com até 5 MB.");
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/agenda/importar-historico", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Erro ao ler arquivo.");
        return;
      }
      const data = json as ParseResponse;
      setParsed(data);
      setMapping(data.autoMapping);
      setStep(2);
    } catch {
      setError("Falha de conexão ao enviar o arquivo.");
    } finally {
      setBusy(false);
    }
  }

  async function handleGeneratePreview() {
    if (!parsed) return;
    setError(null);
    if (mapping.data < 0 || mapping.hora < 0 || mapping.barbeiro < 0 || mapping.servico < 0) {
      setError("Mapeie ao menos Data, Hora, Barbeiro e Serviço.");
      return;
    }
    if (mapping.cliente_nome < 0 && mapping.cliente_telefone < 0) {
      setError("Mapeie Nome ou Telefone do cliente.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/agenda/importar-historico/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: parsed.rows,
          mapping,
          criarClientesFaltantes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Erro ao validar histórico.");
        return;
      }
      setPreview(json as PreviewResponse);
      setPreviewFilter("todos");
      setVisibleLimit(PAGE_STEP);
      setStep(3);
    } catch {
      setError("Falha de conexão ao validar a planilha.");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmImport() {
    if (!preview) return;
    const novos = preview.itens.filter((i) => i.status === "novo");
    if (novos.length === 0) return;

    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/agenda/importar-historico", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itens: novos.map((i) => ({
            chave: i.chave,
            data: i.data,
            hora: i.hora,
            barbeiro_id: i.barbeiro_id,
            cliente_id: i.cliente_id,
            cliente_nome_raw: i.cliente_nome_raw,
            cliente_telefone_norm: i.cliente_telefone_norm,
            criar_cliente: i.criar_cliente,
            servico_id: i.servico_id,
            servico_nome: i.servico_nome,
            valor_centavos: i.valor_centavos,
            status_agendamento: i.status_agendamento,
            observacoes: i.observacoes,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Erro ao gravar histórico.");
        return;
      }
      setResult({
        importados: Number(json.importados ?? 0),
        duplicados: Number(json.duplicados ?? 0),
        clientes_criados: Number(json.clientes_criados ?? 0),
      });
      setStep(4);
      onImported();
    } catch {
      setError("Falha de conexão ao salvar o histórico.");
    } finally {
      setBusy(false);
    }
  }

  function resetAll() {
    setStep(1);
    setError(null);
    setParsed(null);
    setPreview(null);
    setResult(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  const shownItems = filteredItems.slice(0, visibleLimit);

  return (
    <div
      onClick={() => {
        if (!busy) onClose();
      }}
      className="animate-trimu-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4 sm:backdrop-blur-[2px]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Importar histórico de agendamentos"
        onClick={(e) => e.stopPropagation()}
        className="animate-trimu-sheet flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-border-strong/70 bg-surface shadow-pop sm:rounded-2xl"
      >
        <div className="shrink-0 border-b border-border-subtle px-5 py-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-ink">
                Importar histórico de agendamentos
              </h2>
              <p className="text-xs text-ink-muted">
                Os registros entram como histórico (não alteram caixa, faturamento nem comissões atuais).
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              aria-label="Fechar"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted disabled:opacity-50 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {step < 4 && (
            <div className="flex items-center gap-2">
              {([
                [1, "1. Arquivo"],
                [2, "2. Colunas"],
                [3, "3. Revisar"],
              ] as const).map(([n, label]) => {
                const active = step === n;
                const done = step > n;
                return (
                  <div key={n} className="flex flex-1 flex-col gap-1">
                    <span
                      className={`h-1.5 w-full rounded-full transition ${
                        active || done ? "bg-accent" : "bg-surface-muted"
                      }`}
                    />
                    <span
                      className={`text-[11px] font-medium ${
                        active ? "text-accent-ink" : done ? "text-ink" : "text-ink-muted"
                      }`}
                    >
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void processFile(file);
                }}
                onClick={() => inputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    inputRef.current?.click();
                  }
                }}
                className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition cursor-pointer ${
                  dragging
                    ? "border-accent bg-accent-soft/60"
                    : "border-border-strong/70 bg-canvas/55 hover:border-accent/60 hover:bg-accent-soft/25"
                }`}
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-accent/35 bg-accent-soft text-accent-ink">
                  {busy ? (
                    <Loader2 className="h-6 w-6 animate-spin" />
                  ) : (
                    <Upload className="h-6 w-6" />
                  )}
                </span>
                <p className="mt-3 text-sm font-semibold text-ink">
                  {busy
                    ? "Lendo planilha..."
                    : "Arraste a planilha de histórico ou clique para escolher"}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  Aceita <strong>.csv</strong> e <strong>.xlsx</strong> · Máx. 5 MB /{" "}
                  {MAX_IMPORT_ROWS.toLocaleString("pt-BR")} linhas
                </p>
                <input
                  ref={inputRef}
                  type="file"
                  accept=".csv,.xlsx,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void processFile(file);
                  }}
                />
              </div>

              <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-canvas/55 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5 text-xs text-ink-muted">
                  <FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  <p>
                    Use colunas como <strong className="text-ink">Data, Hora, Barbeiro, Cliente, Telefone, Serviço, Valor e Status</strong>.
                    Duplicados pela combinação data+hora+barbeiro+cliente são pulados automaticamente.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadModelo}
                  className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3 text-xs font-semibold text-ink hover:border-accent/50 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-accent" />
                  Baixar modelo (.csv)
                </button>
              </div>
            </div>
          )}

          {step === 2 && parsed && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas/55 px-3.5 py-2.5 text-xs">
                <span className="truncate font-semibold text-ink">{parsed.fileName}</span>
                <span className="text-ink-muted tabular-nums">{parsed.totalRows} linhas</span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {([
                  ["data", "Data *", true],
                  ["hora", "Hora *", true],
                  ["barbeiro", "Barbeiro *", true],
                  ["cliente_nome", "Cliente (nome)", false],
                  ["cliente_telefone", "Cliente (telefone)", false],
                  ["servico", "Serviço *", true],
                  ["valor", "Valor (opc.)", false],
                  ["status", "Status (opc.)", false],
                  ["observacoes", "Observações (opc.)", false],
                ] as const).map(([field, label]) => (
                  <div key={field} className="space-y-1">
                    <label className="block text-xs font-semibold text-ink">{label}</label>
                    <Select
                      value={String(mapping[field])}
                      onChange={(val) =>
                        setMapping((m) => ({ ...m, [field]: Number(val) }))
                      }
                      options={columnOptions}
                    />
                  </div>
                ))}
              </div>

              <label className="flex items-start gap-2.5 rounded-xl border border-border-subtle bg-canvas/55 p-3 text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={criarClientesFaltantes}
                  onChange={(e) => setCriarClientesFaltantes(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded accent-accent"
                />
                <span>
                  <strong>Criar clientes não encontrados</strong> automaticamente
                  (se não tiver telefone na planilha, salva marcado como <em>sem contato</em>).
                </span>
              </label>
            </div>
          )}

          {step === 3 && preview && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-2 gap-2.5 text-center sm:grid-cols-4">
                <div className="rounded-xl border border-success-border bg-success-bg px-3 py-2.5">
                  <p className="text-xl font-bold tabular-nums text-success-ink">
                    {preview.resumo.novos}
                  </p>
                  <p className="text-[11px] font-medium text-success-ink/90">válidos p/ importar</p>
                </div>
                <div className="rounded-xl border border-info-border bg-info-bg px-3 py-2.5">
                  <p className="text-xl font-bold tabular-nums text-info-ink">
                    {preview.resumo.clientes_a_criar}
                  </p>
                  <p className="text-[11px] font-medium text-info-ink/90">clientes novos</p>
                </div>
                <div className="rounded-xl border border-warning-border bg-warning-bg px-3 py-2.5">
                  <p className="text-xl font-bold tabular-nums text-warning-ink">
                    {preview.resumo.duplicados}
                  </p>
                  <p className="text-[11px] font-medium text-warning-ink/90">duplicados (pulados)</p>
                </div>
                <div className="rounded-xl border border-danger-border bg-danger-bg px-3 py-2.5">
                  <p className="text-xl font-bold tabular-nums text-danger-ink">
                    {preview.resumo.erros}
                  </p>
                  <p className="text-[11px] font-medium text-danger-ink/90">com erro</p>
                </div>
              </div>

              <div className="rounded-xl border border-info-border bg-info-bg/50 px-3.5 py-2 text-[11px] text-info-ink">
                <strong>Proteção financeira:</strong> todos os registros entram com{" "}
                <code className="font-mono">importado_historico = true</code>. Eles
                aparecem na ficha do cliente e ficam <strong>ocultos por padrão</strong>{" "}
                em Painel, Caixa e Comissões.
              </div>

              <div className="flex flex-wrap gap-1.5">
                {([
                  ["todos", `Todos (${preview.resumo.total})`],
                  ["novo", `Válidos (${preview.resumo.novos})`],
                  ["duplicado", `Duplicados (${preview.resumo.duplicados})`],
                  ["erro", `Erros (${preview.resumo.erros})`],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setPreviewFilter(key);
                      setVisibleLimit(PAGE_STEP);
                    }}
                    className={`h-8 rounded-lg border px-2.5 text-[11px] font-semibold transition cursor-pointer ${
                      previewFilter === key
                        ? "border-accent/50 bg-accent-soft text-accent-ink"
                        : "border-border-subtle bg-input text-ink-muted hover:text-ink"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="overflow-x-auto rounded-xl border border-border-subtle">
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-border-subtle bg-canvas/70 text-[10px] uppercase tracking-wider text-ink-muted">
                      <th className="px-3 py-2 font-semibold">Lin.</th>
                      <th className="px-3 py-2 font-semibold">Data/Hora</th>
                      <th className="px-3 py-2 font-semibold">Barbeiro</th>
                      <th className="px-3 py-2 font-semibold">Cliente</th>
                      <th className="px-3 py-2 font-semibold">Serviço / Valor</th>
                      <th className="px-3 py-2 font-semibold">Resultado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle/70">
                    {shownItems.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-3 py-8 text-center text-ink-muted">
                          Nenhum item neste filtro.
                        </td>
                      </tr>
                    ) : (
                      shownItems.map((it) => (
                        <tr key={`${it.linha}-${it.chave || it.data}`} className="bg-surface">
                          <td className="px-3 py-2 font-mono text-[11px] text-ink-muted">
                            {it.linha}
                          </td>
                          <td className="px-3 py-2 tabular-nums whitespace-nowrap text-ink">
                            {it.data} {it.hora}
                          </td>
                          <td className="px-3 py-2 text-ink">{it.barbeiro_nome || "—"}</td>
                          <td className="px-3 py-2">
                            <p className="font-semibold text-ink">{it.cliente_nome_raw || "—"}</p>
                            {it.criar_cliente && (
                              <span className="text-[10px] text-info-ink">será criado</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-ink-muted">
                            {it.servico_nome || "—"} ·{" "}
                            <span className="font-semibold text-ink tabular-nums">
                              {formatBRL(it.valor_centavos)}
                            </span>
                            <span className="ml-1 text-[10px]">
                              ({STATUS_LABEL[it.status_agendamento] ?? it.status_agendamento})
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            {it.status === "novo" ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-success-border bg-success-bg px-2 py-0.5 text-[10px] font-semibold text-success-ink">
                                <Check className="h-3 w-3" />
                                Pronto
                              </span>
                            ) : it.status === "erro" ? (
                              <span className="inline-flex rounded-full border border-danger-border bg-danger-bg px-2 py-0.5 text-[10px] font-semibold text-danger-ink">
                                {it.motivo}
                              </span>
                            ) : (
                              <span className="inline-flex rounded-full border border-warning-border bg-warning-bg px-2 py-0.5 text-[10px] font-semibold text-warning-ink">
                                {it.motivo}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {filteredItems.length > visibleLimit && (
                <button
                  type="button"
                  onClick={() => setVisibleLimit((v) => v + PAGE_STEP)}
                  className="h-9 w-full rounded-xl border border-border-subtle bg-input text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
                >
                  Mostrar mais ({filteredItems.length - visibleLimit} restantes)
                </button>
              )}
            </div>
          )}

          {step === 4 && result && (
            <div className="rounded-2xl border border-success-border bg-success-bg/75 p-6 text-center space-y-2">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-success-border bg-success-bg text-success-ink">
                <CheckCircle2 className="h-6 w-6" />
              </span>
              <p className="text-lg font-bold text-ink">
                {result.importados} registro(s) de histórico importado(s)
              </p>
              <p className="text-xs text-ink-muted">
                {result.clientes_criados > 0 && `${result.clientes_criados} cliente(s) criado(s) · `}
                {result.duplicados > 0 && `${result.duplicados} duplicado(s) pulado(s) · `}
                Nenhum impacto em caixa, faturamento ou comissões atuais.
              </p>
            </div>
          )}
        </div>

        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle bg-surface px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          {step === 1 && (
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-xl border border-border-subtle px-4 text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
            >
              Cancelar
            </button>
          )}

          {step === 2 && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={resetAll}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-subtle px-3.5 text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Trocar arquivo
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGeneratePreview()}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                Pré-visualizar
              </button>
            </>
          )}

          {step === 3 && preview && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => setStep(2)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-subtle px-3.5 text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Ajustar colunas
              </button>
              <button
                type="button"
                disabled={busy || preview.resumo.novos === 0}
                onClick={() => void handleConfirmImport()}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent hover:bg-accent-hover disabled:opacity-45 cursor-pointer"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                Importar {preview.resumo.novos} registro(s)
              </button>
            </>
          )}

          {step === 4 && (
            <button
              type="button"
              onClick={onClose}
              className="ml-auto h-10 rounded-xl bg-accent px-5 text-xs font-bold text-on-accent hover:bg-accent-hover cursor-pointer"
            >
              Concluir
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
