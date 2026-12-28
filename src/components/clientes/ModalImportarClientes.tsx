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
import {
  buildModeloCsv,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  type ImportMapping,
  type ImportPreviewItem,
} from "@/lib/clientes-import";
import { formatPhoneBR } from "@/lib/phone";
import { getOrigemLabel } from "@/lib/constants";
import { Select } from "@/components/ui/Select";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { GuiaTransicaoAgenda } from "@/components/clientes/GuiaTransicaoAgenda";

interface ParseResponse {
  fileName: string;
  headers: string[];
  totalRows: number;
  sampleRows: string[][];
  rows: string[][];
  autoMapping: ImportMapping;
}

interface PreviewResponse {
  resumo: {
    total: number;
    novos: number;
    duplicados: number;
    duplicados_planilha: number;
    duplicados_banco: number;
    erros: number;
    avisos_email: number;
  };
  itens: ImportPreviewItem[];
}

type PreviewFilter = "todos" | "novo" | "duplicado" | "erro";

const PAGE_STEP = 50;

export function ModalImportarClientes({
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
  const [mapping, setMapping] = useState<ImportMapping>({
    nome: -1,
    sobrenome: -1,
    whatsapp: -1,
    email: -1,
    origem: -1,
    observacoes: -1,
  });

  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [previewFilter, setPreviewFilter] = useState<PreviewFilter>("todos");
  const [visibleLimit, setVisibleLimit] = useState(PAGE_STEP);

  const [result, setResult] = useState<{
    importados: number;
    duplicados: number;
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
    if (previewFilter === "novo") {
      return preview.itens.filter((i) => i.status === "novo");
    }
    if (previewFilter === "duplicado") {
      return preview.itens.filter(
        (i) => i.status === "duplicado_banco" || i.status === "duplicado_planilha"
      );
    }
    return preview.itens.filter((i) => i.status === "erro");
  }, [preview, previewFilter]);

  if (!open) return null;

  function handleDownloadModelo() {
    const csv = buildModeloCsv();
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "modelo-clientes-trimu.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function processFile(file: File) {
    setError(null);

    if (file.size === 0) {
      setError("O arquivo selecionado está vazio.");
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setError(
        "Arquivo muito grande. O limite é de 5 MB por importação (ou divida a lista em partes)."
      );
      return;
    }

    const lower = file.name.toLowerCase();
    if (lower.endsWith(".xls")) {
      setError(
        "Formato .xls antigo detectado. Abra no Excel ou Google Planilhas e salve como .xlsx ou .csv antes de importar."
      );
      return;
    }
    if (!lower.endsWith(".csv") && !lower.endsWith(".txt") && !lower.endsWith(".xlsx")) {
      setError("Formato não suportado. Envie um arquivo .csv ou .xlsx.");
      return;
    }

    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);

      const res = await fetch("/api/clientes/importar", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível ler o arquivo.");
        return;
      }

      const data = json as ParseResponse;
      setParsed(data);
      setMapping(data.autoMapping);
      setStep(2);
    } catch {
      setError("Falha de conexão ao enviar o arquivo. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function handleGeneratePreview() {
    if (!parsed) return;
    setError(null);

    if (mapping.nome < 0 || mapping.whatsapp < 0) {
      setError("Mapeie pelo menos as colunas de Nome e WhatsApp para continuar.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/clientes/importar/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rows: parsed.rows,
          mapping,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível validar a planilha.");
        return;
      }

      setPreview(json as PreviewResponse);
      setPreviewFilter("todos");
      setVisibleLimit(PAGE_STEP);
      setStep(3);
    } catch {
      setError("Falha de conexão ao validar a planilha. Tente novamente.");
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
      const res = await fetch("/api/clientes/importar", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientes: novos.map((item) => ({
            nome: item.nome,
            telefone_normalizado: item.telefone_normalizado,
            telefone_whatsapp: item.telefone_whatsapp,
            email: item.email,
            origem_inicial: item.origem_inicial,
            observacoes: item.observacoes,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível concluir a importação.");
        return;
      }

      setResult({
        importados: Number(json.importados ?? 0),
        duplicados: Number(json.duplicados ?? 0),
      });
      setStep(4);
      onImported();
    } catch {
      setError("Falha de conexão ao salvar os clientes. Tente novamente.");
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
        aria-label="Importar clientes"
        onClick={(e) => e.stopPropagation()}
        className="animate-trimu-sheet flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-border-strong/70 bg-surface shadow-pop sm:rounded-2xl"
      >
        {/* Cabeçalho */}
        <div className="shrink-0 border-b border-border-subtle px-5 py-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-ink">Importar clientes</h2>
              <p className="text-xs text-ink-muted">
                {step === 1 && "Envie sua planilha (.csv ou .xlsx) — nada é salvo antes da revisão."}
                {step === 2 && "Confirme qual coluna corresponde a cada dado do cliente."}
                {step === 3 && "Confira o resumo antes de salvar na sua barbearia."}
                {step === 4 && "Importação finalizada com segurança."}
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
                        active
                          ? "text-accent-ink"
                          : done
                            ? "text-ink"
                            : "text-ink-muted"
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

        {/* Corpo rolável */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* ETAPA 1: UPLOAD */}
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
                    : "Arraste sua planilha aqui ou clique para escolher"}
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  Aceita <strong>.csv</strong> (vírgula ou ponto-e-vírgula) e{" "}
                  <strong>.xlsx</strong> · Máx. 5 MB / {MAX_IMPORT_ROWS.toLocaleString("pt-BR")} linhas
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
                <div className="flex items-start gap-2.5">
                  <FileSpreadsheet className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  <div className="text-xs leading-relaxed text-ink-muted">
                    <p className="font-semibold text-ink">
                      Como exportar de outro sistema?
                    </p>
                    <p className="mt-0.5">
                      No Booksy pelo computador: acesse{" "}
                      <strong className="text-ink">biz.booksy.com → Clientes → Exportar CSV</strong>.
                      No Trinks/AppBarber, procure a opção de exportar clientes em CSV ou Excel.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadModelo}
                  className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3 text-xs font-semibold text-ink transition hover:border-accent/50 hover:text-accent-ink cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-accent" />
                  Baixar planilha modelo (.csv)
                </button>
              </div>
            </div>
          )}

          {/* ETAPA 2: MAPEAR COLUNAS */}
          {step === 2 && parsed && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-canvas/55 px-3.5 py-2.5 text-xs">
                <span className="flex items-center gap-2 font-medium text-ink min-w-0">
                  <FileSpreadsheet className="h-4 w-4 shrink-0 text-accent" />
                  <span className="truncate">{parsed.fileName}</span>
                </span>
                <span className="shrink-0 text-ink-muted tabular-nums">
                  {parsed.totalRows}{" "}
                  {parsed.totalRows === 1 ? "linha encontrada" : "linhas encontradas"}
                </span>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-ink">
                    Nome <span className="text-danger-ink">*</span>
                  </label>
                  <Select
                    value={String(mapping.nome)}
                    onChange={(val) =>
                      setMapping((m) => ({ ...m, nome: Number(val) }))
                    }
                    options={columnOptions}
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-ink">
                    Sobrenome{" "}
                    <span className="font-normal text-ink-muted">(opcional — junta ao nome)</span>
                  </label>
                  <Select
                    value={String(mapping.sobrenome)}
                    onChange={(val) =>
                      setMapping((m) => ({ ...m, sobrenome: Number(val) }))
                    }
                    options={columnOptions}
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-ink">
                    WhatsApp / Telefone <span className="text-danger-ink">*</span>
                  </label>
                  <Select
                    value={String(mapping.whatsapp)}
                    onChange={(val) =>
                      setMapping((m) => ({ ...m, whatsapp: Number(val) }))
                    }
                    options={columnOptions}
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-ink">
                    E-mail{" "}
                    <span className="font-normal text-ink-muted">(opcional)</span>
                  </label>
                  <Select
                    value={String(mapping.email)}
                    onChange={(val) =>
                      setMapping((m) => ({ ...m, email: Number(val) }))
                    }
                    options={columnOptions}
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-ink">
                    Origem{" "}
                    <span className="font-normal text-ink-muted">(opcional)</span>
                  </label>
                  <Select
                    value={String(mapping.origem)}
                    onChange={(val) =>
                      setMapping((m) => ({ ...m, origem: Number(val) }))
                    }
                    options={columnOptions}
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-ink">
                    Observações{" "}
                    <span className="font-normal text-ink-muted">(opcional)</span>
                  </label>
                  <Select
                    value={String(mapping.observacoes)}
                    onChange={(val) =>
                      setMapping((m) => ({ ...m, observacoes: Number(val) }))
                    }
                    options={columnOptions}
                  />
                </div>
              </div>

              {/* Amostra da primeira linha */}
              {parsed.sampleRows[0] && (
                <div className="rounded-xl border border-border-subtle bg-canvas/45 p-3 text-[11px] text-ink-muted space-y-1">
                  <p className="font-semibold text-ink">
                    Prévia da primeira linha mapeada:
                  </p>
                  <p>
                    Nome:{" "}
                    <strong className="text-ink">
                      {[
                        mapping.nome >= 0 ? parsed.sampleRows[0][mapping.nome] : "",
                        mapping.sobrenome >= 0
                          ? parsed.sampleRows[0][mapping.sobrenome]
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" ") || "—"}
                    </strong>{" "}
                    · WhatsApp:{" "}
                    <strong className="text-ink">
                      {mapping.whatsapp >= 0
                        ? parsed.sampleRows[0][mapping.whatsapp] || "—"
                        : "—"}
                    </strong>
                    {mapping.email >= 0 && parsed.sampleRows[0][mapping.email]
                      ? ` · E-mail: ${parsed.sampleRows[0][mapping.email]}`
                      : ""}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ETAPA 3: PRÉ-VISUALIZAÇÃO OBRIGATÓRIA */}
          {step === 3 && preview && (
            <div className="space-y-3.5">
              {/* Resumo claro */}
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-xl border border-success-border bg-success-bg px-3 py-2.5">
                  <p className="text-xl font-bold tabular-nums text-success-ink">
                    {preview.resumo.novos}
                  </p>
                  <p className="text-[11px] font-medium text-success-ink/90">
                    {preview.resumo.novos === 1 ? "novo" : "novos"}
                  </p>
                </div>
                <div className="rounded-xl border border-warning-border bg-warning-bg px-3 py-2.5">
                  <p className="text-xl font-bold tabular-nums text-warning-ink">
                    {preview.resumo.duplicados}
                  </p>
                  <p className="text-[11px] font-medium text-warning-ink/90">
                    {preview.resumo.duplicados === 1 ? "duplicado" : "duplicados"} (pulados)
                  </p>
                </div>
                <div className="rounded-xl border border-danger-border bg-danger-bg px-3 py-2.5">
                  <p className="text-xl font-bold tabular-nums text-danger-ink">
                    {preview.resumo.erros}
                  </p>
                  <p className="text-[11px] font-medium text-danger-ink/90">
                    com erro
                  </p>
                </div>
              </div>

              {preview.resumo.avisos_email > 0 && (
                <p className="rounded-xl border border-info-border bg-info-bg px-3 py-2 text-[11px] text-info-ink">
                  {preview.resumo.avisos_email}{" "}
                  {preview.resumo.avisos_email === 1
                    ? "linha tinha e-mail inválido — o e-mail será limpo, mas o cliente será importado normalmente."
                    : "linhas tinham e-mail inválido — os e-mails serão limpos, mas os clientes serão importados normalmente."}
                </p>
              )}

              {/* Filtros rápidos */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["todos", `Todos (${preview.resumo.total})`],
                    ["novo", `Novos (${preview.resumo.novos})`],
                    ["duplicado", `Duplicados (${preview.resumo.duplicados})`],
                    ["erro", `Com erro (${preview.resumo.erros})`],
                  ] as const
                ).map(([key, label]) => (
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

              {/* Tabela prévia */}
              <div className="overflow-x-auto rounded-xl border border-border-subtle">
                <table className="w-full min-w-[520px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-border-subtle bg-canvas/70 text-[10px] uppercase tracking-wider text-ink-muted">
                      <th className="px-3 py-2 font-semibold">Lin.</th>
                      <th className="px-3 py-2 font-semibold">Cliente</th>
                      <th className="px-3 py-2 font-semibold">WhatsApp</th>
                      <th className="px-3 py-2 font-semibold">Origem</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle/70">
                    {shownItems.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-3 py-8 text-center text-ink-muted"
                        >
                          Nenhum item neste filtro.
                        </td>
                      </tr>
                    ) : (
                      shownItems.map((item) => (
                        <tr key={`${item.linha}-${item.telefone_raw}`} className="bg-surface">
                          <td className="px-3 py-2 font-mono text-[11px] text-ink-muted tabular-nums">
                            {item.linha}
                          </td>
                          <td className="px-3 py-2">
                            <p className="font-semibold text-ink">
                              {item.nome || "—"}
                            </p>
                            {item.email && (
                              <p className="truncate text-[10px] text-ink-muted">
                                {item.email}
                              </p>
                            )}
                            {item.aviso_email && (
                              <p className="text-[10px] text-warning-ink">
                                E-mail inválido ignorado
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] tabular-nums text-ink-soft">
                            {item.telefone_normalizado
                              ? formatPhoneBR(item.telefone_normalizado)
                              : item.telefone_raw || "—"}
                          </td>
                          <td className="px-3 py-2 text-[11px] text-ink-muted">
                            {getOrigemLabel(item.origem_inicial)}
                          </td>
                          <td className="px-3 py-2">
                            {item.status === "novo" ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-success-border bg-success-bg px-2 py-0.5 text-[10px] font-semibold text-success-ink">
                                <Check className="h-3 w-3" />
                                Novo
                              </span>
                            ) : item.status === "erro" ? (
                              <span className="inline-flex rounded-full border border-danger-border bg-danger-bg px-2 py-0.5 text-[10px] font-semibold text-danger-ink">
                                {item.motivo ?? "Erro"}
                              </span>
                            ) : (
                              <span className="inline-flex rounded-full border border-warning-border bg-warning-bg px-2 py-0.5 text-[10px] font-semibold text-warning-ink">
                                {item.motivo ?? "Duplicado"}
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

          {/* ETAPA 4: CONCLUÍDO + GUIA DE TRANSIÇÃO */}
          {step === 4 && result && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-success-border bg-success-bg/75 p-5 text-center space-y-1.5">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-success-bg border border-success-border text-success-ink">
                  <CheckCircle2 className="h-6 w-6" />
                </span>
                <p className="pt-1 text-lg font-bold text-ink">
                  {result.importados}{" "}
                  {result.importados === 1
                    ? "cliente importado com sucesso"
                    : "clientes importados com sucesso"}
                </p>
                {result.duplicados > 0 && (
                  <p className="text-xs text-ink-muted">
                    {result.duplicados}{" "}
                    {result.duplicados === 1
                      ? "duplicado foi pulado automaticamente."
                      : "duplicados foram pulados automaticamente."}
                  </p>
                )}
              </div>

              <GuiaTransicaoAgenda />
            </div>
          )}
        </div>

        {/* Rodapé fixo */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle bg-surface px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          {step === 1 && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="h-10 rounded-xl border border-border-subtle px-4 text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
              >
                Cancelar
              </button>
              <span className="text-[11px] text-ink-muted">
                Seus dados só são salvos após a revisão.
              </span>
            </>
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
                disabled={busy || mapping.nome < 0 || mapping.whatsapp < 0}
                onClick={() => void handleGeneratePreview()}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent shadow-calm hover:bg-accent-hover disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowRight className="h-4 w-4" />
                )}
                Pré-visualizar importação
              </button>
            </>
          )}

          {step === 3 && preview && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setError(null);
                  setStep(2);
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-subtle px-3.5 text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Voltar às colunas
              </button>
              <button
                type="button"
                disabled={busy || preview.resumo.novos === 0}
                onClick={() => void handleConfirmImport()}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent shadow-calm hover:bg-accent-hover disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                Confirmar importação ({preview.resumo.novos})
              </button>
            </>
          )}

          {step === 4 && (
            <button
              type="button"
              onClick={onClose}
              className="ml-auto inline-flex h-10 items-center gap-1.5 rounded-xl bg-solid px-5 text-xs font-bold text-on-solid hover:bg-solid-hover cursor-pointer"
            >
              Ver meus clientes
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
