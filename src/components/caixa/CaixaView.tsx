"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Landmark,
  Loader2,
  RefreshCw,
  Tag,
} from "lucide-react";
import { formatBRL, parseBRLToCentavos } from "@/lib/money";
import {
  calcularConferenciaCaixa,
  emptyMapaValoresCaixa,
  FORMAS_PAGAMENTO_COMANDA,
  getFormaPagamentoComandaLabel,
  type FormaPagamentoComanda,
  type MapaValoresCaixa,
} from "@/lib/items-and-cash";
import { getMotivoAjusteLabel } from "@/lib/constants";
import { addDaysToDateStr, formatTimeInTz } from "@/lib/slots";
import { DatePicker } from "@/components/ui/DatePicker";

interface CaixaPayload {
  data: string;
  fusoHorario: string;
  resumo: {
    total_comandas: number;
    total_recebido_centavos: number;
    servicos_centavos: number;
    produtos_centavos: number;
    bebidas_centavos: number;
    clube_centavos?: number;
    clube_qtd?: number;
    vales_vendidos_centavos?: number;
    vales_vendidos_qtd?: number;
    vales_abatidos_centavos?: number;
    gorjetas_centavos: number;
    total_descontos_centavos: number;
    comandas_zeradas_qtd: number;
    comandas_desconto_qtd: number;
  };
  pagamentosClube?: {
    id: string;
    cliente_nome: string;
    plano_nome: string;
    vendedor_nome: string;
    valor_pago_centavos: number;
    forma: FormaPagamentoComanda;
    created_at: string;
  }[];
  esperadoPorForma: MapaValoresCaixa;
  porForma: {
    forma: FormaPagamentoComanda;
    label: string;
    qtd: number;
    esperado_centavos: number;
  }[];
  comandas: {
    id: string;
    inicio: string;
    barbeiro_nome: string;
    cliente_nome: string;
    servico_nome: string;
    valor_tabela_centavos: number;
    desconto_centavos: number;
    valor_pago_centavos: number;
    vale_abatido_centavos?: number;
    importado_historico?: boolean;
    gorjeta_centavos: number;
    gorjeta_forma: string | null;
    motivo_ajuste: string | null;
    obs_comanda: string | null;
    pagamentos: { forma: FormaPagamentoComanda; valor_centavos: number }[];
    extras: {
      id: string;
      descricao: string;
      tipo_item?: string;
      quantidade?: number;
      valor_centavos: number;
    }[];
  }[];
  conferencia: {
    id: string;
    data: string;
    valores_esperados: Record<string, number>;
    valores_conferidos: Record<string, number>;
    diferenca_total: number;
    observacoes: string | null;
    conferido_em: string;
    conferido_por_nome: string | null;
  } | null;
}

function centToInput(c: number): string {
  return (Math.max(0, Math.trunc(c)) / 100).toFixed(2).replace(".", ",");
}

export function CaixaView({
  initialDate,
  timeZone,
}: {
  initialDate: string;
  timeZone: string;
}) {
  const [dataStr, setDataStr] = useState(initialDate);
  const [incluirHistorico, setIncluirHistorico] = useState(false);
  const [payload, setPayload] = useState<CaixaPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // #10: Dias ainda não conferidos começam com campos vazios (não pré-preenchidos com o esperado!)
  const [conferidoInputs, setConferidoInputs] = useState<Record<FormaPagamentoComanda, string>>({
    pix: "",
    credito: "",
    debito: "",
    dinheiro: "",
    vale_presente: "",
    outro: "",
  });
  const [gorjetaInput, setGorjetaInput] = useState("");
  const [observacoes, setObservacoes] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  async function loadCaixa(targetDate: string) {
    setLoading(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await fetch(
        `/api/caixa?data=${encodeURIComponent(targetDate)}${incluirHistorico ? "&incluirHistorico=1" : ""}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Erro ao carregar caixa do dia.");
        setPayload(null);
        return;
      }
      const p = json as CaixaPayload;
      setPayload(p);

      const nextInputs: Record<FormaPagamentoComanda, string> = p.conferencia
        ? {
            pix: centToInput(p.conferencia.valores_conferidos?.pix ?? 0),
            credito: centToInput(p.conferencia.valores_conferidos?.credito ?? 0),
            debito: centToInput(p.conferencia.valores_conferidos?.debito ?? 0),
            dinheiro: centToInput(p.conferencia.valores_conferidos?.dinheiro ?? 0),
            vale_presente: centToInput(
              p.conferencia.valores_conferidos?.vale_presente ?? 0
            ),
            outro: centToInput(p.conferencia.valores_conferidos?.outro ?? 0),
          }
        : {
            pix: "",
            credito: "",
            debito: "",
            dinheiro: "",
            vale_presente: "",
            outro: "",
          };
      setConferidoInputs(nextInputs);
      setGorjetaInput(
        p.conferencia
          ? centToInput(p.conferencia.valores_conferidos?.gorjetas ?? 0)
          : ""
      );
      setObservacoes(p.conferencia?.observacoes ?? "");
    } catch {
      setError("Erro de conexão ao carregar o caixa.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    fetch(
      `/api/caixa?data=${encodeURIComponent(dataStr)}${incluirHistorico ? "&incluirHistorico=1" : ""}`,
      {
        cache: "no-store",
        signal: controller.signal,
      }
    )
      .then(async (res) => {
        const json = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(json.error ?? "Erro ao carregar caixa do dia.");
          setPayload(null);
          return;
        }
        const p = json as CaixaPayload;
        setPayload(p);
        setConferidoInputs(
          p.conferencia
            ? {
                pix: centToInput(p.conferencia.valores_conferidos?.pix ?? 0),
                credito: centToInput(
                  p.conferencia.valores_conferidos?.credito ?? 0
                ),
                debito: centToInput(
                  p.conferencia.valores_conferidos?.debito ?? 0
                ),
                dinheiro: centToInput(
                  p.conferencia.valores_conferidos?.dinheiro ?? 0
                ),
                vale_presente: centToInput(
                  p.conferencia.valores_conferidos?.vale_presente ?? 0
                ),
                outro: centToInput(p.conferencia.valores_conferidos?.outro ?? 0),
              }
            : {
                pix: "",
                credito: "",
                debito: "",
                dinheiro: "",
                vale_presente: "",
                outro: "",
              }
        );
        setGorjetaInput(
          p.conferencia
            ? centToInput(p.conferencia.valores_conferidos?.gorjetas ?? 0)
            : ""
        );
        setObservacoes(p.conferencia?.observacoes ?? "");
        setError(null);
      })
      .catch(() => {
        if (!active || controller.signal.aborted) return;
        setError("Erro de conexão ao carregar o caixa.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [dataStr, incluirHistorico]);

  const conferidoCentavos: MapaValoresCaixa = emptyMapaValoresCaixa();
  for (const f of FORMAS_PAGAMENTO_COMANDA) {
    const parsed = parseBRLToCentavos(conferidoInputs[f.value] || "0");
    conferidoCentavos[f.value] = Number.isNaN(parsed) || parsed < 0 ? 0 : parsed;
  }
  const gorjetaConferidaParsed = parseBRLToCentavos(gorjetaInput || "0");
  const gorjetaConferidaCent =
    Number.isNaN(gorjetaConferidaParsed) || gorjetaConferidaParsed < 0
      ? 0
      : gorjetaConferidaParsed;

  const calc = payload
    ? calcularConferenciaCaixa({
        esperado: payload.esperadoPorForma,
        conferido: conferidoCentavos,
        gorjetasEsperadasCentavos: payload.resumo.gorjetas_centavos,
        gorjetasConferidasCentavos: gorjetaConferidaCent,
      })
    : null;

  async function handleSalvarConferencia() {
    if (!payload) return;
    // #10: Exige preencher ao menos as formas que têm valor esperado (ou todas com 0,00)
    const pendentes = payload.porForma.filter(
      (r) => r.esperado_centavos > 0 && conferidoInputs[r.forma].trim() === ""
    );
    if (pendentes.length > 0) {
      setError(
        `Digite o valor conferido para: ${pendentes.map((p) => p.label).join(", ")}.`
      );
      return;
    }
    if (payload.resumo.gorjetas_centavos > 0 && gorjetaInput.trim() === "") {
      setError("Digite o valor conferido de Gorjetas (ou 0,00).");
      return;
    }
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await fetch("/api/caixa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data: dataStr,
          valores_conferidos: conferidoCentavos,
          gorjetas_conferidas_centavos: gorjetaConferidaCent,
          observacoes: observacoes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível salvar a conferência.");
        return;
      }
      setSavedMsg("Conferência do caixa salva com sucesso!");
      await loadCaixa(dataStr);
    } catch {
      setError("Erro de conexão ao salvar conferência.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink flex items-center gap-2.5">
            <Landmark className="h-6 w-6 text-accent" />
            Fechamento de caixa diário
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Confira entradas por forma de pagamento, separe gorjetas e registre eventuais diferenças.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex h-10 items-center gap-2 rounded-xl border border-border-subtle bg-surface px-3 text-xs font-medium text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={incluirHistorico}
              onChange={(e) => setIncluirHistorico(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-accent"
            />
            Incluir histórico importado
          </label>
          <button
            type="button"
            onClick={() => setDataStr((d) => addDaysToDateStr(d, -1, timeZone))}
            aria-label="Dia anterior"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle bg-surface text-ink hover:bg-surface-muted cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="w-[155px]">
            <DatePicker value={dataStr} onChange={setDataStr} />
          </div>
          <button
            type="button"
            onClick={() => setDataStr((d) => addDaysToDateStr(d, 1, timeZone))}
            aria-label="Próximo dia"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle bg-surface text-ink hover:bg-surface-muted cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          {dataStr !== initialDate && (
            <button
              type="button"
              onClick={() => setDataStr(initialDate)}
              className="h-10 rounded-xl border border-accent/40 bg-accent-soft px-3 text-xs font-semibold text-accent-ink cursor-pointer"
            >
              Hoje
            </button>
          )}
        </div>
      </header>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-ink">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadCaixa(dataStr)}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-danger-border bg-surface px-2.5 text-xs font-semibold text-ink cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Tentar novamente
          </button>
        </div>
      )}

      {savedMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-success-border bg-success-bg px-4 py-3 text-sm font-medium text-success-ink">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {savedMsg}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-border-subtle bg-surface py-16 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin text-accent" />
          Carregando fechamento do dia...
        </div>
      ) : payload && calc ? (
        <>
          {/* KPIs do dia */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-border-subtle bg-surface p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Faturamento do dia
              </p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-success-ink">
                {formatBRL(payload.resumo.total_recebido_centavos)}
              </p>
              <p className="mt-1 text-[11px] text-ink-muted tabular-nums">
                {payload.resumo.total_comandas}{" "}
                {payload.resumo.total_comandas === 1 ? "comanda" : "comandas"} concluída(s)
              </p>
            </div>

            <div className="rounded-2xl border border-border-subtle bg-surface p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Origem da receita
              </p>
              <div className="mt-1.5 space-y-0.5 text-xs tabular-nums">
                <div className="flex justify-between">
                  <span className="text-ink-muted">Serviços</span>
                  <strong className="text-ink">{formatBRL(payload.resumo.servicos_centavos)}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">Produtos</span>
                  <strong className="text-ink">{formatBRL(payload.resumo.produtos_centavos)}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-ink-muted">Bebidas</span>
                  <strong className="text-ink">{formatBRL(payload.resumo.bebidas_centavos)}</strong>
                </div>
                {(payload.resumo.clube_centavos ?? 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-accent-ink font-medium">Clube</span>
                    <strong className="text-accent-ink">
                      {formatBRL(payload.resumo.clube_centavos ?? 0)}
                    </strong>
                  </div>
                )}
                {(payload.resumo.vales_vendidos_centavos ?? 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-success-ink font-medium">Vales vendidos</span>
                    <strong className="text-success-ink">
                      {formatBRL(payload.resumo.vales_vendidos_centavos ?? 0)}
                    </strong>
                  </div>
                )}
                {(payload.resumo.vales_abatidos_centavos ?? 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-ink-muted">Abatido c/ vale</span>
                    <span className="text-ink-muted">
                      −{formatBRL(payload.resumo.vales_abatidos_centavos ?? 0)} (já pago)
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-info-border bg-info-bg/45 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-info-ink">
                Gorjetas (separadas)
              </p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-ink">
                {formatBRL(payload.resumo.gorjetas_centavos)}
              </p>
              <p className="mt-1 text-[11px] text-info-ink/90">
                Fora do faturamento, imposto e comissão
              </p>
            </div>

            <div className="rounded-2xl border border-border-subtle bg-surface p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Zeradas / descontos
              </p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-warning-ink">
                {formatBRL(payload.resumo.total_descontos_centavos)}
              </p>
              <p className="mt-1 text-[11px] text-ink-muted tabular-nums">
                {payload.resumo.comandas_zeradas_qtd} zerada(s) ·{" "}
                {payload.resumo.comandas_desconto_qtd} c/ desconto
              </p>
            </div>
          </div>

          {/* Conferência por forma de pagamento */}
          <section className="rounded-2xl border border-border-subtle bg-surface p-4 sm:p-6 space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-bold text-ink">
                  Conferência por forma de pagamento
                </h2>
                <p className="text-xs text-ink-muted">
                  Compare o valor esperado pelo sistema com o que você conferiu no banco/maquininha/gaveta.
                </p>
              </div>
              {payload.conferencia && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-success-border bg-success-bg px-3 py-1 text-[11px] font-semibold text-success-ink">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Conferido{" "}
                  {payload.conferencia.conferido_por_nome
                    ? `por ${payload.conferencia.conferido_por_nome}`
                    : ""}{" "}
                  às {formatTimeInTz(payload.conferencia.conferido_em, timeZone)}
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border-subtle text-left text-[11px] uppercase tracking-wider text-ink-muted">
                    <th className="py-2 pr-3 font-semibold">Forma</th>
                    <th className="py-2 px-2 text-right font-semibold">Esperado</th>
                    <th className="py-2 px-2 text-right font-semibold w-[140px]">Conferido (R$)</th>
                    <th className="py-2 pl-2 text-right font-semibold">Diferença</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle/70">
                  {payload.porForma.map((row) => {
                    const dif = calc.diferencasPorForma[row.forma];
                    return (
                      <tr key={row.forma}>
                        <td className="py-2.5 pr-3">
                          <span className="font-semibold text-ink">{row.label}</span>
                          <span className="ml-1.5 text-[11px] text-ink-muted tabular-nums">
                            ({row.qtd})
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-right font-semibold tabular-nums text-ink">
                          {formatBRL(row.esperado_centavos)}
                        </td>
                        <td className="py-2.5 px-2 text-right">
                          <input
                            inputMode="decimal"
                            value={conferidoInputs[row.forma]}
                            onChange={(e) =>
                              setConferidoInputs((prev) => ({
                                ...prev,
                                [row.forma]: e.target.value,
                              }))
                            }
                            placeholder="Digite..."
                            aria-label={`Valor conferido ${row.label}`}
                            className="h-9 w-28 sm:w-32 rounded-lg border border-border-subtle bg-input px-2.5 text-right text-xs font-bold tabular-nums focus:border-accent focus:outline-none"
                          />
                        </td>
                        <td
                          className={`py-2.5 pl-2 text-right text-xs font-bold tabular-nums ${
                            dif === 0
                              ? "text-success-ink"
                              : dif > 0
                                ? "text-info-ink"
                                : "text-danger-ink"
                          }`}
                        >
                          {dif > 0 ? `+${formatBRL(dif)}` : formatBRL(dif)}
                        </td>
                      </tr>
                    );
                  })}

                  {/* Linha separada de Gorjetas */}
                  <tr className="bg-info-bg/25">
                    <td className="py-2.5 pr-3">
                      <span className="font-semibold text-info-ink">
                        Gorjetas (linha separada)
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right font-semibold tabular-nums text-info-ink">
                      {formatBRL(payload.resumo.gorjetas_centavos)}
                    </td>
                    <td className="py-2.5 px-2 text-right">
                      <input
                        inputMode="decimal"
                        value={gorjetaInput}
                        onChange={(e) => setGorjetaInput(e.target.value)}
                        placeholder="Digite..."
                        aria-label="Gorjetas conferidas"
                        className="h-9 w-28 sm:w-32 rounded-lg border border-info-border bg-input px-2.5 text-right text-xs font-bold tabular-nums focus:border-accent focus:outline-none"
                      />
                    </td>
                    <td
                      className={`py-2.5 pl-2 text-right text-xs font-bold tabular-nums ${
                        calc.diferencaGorjetasCentavos === 0
                          ? "text-success-ink"
                          : "text-warning-ink"
                      }`}
                    >
                      {calc.diferencaGorjetasCentavos > 0
                        ? `+${formatBRL(calc.diferencaGorjetasCentavos)}`
                        : formatBRL(calc.diferencaGorjetasCentavos)}
                    </td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-border-strong/60 font-bold">
                    <td className="py-3 pr-3 text-ink">Total (s/ gorjetas)</td>
                    <td className="py-3 px-2 text-right tabular-nums text-ink">
                      {formatBRL(calc.totalEsperadoCentavos)}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums text-ink">
                      {formatBRL(calc.totalConferidoCentavos)}
                    </td>
                    <td
                      className={`py-3 pl-2 text-right tabular-nums ${
                        calc.diferencaTotalCentavos === 0
                          ? "text-success-ink"
                          : calc.diferencaTotalCentavos > 0
                            ? "text-info-ink"
                            : "text-danger-ink"
                      }`}
                    >
                      {calc.diferencaTotalCentavos > 0
                        ? `+${formatBRL(calc.diferencaTotalCentavos)}`
                        : formatBRL(calc.diferencaTotalCentavos)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="space-y-2 pt-1">
              <label className="block text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Observações do fechamento <span className="font-normal normal-case">(opcional)</span>
              </label>
              <textarea
                rows={2}
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Ex.: sobra de R$ 2,00 troco, aguardando compensação..."
                className="w-full rounded-xl border border-border-subtle bg-input px-3.5 py-2.5 text-xs focus:border-accent focus:outline-none"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSalvarConferencia()}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-bold text-on-accent hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {payload.conferencia
                  ? "Atualizar conferência do caixa"
                  : "Salvar conferência do caixa"}
              </button>
            </div>
          </section>

          {/* #2: Mensalidades do Clube recebidas no dia */}
          {(payload.pagamentosClube?.length ?? 0) > 0 && (
            <section className="rounded-2xl border border-accent/35 bg-surface overflow-hidden">
              <div className="border-b border-border-subtle px-4 py-3.5 sm:px-6">
                <h2 className="font-bold text-ink">
                  Mensalidades do Clube recebidas ({payload.pagamentosClube!.length})
                </h2>
              </div>
              <div className="divide-y divide-border-subtle">
                {payload.pagamentosClube!.map((pc) => (
                  <div
                    key={pc.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md border border-accent/40 bg-accent-soft px-2 py-0.5 text-[10px] font-bold text-accent-ink">
                          Clube
                        </span>
                        <span className="font-semibold text-sm text-ink">
                          {pc.cliente_nome}
                        </span>
                        <span className="text-ink-muted">· {pc.plano_nome}</span>
                      </div>
                      <p className="mt-0.5 text-ink-muted">
                        Vendedor: {pc.vendedor_nome} ·{" "}
                        {getFormaPagamentoComandaLabel(pc.forma)}
                      </p>
                    </div>
                    <strong className="text-sm font-bold tabular-nums text-success-ink">
                      {formatBRL(pc.valor_pago_centavos)}
                    </strong>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Lista de comandas do dia */}
          <section className="rounded-2xl border border-border-subtle bg-surface overflow-hidden">
            <div className="border-b border-border-subtle px-4 py-3.5 sm:px-6">
              <h2 className="font-bold text-ink">
                Comandas concluídas no dia ({payload.comandas.length})
              </h2>
            </div>
            {payload.comandas.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-ink-muted">
                Nenhuma comanda concluída nesta data.
              </div>
            ) : (
              <div className="divide-y divide-border-subtle">
                {payload.comandas.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                          {formatTimeInTz(c.inicio, timeZone)}
                        </span>
                        <span className="font-semibold text-sm text-ink">
                          {c.cliente_nome}
                        </span>
                        <span className="text-xs text-ink-muted">
                          · {c.barbeiro_nome}
                        </span>
                        {c.motivo_ajuste && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-warning-border bg-warning-bg px-2 py-0.5 text-[10px] font-bold text-warning-ink">
                            <Tag className="h-2.5 w-2.5" />
                            {getMotivoAjusteLabel(c.motivo_ajuste)}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ink-muted">
                        {c.servico_nome}
                        {c.extras.map((ex) => (
                          <span key={ex.id} className="inline-flex items-center gap-0.5 ml-1.5">
                            {ex.tipo_item === "bebida" && (
                              <Coffee className="h-3 w-3 text-info-ink" />
                            )}
                            + {(ex.quantidade ?? 1) > 1 ? `${ex.quantidade}× ` : ""}
                            {ex.descricao}
                          </span>
                        ))}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {c.pagamentos.length === 0 ? (
                          <span className="rounded bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                            Zerada
                          </span>
                        ) : (
                          c.pagamentos.map((pg, idx) => (
                            <span
                              key={`${c.id}-${idx}`}
                              className="rounded border border-border-subtle bg-canvas px-2 py-0.5 text-[10px] font-semibold tabular-nums text-ink"
                            >
                              {getFormaPagamentoComandaLabel(pg.forma)}:{" "}
                              {formatBRL(pg.valor_centavos)}
                            </span>
                          ))
                        )}
                        {c.gorjeta_centavos > 0 && (
                          <span className="rounded border border-info-border bg-info-bg px-2 py-0.5 text-[10px] font-semibold tabular-nums text-info-ink">
                            Gorjeta: +{formatBRL(c.gorjeta_centavos)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <p className="text-sm font-bold text-ink">
                        {formatBRL(c.valor_pago_centavos)}
                      </p>
                      {c.desconto_centavos > 0 && (
                        <p className="text-[11px] text-warning-ink">
                          desc. −{formatBRL(c.desconto_centavos)}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
