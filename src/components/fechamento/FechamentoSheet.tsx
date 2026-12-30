"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CalendarX2,
  Check,
  ChevronDown,
  ChevronUp,
  Coffee,
  Crown,
  FileText,
  History,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Tag,
  Trash2,
  UserX,
  X,
} from "lucide-react";
import {
  formatBRL,
  formatPct,
  parseBRLToCentavos,
} from "@/lib/money";
import { calcularComandaHalfUp } from "@/lib/money-half-up";
import {
  calcularComissaoExtrasComandaHalfUp,
  FORMAS_PAGAMENTO_COMANDA,
  getFormaPagamentoComandaLabel,
  toFormaPagamentoComanda,
  validarPagamentosDivididos,
  type FormaPagamentoComanda,
} from "@/lib/items-and-cash";
import { buildWhatsAppUrl, formatPhoneBR } from "@/lib/phone";
import { formatTimeInTz } from "@/lib/slots";
import {
  EVENTO_LABELS,
  FORMAS_PAGAMENTO,
  getMotivoAjusteLabel,
  getOrigemLabel,
  getPagamentoLabel,
  MOTIVOS_AJUSTE_COMANDA,
  MOTIVOS_CANCELAMENTO,
  ORIGENS_SELECIONAVEIS,
  STATUS_META,
} from "@/lib/constants";
import { DatePicker } from "@/components/ui/DatePicker";
import { TimePicker } from "@/components/ui/TimePicker";
import { Select } from "@/components/ui/Select";
import { ModalPinAdmin } from "@/components/fechamento/ModalPinAdmin";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { notifyNotificationsChanged } from "@/lib/notifications";
import { clearDraft, loadDraft, saveDraft } from "@/lib/form-draft";
import { emitSessionExpired } from "@/components/layout/SessionGuard";
import type {
  AgendamentoEvento,
  AgendamentoExtra,
  AgendamentoItem,
  Barbeiro,
  FormaPagamento,
  MotivoAjusteComanda,
  OrigemCliente,
  Servico,
} from "@/types/database";

interface BarbeiroResumo {
  id: string;
  nome: string;
  apelido: string | null;
  cor_agenda: string;
  ativo: boolean;
}

interface DetailPayload {
  agendamento: AgendamentoItem;
  extras: AgendamentoExtra[];
  eventos: AgendamentoEvento[];
  extrasCatalogo: Servico[];
  barbeirosAtivos?: BarbeiroResumo[];
  pagamentos?: { id: string; forma: FormaPagamentoComanda; valor: number }[];
  clubeInfo?: {
    ativa: {
      id: string;
      plano_nome: string;
      data_vencimento: string;
      servico_incluido: boolean;
    } | null;
    vencida: {
      id: string;
      plano_nome: string;
      data_vencimento: string;
    } | null;
  } | null;
  isDono?: boolean;
  comissaoPreview: {
    pctServico: number;
    pctExtra: number;
  };
}

function centavosToInput(centavos: number): string {
  return (Math.max(0, Math.trunc(centavos)) / 100).toFixed(2).replace(".", ",");
}

function parseMoneyInputToCentavos(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned) return 0;
  const val = parseBRLToCentavos(cleaned);
  if (Number.isNaN(val) || val < 0) return null;
  return val;
}

export function FechamentoSheet({
  agendamentoId,
  barbeiroMap,
  timeZone,
  onClose,
  onChanged,
}: {
  agendamentoId: string | null;
  barbeiroMap: Map<string, Barbeiro>;
  timeZone: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [detail, setDetail] = useState<DetailPayload | null>(null);
  const [loading, setLoading] = useState(Boolean(agendamentoId));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  // Campos de fechamento (B1, 5.1, F3)
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamento | null>(
    null
  );
  const [origemCliente, setOrigemCliente] =
    useState<OrigemCliente>("nao_informada");
  const [valorPagoEditado, setValorPagoEditado] = useState<string | null>(null);
  const [descontoEditado, setDescontoEditado] = useState<string | null>(null);
  const [motivoAjuste, setMotivoAjuste] = useState<MotivoAjusteComanda | null>(
    null
  );
  const [obsComanda, setObsComanda] = useState("");
  const [savingNota, setSavingNota] = useState(false);
  const [notaSalva, setNotaSalva] = useState(false);

  // Extra livre + quantidade + confirmação antes de excluir (S2)
  const [showExtraLivre, setShowExtraLivre] = useState(false);
  const [extraDesc, setExtraDesc] = useState("");
  const [extraValor, setExtraValor] = useState("");
  const [extraQtd, setExtraQtd] = useState(1);
  const [extraTipoLivre, setExtraTipoLivre] = useState<"produto" | "bebida">("produto");
  const [confirmRemoveExtraId, setConfirmRemoveExtraId] = useState<string | null>(null);
  const prevExtrasSomaRef = useRef<number | null>(null);

  // Override manual de comissão (somente Dono)
  const [overrideTarget, setOverrideTarget] = useState<AgendamentoExtra | null>(null);
  const [overrideValor, setOverrideValor] = useState("");
  const [overrideMotivo, setOverrideMotivo] = useState("");

  // Pagamento dividido (B13: até 2 formas) + gorjeta separada
  const [dividirPagamento, setDividirPagamento] = useState(false);
  const [forma2, setForma2] = useState<FormaPagamentoComanda>("credito");
  const [valorForma1, setValorForma1] = useState("");
  const [gorjetaInput, setGorjetaInput] = useState("");
  const [gorjetaForma, setGorjetaForma] = useState<
    "pix" | "credito" | "debito" | "dinheiro" | "outro"
  >("pix");

  // B14: Vale-presente pago (abatimento sem dupla contagem)
  const [valeCodigoInput, setValeCodigoInput] = useState("");
  const [valeValidando, setValeValidando] = useState(false);
  const [valeErr, setValeErr] = useState<string | null>(null);
  const [valeValidado, setValeValidado] = useState<{
    codigo: string;
    destinatario_nome: string;
    saldo_atual_centavos: number;
    data_validade: string;
    pode_usar: boolean;
  } | null>(null);
  const [valeValorInput, setValeValorInput] = useState("");

  // Painéis secundários
  const [modoAcao, setModoAcao] = useState<
    "normal" | "falta" | "cancelar" | "remarcar"
  >("normal");
  const [motivo, setMotivo] = useState("");
  const [remarcarData, setRemarcarData] = useState("");
  const [remarcarHora, setRemarcarHora] = useState("");
  const [remarcarBarbeiroId, setRemarcarBarbeiroId] = useState("");
  const [editandoPagamento, setEditandoPagamento] = useState(false);
  const [showHistorico, setShowHistorico] = useState(false);
  const [confirmReabrir, setConfirmReabrir] = useState(false);
  const [pinModal, setPinModal] = useState<
    null | "reabrir" | "pagamento" | "override_extra"
  >(null);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinBloqueadoAte, setPinBloqueadoAte] = useState<string | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);

  const draftKey = agendamentoId ? `fechamento:${agendamentoId}` : null;

  useEscapeKey(Boolean(agendamentoId), onClose);

  useEffect(() => {
    if (!agendamentoId) return;
    const controller = new AbortController();

    fetch(`/api/agenda/agendamentos/${agendamentoId}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (res.status === 401) {
          emitSessionExpired();
          throw new Error("Sua sessão expirou. Seus rascunhos estão salvos neste navegador.");
        }
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Erro ao carregar atendimento.");
        return json as DetailPayload;
      })
      .then((json) => {
        setDetail(json);
        const agData = json.agendamento;
        const origemSalva =
          agData.origem_cliente && agData.origem_cliente !== "nao_informada"
            ? agData.origem_cliente
            : agData.cliente?.origem_inicial &&
                agData.cliente.origem_inicial !== "nao_informada"
              ? agData.cliente.origem_inicial
              : "nao_informada";

        const saved =
          agData.status === "agendado"
            ? loadDraft<{
                formaPagamento: FormaPagamento | null;
                origemCliente: OrigemCliente;
                extraDesc: string;
                extraValor: string;
                valorPagoEditado?: string | null;
                motivoAjuste?: MotivoAjusteComanda | null;
                obsComanda?: string;
              }>(`fechamento:${agendamentoId}`)
            : null;

        // Preenche defaults do remarcar com data/hora/barbeiro atuais
        const localDateStr = new Intl.DateTimeFormat("en-CA", {
          timeZone,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date(agData.inicio));
        setRemarcarData(localDateStr);
        setRemarcarHora(formatTimeInTz(agData.inicio, timeZone));
        setRemarcarBarbeiroId(agData.barbeiro_id);

        if (
          saved &&
          (saved.formaPagamento ||
            saved.extraDesc.trim() ||
            saved.extraValor.trim() ||
            (saved.valorPagoEditado !== undefined && saved.valorPagoEditado !== null) ||
            Boolean(saved.motivoAjuste) ||
            Boolean(saved.obsComanda?.trim()) ||
            (saved.origemCliente && saved.origemCliente !== origemSalva))
        ) {
          const extrasSomaDraft = (json.extras ?? []).reduce(
            (s, ex) => s + (ex.valor_centavos ?? 0),
            0
          );
          const isVisitaClubeAuto =
            agData.status === "agendado" &&
            (saved.motivoAjuste === "visita_clube" ||
              Boolean(json.clubeInfo?.ativa?.servico_incluido));
          setFormaPagamento(saved.formaPagamento);
          setOrigemCliente(saved.origemCliente || origemSalva);
          setExtraDesc(saved.extraDesc || "");
          setExtraValor(saved.extraValor || "");
          // #3: Nunca congela R$ 0,00 antigo quando há produtos/extras lançados em Visita do Clube!
          if (isVisitaClubeAuto && extrasSomaDraft !== (prevExtrasSomaRef.current ?? -1)) {
            setValorPagoEditado(centavosToInput(extrasSomaDraft));
            setDescontoEditado(null);
            setMotivoAjuste("visita_clube");
            prevExtrasSomaRef.current = extrasSomaDraft;
          } else {
            setValorPagoEditado(saved.valorPagoEditado ?? null);
            setMotivoAjuste(saved.motivoAjuste ?? null);
            prevExtrasSomaRef.current = extrasSomaDraft;
          }
          setObsComanda(saved.obsComanda ?? agData.obs_comanda ?? "");
          if (saved.extraDesc.trim() || saved.extraValor.trim()) {
            setShowExtraLivre(true);
          }
          setDraftRestored(true);
        } else {
          setFormaPagamento(
            agData.status === "agendado"
              ? null
              : (agData.forma_pagamento ?? "pix")
          );
          setOrigemCliente(origemSalva);
          const extrasSoma = (json.extras ?? []).reduce(
            (s, ex) => s + (ex.valor_centavos ?? 0),
            0
          );
          if (
            agData.status === "agendado" &&
            json.clubeInfo?.ativa?.servico_incluido
          ) {
            setValorPagoEditado(centavosToInput(extrasSoma));
            setDescontoEditado(null);
            setMotivoAjuste("visita_clube");
            prevExtrasSomaRef.current = extrasSoma;
          } else {
            setValorPagoEditado(null);
            setDescontoEditado(null);
            setMotivoAjuste(
              (agData.motivo_ajuste as MotivoAjusteComanda | null) ?? null
            );
            prevExtrasSomaRef.current = extrasSoma;
          }
          setObsComanda(agData.obs_comanda ?? "");
          setDraftRestored(false);
        }
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar.");
        setLoading(false);
      });

    return () => {
      controller.abort();
    };
  }, [agendamentoId, refreshTick, timeZone]);

  // Salva rascunho automático enquanto o atendimento estiver aberto
  useEffect(() => {
    if (!draftKey || loading || detail?.agendamento.status !== "agendado") {
      return;
    }
    const timer = window.setTimeout(() => {
      if (
        formaPagamento ||
        extraDesc.trim() ||
        extraValor.trim() ||
        valorPagoEditado !== null ||
        motivoAjuste !== null ||
        obsComanda.trim()
      ) {
        saveDraft(draftKey, {
          formaPagamento,
          origemCliente,
          extraDesc,
          extraValor,
          valorPagoEditado,
          motivoAjuste,
          obsComanda,
        });
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    draftKey,
    loading,
    detail?.agendamento.status,
    formaPagamento,
    origemCliente,
    extraDesc,
    extraValor,
    valorPagoEditado,
    motivoAjuste,
    obsComanda,
  ]);

  if (!agendamentoId) return null;

  function reloadDetail() {
    setRefreshTick((t) => t + 1);
    notifyNotificationsChanged();
    onChanged();
  }

  async function runAction(url: string, init: RequestInit) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, init);
      if (res.status === 401) {
        emitSessionExpired();
        setError("Sua sessão expirou. Seu rascunho foi salvo — entre novamente.");
        return false;
      }
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível concluir a ação.");
        return false;
      }
      reloadDetail();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro inesperado.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleAddExtraCatalogo(srv: Servico) {
    if (draftKey && motivoAjuste === "visita_clube") {
      clearDraft(draftKey);
    }
    await runAction(`/api/agenda/agendamentos/${agendamentoId}/extras`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        modo: "catalogo",
        servicoId: srv.id,
        quantidade: extraQtd,
      }),
    });
    setExtraQtd(1);
  }

  async function handleAddExtraLivre(e: React.FormEvent) {
    e.preventDefault();
    const centavos = parseBRLToCentavos(extraValor);
    if (Number.isNaN(centavos) || centavos <= 0) {
      setError("Informe um valor válido para o item.");
      return;
    }
    if (draftKey && motivoAjuste === "visita_clube") {
      clearDraft(draftKey);
    }
    const ok = await runAction(
      `/api/agenda/agendamentos/${agendamentoId}/extras`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          modo: "livre",
          descricao: extraDesc.trim(),
          valorCentavos: centavos,
          quantidade: extraQtd,
          tipoItem: extraTipoLivre,
        }),
      }
    );
    if (ok) {
      if (draftKey) clearDraft(draftKey);
      setExtraDesc("");
      setExtraValor("");
      setExtraQtd(1);
      setExtraTipoLivre("produto");
      setShowExtraLivre(false);
    }
  }

  async function handleRemoveExtra(extraId: string) {
    setConfirmRemoveExtraId(null);
    if (draftKey && motivoAjuste === "visita_clube") {
      clearDraft(draftKey);
    }
    await runAction(`/api/agenda/extras/${extraId}`, { method: "DELETE" });
  }

  async function handleSalvarOverrideExtra(restaurarAuto = false) {
    if (!overrideTarget) return;
    const novoCentavos = restaurarAuto
      ? null
      : parseMoneyInputToCentavos(overrideValor);
    if (!restaurarAuto && novoCentavos === null) {
      setError("Informe um valor válido para a comissão manual.");
      return;
    }
    if (!restaurarAuto && overrideMotivo.trim().length < 2) {
      setError("Informe o motivo do ajuste manual de comissão.");
      return;
    }
    if (ag?.status === "concluido") {
      setPinError(null);
      setPinModal("override_extra");
      return;
    }
    const ok = await runAction(`/api/agenda/extras/${overrideTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        comissaoCentavos: novoCentavos,
        motivo: restaurarAuto
          ? "Restaurado para cálculo automático"
          : overrideMotivo.trim(),
      }),
    });
    if (ok) {
      setOverrideTarget(null);
      setOverrideValor("");
      setOverrideMotivo("");
    }
  }

  async function handleConcluir() {
    if (valorPagoParsedCentavos === null) {
      setError("Informe um valor a receber válido (ex.: 40,00 ou 0,00).");
      return;
    }
    if (gorjetaCentavos === null) {
      setError("Informe uma gorjeta válida (ex.: 10,00) ou deixe em branco.");
      return;
    }
    if (calculoPreview.erroValidacao) {
      setError(calculoPreview.erroValidacao);
      return;
    }
    if (valorPagoParsedCentavos > 0 && !formaPagamento) {
      setError("Escolha como recebeu o pagamento antes de concluir.");
      return;
    }

    let pagamentosPayload:
      | { forma: FormaPagamentoComanda; valor_centavos: number }[]
      | null = null;
    let formaPrincipal: FormaPagamento = formaPagamento ?? "outro";

    if (valorPagoParsedCentavos > 0 && dividirPagamento && formaPagamento) {
      const f1 = toFormaPagamentoComanda(formaPagamento);
      const v1 = parseMoneyInputToCentavos(valorForma1);
      if (v1 === null || v1 <= 0 || v1 >= valorPagoParsedCentavos) {
        setError(
          "Na divisão em 2 formas, o valor da 1ª forma deve ser maior que zero e menor que o total."
        );
        return;
      }
      const v2 = valorPagoParsedCentavos - v1;
      const lista = [
        { forma: f1, valor_centavos: v1 },
        { forma: forma2, valor_centavos: v2 },
      ];
      const check = validarPagamentosDivididos({
        valorPagoCentavos: valorPagoParsedCentavos,
        pagamentos: lista,
      });
      if (!check.ok) {
        setError(check.error);
        return;
      }
      pagamentosPayload = lista;
      formaPrincipal = check.formaPrincipal;
    }

    let valeCodigoEnvio: string | null = null;
    let valeValorEnvio: number | null = null;
    if (motivoAjuste === "vale_presente" && valeValidado?.pode_usar) {
      const valCent = parseMoneyInputToCentavos(valeValorInput);
      const maxVale = Math.min(valeValidado.saldo_atual_centavos, totalAtendimento);
      const finalCent = valCent !== null && valCent > 0 ? valCent : maxVale;
      if (finalCent > valeValidado.saldo_atual_centavos) {
        setError("O valor a abater do vale-presente é maior que o saldo disponível.");
        return;
      }
      if (finalCent > totalAtendimento) {
        setError("O valor a abater do vale-presente não pode passar o total da comanda.");
        return;
      }
      valeCodigoEnvio = valeValidado.codigo;
      valeValorEnvio = finalCent;
    }

    const ok = await runAction(
      `/api/agenda/agendamentos/${agendamentoId}/concluir`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          formaPagamento: formaPrincipal,
          origemCliente,
          valorPagoCentavos: valorPagoParsedCentavos,
          motivoAjuste: calculoPreview.exigeMotivo
            ? motivoAjuste
            : motivoAjuste === "vale_presente"
              ? "vale_presente"
              : null,
          obsComanda: obsComanda.trim() || null,
          pagamentos: pagamentosPayload,
          gorjetaCentavos,
          gorjetaForma: gorjetaCentavos > 0 ? gorjetaForma : null,
          valeCodigo: valeCodigoEnvio,
          valeValorCentavos: valeValorEnvio,
        }),
      }
    );
    if (ok) {
      if (draftKey) clearDraft(draftKey);
      setDraftRestored(false);
      setValorPagoEditado(null);
      setDescontoEditado(null);
      setDividirPagamento(false);
      setValorForma1("");
      setGorjetaInput("");
      setValeCodigoInput("");
      setValeValidado(null);
      setValeErr(null);
      setValeValorInput("");
      setModoAcao("normal");
    }
  }

  async function handleSalvarNota() {
    setSavingNota(true);
    setError(null);
    setNotaSalva(false);
    try {
      const res = await fetch(
        `/api/agenda/agendamentos/${agendamentoId}/notas`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ obsComanda: obsComanda.trim() || null }),
        }
      );
      if (res.status === 401) {
        emitSessionExpired();
        setError("Sua sessão expirou. Seu rascunho foi salvo.");
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível salvar a nota.");
        return;
      }
      setNotaSalva(true);
      setTimeout(() => setNotaSalva(false), 2000);
      reloadDetail();
    } catch {
      setError("Erro de conexão ao salvar nota.");
    } finally {
      setSavingNota(false);
    }
  }

  async function handleRemarcar() {
    if (!remarcarData || !remarcarHora) {
      setError("Informe a nova data e horário.");
      return;
    }
    const ok = await runAction(
      `/api/agenda/agendamentos/${agendamentoId}/remarcar`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data: remarcarData,
          hora: remarcarHora,
          barbeiroId: remarcarBarbeiroId || null,
        }),
      }
    );
    if (ok) {
      setModoAcao("normal");
    }
  }

  async function handleFalta() {
    const ok = await runAction(
      `/api/agenda/agendamentos/${agendamentoId}/falta`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ observacao: motivo }),
      }
    );
    if (ok) {
      if (draftKey) clearDraft(draftKey);
      setDraftRestored(false);
      setMotivo("");
      setModoAcao("normal");
    }
  }

  async function handleCancelar() {
    const ok = await runAction(
      `/api/agenda/agendamentos/${agendamentoId}/cancelar`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motivo }),
      }
    );
    if (ok) {
      if (draftKey) clearDraft(draftKey);
      setDraftRestored(false);
      setMotivo("");
      setModoAcao("normal");
    }
  }

  async function handleSalvarPagamento() {
    if (!formaPagamento) return;
    if (ag?.status === "concluido") {
      setPinError(null);
      setPinModal("pagamento");
      return;
    }
    const ok = await runAction(
      `/api/agenda/agendamentos/${agendamentoId}/pagamento`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ formaPagamento, origemCliente }),
      }
    );
    if (ok) setEditandoPagamento(false);
  }

  async function handleConfirmPinAction({ pin, motivo: motivoPin }: { pin: string; motivo: string }) {
    if (!pinModal) return;
    setBusy(true);
    setPinError(null);
    try {
      const res =
        pinModal === "reabrir"
          ? await fetch(`/api/agenda/agendamentos/${agendamentoId}/reabrir`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ pin, motivo: motivoPin }),
            })
          : pinModal === "override_extra" && overrideTarget
            ? await fetch(`/api/agenda/extras/${overrideTarget.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  comissaoCentavos: parseMoneyInputToCentavos(overrideValor),
                  motivo: motivoPin,
                  pin,
                }),
              })
            : await fetch(`/api/agenda/agendamentos/${agendamentoId}/pagamento`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  formaPagamento,
                  origemCliente,
                  pin,
                  motivo: motivoPin,
                }),
              });
      if (res.status === 401) {
        emitSessionExpired();
        setPinError("Sua sessão expirou.");
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        setPinError(json.error ?? "PIN ou motivo inválido.");
        setPinBloqueadoAte(json.bloqueadoAte ?? null);
        return;
      }
      setPinBloqueadoAte(null);
      setPinModal(null);
      setOverrideTarget(null);
      setOverrideValor("");
      setOverrideMotivo("");
      setConfirmReabrir(false);
      setEditandoPagamento(false);
      reloadDetail();
    } catch {
      setPinError("Erro de conexão.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReabrir() {
    if (ag?.status === "concluido") {
      setPinError(null);
      setPinModal("reabrir");
      return;
    }
    const ok = await runAction(`/api/agenda/agendamentos/${agendamentoId}/reabrir`, {
      method: "POST",
    });
    if (ok) setConfirmReabrir(false);
  }

  const ag = detail?.agendamento;
  const extras = detail?.extras ?? [];
  const eventos = detail?.eventos ?? [];
  const extrasCatalogo = detail?.extrasCatalogo ?? [];
  const barbeirosAtivos = detail?.barbeirosAtivos ?? [];
  const isDonoDetail = detail?.isDono ?? false;
  const barb = ag ? barbeiroMap.get(ag.barbeiro_id) : undefined;

  const extrasTotal = extras.reduce((s, e) => s + e.valor_centavos, 0);
  const extrasComissaoTotal = extras.reduce((s, e) => s + e.comissao_centavos, 0);
  const totalAtendimento = (ag?.preco_servico_centavos ?? 0) + extrasTotal;

  const valorPagoParsedCentavos =
    valorPagoEditado === null
      ? totalAtendimento
      : parseMoneyInputToCentavos(valorPagoEditado);
  const valorPagoDisplayCentavos =
    valorPagoParsedCentavos === null ? totalAtendimento : valorPagoParsedCentavos;

  const pctServico = detail?.comissaoPreview.pctServico ?? 0;
  const pctExtra = detail?.comissaoPreview.pctExtra ?? pctServico;

  const calculoPreviewBase = calcularComandaHalfUp({
    precoServicoCentavos: ag?.preco_servico_centavos ?? 0,
    extrasValorCentavos: extrasTotal,
    extrasComissaoCentavos: extrasComissaoTotal,
    valorPagoCentavos: valorPagoDisplayCentavos,
    pctServico,
    pctExtra,
    motivoAjuste: motivoAjuste ?? null,
    obsComanda,
  });

  const calculoItens =
    motivoAjuste === "visita_clube" && valorPagoDisplayCentavos < totalAtendimento
      ? (() => {
          const pagoExtras = Math.min(valorPagoDisplayCentavos, extrasTotal);
          const pagoServ = Math.max(0, valorPagoDisplayCentavos - pagoExtras);
          const comServ =
            pagoServ > 0
              ? calcularComandaHalfUp({
                  precoServicoCentavos: pagoServ,
                  extrasValorCentavos: 0,
                  extrasComissaoCentavos: 0,
                  valorPagoCentavos: pagoServ,
                  pctServico,
                  pctExtra,
                }).comissaoServicoCentavos
              : 0;
          const comExt =
            pagoExtras === 0
              ? 0
              : pagoExtras === extrasTotal
                ? extrasComissaoTotal
                : calcularComissaoExtrasComandaHalfUp({
                    precoServicoCentavos: 0,
                    valorPagoCentavos: pagoExtras,
                    pctServico,
                    pctExtra,
                    extras: extras.map((ex) => ({
                      tipo_item: ex.tipo_item ?? "produto",
                      valor_centavos: ex.valor_centavos,
                      preco_custo_centavos_snapshot:
                        ex.preco_custo_centavos_snapshot ?? 0,
                      quantidade: ex.quantidade ?? 1,
                      comissao_centavos: ex.comissao_centavos,
                      comissao_override: Boolean(ex.comissao_override),
                    })),
                  }).comissaoExtrasCentavos;
          return {
            comissaoServicoCentavos: comServ,
            comissaoExtrasCentavos: comExt,
            comissaoTotalCentavos: comServ + comExt,
          };
        })()
      : calcularComissaoExtrasComandaHalfUp({
          precoServicoCentavos: ag?.preco_servico_centavos ?? 0,
          valorPagoCentavos: valorPagoDisplayCentavos,
          pctServico,
          pctExtra,
          motivoAjuste: motivoAjuste ?? null,
          extras: extras.map((ex) => ({
            tipo_item: ex.tipo_item ?? "produto",
            valor_centavos: ex.valor_centavos,
            preco_custo_centavos_snapshot: ex.preco_custo_centavos_snapshot ?? 0,
            quantidade: ex.quantidade ?? 1,
            comissao_centavos: ex.comissao_centavos,
            comissao_override: Boolean(ex.comissao_override),
          })),
        });

  const calculoPreview = {
    ...calculoPreviewBase,
    comissaoServicoCentavos: calculoItens.comissaoServicoCentavos,
    comissaoExtrasCentavos: calculoItens.comissaoExtrasCentavos,
    comissaoTotalCentavos: calculoItens.comissaoTotalCentavos,
  };

  const gorjetaCentavos =
    gorjetaInput.trim() === "" ? 0 : parseMoneyInputToCentavos(gorjetaInput);
  const valorForma1Centavos = parseMoneyInputToCentavos(valorForma1);
  const valorForma2Centavos =
    valorForma1Centavos !== null
      ? Math.max(0, valorPagoDisplayCentavos - valorForma1Centavos)
      : 0;
  const splitValido =
    !dividirPagamento ||
    valorPagoDisplayCentavos === 0 ||
    (valorForma1Centavos !== null &&
      valorForma1Centavos > 0 &&
      valorForma1Centavos < valorPagoDisplayCentavos);

  const comissaoTotal = ag
    ? ag.status === "concluido"
      ? (ag.comissao_total_centavos ?? 0)
      : calculoPreview.comissaoTotalCentavos
    : 0;

  const descontoInputStr =
    descontoEditado !== null
      ? descontoEditado
      : centavosToInput(Math.max(0, totalAtendimento - valorPagoDisplayCentavos));
  const podeConcluir =
    (valorPagoDisplayCentavos === 0 || Boolean(formaPagamento)) &&
    valorPagoParsedCentavos !== null &&
    gorjetaCentavos !== null &&
    splitValido &&
    !calculoPreview.erroValidacao;

  const dateFmt = new Intl.DateTimeFormat("pt-BR", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
  });

  return (
    <div
      onClick={onClose}
      className="animate-trimu-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4 sm:backdrop-blur-[2px]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Detalhes do atendimento"
        onClick={(e) => e.stopPropagation()}
        className="animate-trimu-sheet flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-border-strong/70 bg-surface shadow-pop sm:rounded-2xl"
      >
        {/* Topo fixo */}
        <div className="flex items-start justify-between gap-3 border-b border-border-subtle p-4 sm:p-5">
          {ag ? (
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${STATUS_META[ag.status].badgeClass}`}
                >
                  {STATUS_META[ag.status].label}
                </span>
                <span className="font-mono text-xs tabular-nums text-ink-muted">
                  {formatTimeInTz(ag.inicio, timeZone)}–
                  {formatTimeInTz(ag.fim, timeZone)} · {ag.duracao_min}m
                </span>
              </div>
              <h3 className="mt-1.5 truncate text-lg font-bold text-ink">
                {ag.cliente?.nome ?? "Cliente"}
              </h3>
              <p className="truncate text-xs text-ink-muted">
                {ag.servico_nome_snapshot} ·{" "}
                <strong className="text-ink">
                  {formatBRL(ag.preco_servico_centavos)}
                </strong>{" "}
                · {barb?.apelido || barb?.nome || "—"}
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-sm text-ink-muted">
              <Loader2 className="h-4 w-4 animate-spin text-accent" />
              Carregando atendimento...
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Corpo rolável */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {draftRestored && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-info-border bg-info-bg px-3.5 py-2 text-xs text-info-ink">
              <span>Rascunho restaurado automaticamente.</span>
              <button
                type="button"
                onClick={() => {
                  if (draftKey) clearDraft(draftKey);
                  setDraftRestored(false);
                  setExtraDesc("");
                  setExtraValor("");
                  setValorPagoEditado(null);
                  setDescontoEditado(null);
                  setMotivoAjuste(null);
                  setObsComanda(ag?.obs_comanda ?? "");
                  setFormaPagamento(null);
                }}
                className="font-semibold underline cursor-pointer"
              >
                Dispensar
              </button>
            </div>
          )}
          {error && (
            <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-sm text-danger-ink">
              {error}
            </div>
          )}

          {loading && !ag ? (
            <div className="py-10 text-center text-sm text-ink-muted">
              Carregando detalhes...
            </div>
          ) : ag ? (
            <>
              {/* Reconhecimento automático de assinante do Clube (5.4 + 5.6) */}
              {detail?.clubeInfo?.ativa && (
                <div className="flex items-start gap-2.5 rounded-xl border border-accent/45 bg-accent-soft/60 px-3.5 py-2.5 text-xs text-ink">
                  <Crown className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  <div className="min-w-0">
                    <p className="font-bold">
                      Assinante do Clube · {detail.clubeInfo.ativa.plano_nome}{" "}
                      <span className="font-normal text-ink-muted">
                        (até{" "}
                        {detail.clubeInfo.ativa.data_vencimento
                          .split("-")
                          .reverse()
                          .join("/")}
                        )
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      {detail.clubeInfo.ativa.servico_incluido
                        ? "Serviço incluído no plano pré-selecionado em R$ 0,00 (Visita do Clube). Produtos, bebidas e serviços fora do plano são cobrados normalmente."
                        : "Este serviço está fora do plano — cobrar valor normal."}
                    </p>
                  </div>
                </div>
              )}
              {detail?.clubeInfo?.vencida && (
                <div className="flex items-start gap-2.5 rounded-xl border border-warning-border bg-warning-bg/65 px-3.5 py-2.5 text-xs text-warning-ink">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>
                    Clube vencido em{" "}
                    <strong>
                      {detail.clubeInfo.vencida.data_vencimento
                        .split("-")
                        .reverse()
                        .join("/")}
                    </strong>{" "}
                    ({detail.clubeInfo.vencida.plano_nome}) — cobrando valor normal até renovação.
                  </p>
                </div>
              )}

              {/* Atalho WhatsApp + info rápida */}
              {ag.cliente?.telefone_whatsapp && (
                <a
                  href={buildWhatsAppUrl(
                    ag.cliente.telefone_whatsapp,
                    `Olá ${ag.cliente.nome.split(" ")[0]}! Sobre seu horário das ${formatTimeInTz(ag.inicio, timeZone)} (${ag.servico_nome_snapshot}).`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-success-border bg-success-bg text-xs font-semibold text-success-ink transition hover:opacity-90"
                >
                  <MessageCircle className="h-4 w-4" />
                  WhatsApp · {formatPhoneBR(ag.cliente.telefone_whatsapp)}
                </a>
              )}

              {/* #5: Observação original do agendamento (cliente ou encaixe) */}
              {ag.observacoes && ag.observacoes.trim().length > 0 && (
                <div className="rounded-xl border border-info-border/80 bg-info-bg/50 px-3.5 py-2.5 text-xs text-info-ink">
                  <p className="text-[10px] font-bold uppercase tracking-wider opacity-85">
                    Observação do agendamento
                  </p>
                  <p className="mt-0.5 whitespace-pre-wrap text-ink">{ag.observacoes}</p>
                </div>
              )}

              {/* EXTRAS / PRODUTOS NA HORA (#1: trava edição quando comanda estiver fechada!) */}
              {(ag.status === "agendado" || (ag.status === "concluido" && extras.length > 0)) && (
                <div className="space-y-3 rounded-xl border border-border-subtle bg-canvas/60 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      <Sparkles className="h-3.5 w-3.5 text-accent" />
                      {ag.status === "concluido"
                        ? "Itens da comanda (travada)"
                        : "Extras / Produtos na hora"}
                    </span>
                    <span className="text-[11px] tabular-nums text-ink-muted">
                      Comissão extra:{" "}
                      <strong className="text-accent-ink">
                        {formatPct(detail?.comissaoPreview.pctExtra)}
                      </strong>
                    </span>
                  </div>
                  {ag.status === "concluido" && (
                    <p className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-[11px] text-ink-muted">
                      Comanda fechada — para adicionar, remover ou ajustar itens, reabra com o PIN do administrador.
                    </p>
                  )}

                  {/* Extras lançados */}
                  {extras.length > 0 && (
                    <div className="space-y-1.5">
                      {extras.map((ex) => {
                        const isBebida = ex.tipo_item === "bebida";
                        const isOverride = Boolean(ex.comissao_override);
                        const qty = ex.quantidade ?? 1;
                        const isEditingThis = overrideTarget?.id === ex.id;
                        return (
                          <div
                            key={ex.id}
                            className="rounded-lg border border-border-subtle bg-surface px-3 py-2 text-xs space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="truncate font-semibold text-ink">
                                    {qty > 1 ? `${qty}× ` : ""}
                                    {ex.descricao}
                                  </p>
                                  <span
                                    className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${
                                      isBebida
                                        ? "bg-info-bg text-info-ink border border-info-border"
                                        : "bg-accent-soft text-accent-ink border border-accent/30"
                                    }`}
                                  >
                                    {isBebida && <Coffee className="h-2.5 w-2.5" />}
                                    {isBebida ? "Bebida" : "Produto"}
                                  </span>
                                  {isOverride && (
                                    <span className="rounded border border-warning-border bg-warning-bg px-1.5 py-0.5 text-[9px] font-semibold text-warning-ink">
                                      Manual
                                    </span>
                                  )}
                                  {ex.lancado_depois && (
                                    <span
                                      title="Registrado em um dia posterior ao atendimento."
                                      className="inline-flex items-center gap-1 rounded-full border border-warning-border bg-warning-bg px-1.5 py-0.5 text-[9px] font-semibold text-warning-ink"
                                    >
                                      <AlertTriangle className="h-2.5 w-2.5" />
                                      Lançado depois
                                    </span>
                                  )}
                                </div>
                                <p className="tabular-nums text-[11px] text-ink-muted">
                                  {dateFmt.format(new Date(ex.registrado_em))}{" "}
                                  {formatTimeInTz(ex.registrado_em, timeZone)}
                                  {ex.registrado_por_nome
                                    ? ` · por ${ex.registrado_por_nome}`
                                    : ""}{" "}
                                  · Comissão:{" "}
                                  <span className="text-success-ink font-medium">
                                    {formatBRL(ex.comissao_centavos)}
                                    {isBebida && !isOverride
                                      ? " (0%)"
                                      : ` (${formatPct(ex.comissao_pct_snapshot)})`}
                                  </span>
                                </p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <span className="mr-1 font-bold tabular-nums text-ink">
                                  {formatBRL(ex.valor_centavos)}
                                </span>
                                {ag.status === "agendado" && isDonoDetail && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                      setOverrideTarget(isEditingThis ? null : ex);
                                      setOverrideValor(centavosToInput(ex.comissao_centavos));
                                      setOverrideMotivo(ex.comissao_override_motivo ?? "");
                                    }}
                                    title="Ajustar comissão deste item (somente Dono)"
                                    className="flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-accent-soft hover:text-accent-ink cursor-pointer"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                {ag.status === "agendado" && (
                                  confirmRemoveExtraId === ex.id ? (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void handleRemoveExtra(ex.id)}
                                        className="h-7 rounded-lg bg-danger-ink px-2 text-[10px] font-bold text-canvas cursor-pointer"
                                      >
                                        Remover
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmRemoveExtraId(null)}
                                        className="h-7 rounded-lg border border-border-subtle px-1.5 text-[10px] text-ink-muted cursor-pointer"
                                      >
                                        Não
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => setConfirmRemoveExtraId(ex.id)}
                                      title="Remover item"
                                      className="flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-danger-bg hover:text-danger-ink cursor-pointer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )
                                )}
                              </div>
                            </div>
                            {isEditingThis && isDonoDetail && (
                              <div className="space-y-2 rounded-lg border border-accent/35 bg-accent-soft/35 p-2.5">
                                <p className="text-[11px] font-semibold text-ink">
                                  Ajuste manual de comissão (auditado)
                                </p>
                                <div className="grid grid-cols-[100px_1fr] gap-2">
                                  <input
                                    inputMode="decimal"
                                    value={overrideValor}
                                    onChange={(e) => setOverrideValor(e.target.value)}
                                    placeholder="R$ 0,00"
                                    className="h-8 rounded-lg border border-border-subtle bg-surface px-2.5 text-xs font-semibold tabular-nums"
                                  />
                                  <input
                                    value={overrideMotivo}
                                    onChange={(e) => setOverrideMotivo(e.target.value)}
                                    placeholder="Motivo obrigatório do ajuste..."
                                    className="h-8 rounded-lg border border-border-subtle bg-surface px-2.5 text-xs"
                                  />
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleSalvarOverrideExtra(false)}
                                    className="h-7 rounded-lg bg-accent px-2.5 text-[11px] font-bold text-on-accent cursor-pointer"
                                  >
                                    Aplicar ajuste
                                  </button>
                                  {isOverride && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => void handleSalvarOverrideExtra(true)}
                                      className="h-7 rounded-lg border border-border-subtle bg-surface px-2.5 text-[11px] font-medium text-ink cursor-pointer"
                                    >
                                      Restaurar automático
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setOverrideTarget(null)}
                                    className="h-7 rounded-lg px-2 text-[11px] text-ink-muted hover:text-ink cursor-pointer"
                                  >
                                    Fechar
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Quantidade rápida + Atalhos de 1 toque do catálogo (somente comanda em aberto!) */}
                  {ag.status === "agendado" && extrasCatalogo.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-ink-muted">
                        <span>Quantidade ao adicionar:</span>
                        <div className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-surface px-1 py-0.5">
                          <button
                            type="button"
                            onClick={() => setExtraQtd((q) => Math.max(1, q - 1))}
                            className="h-5 w-5 rounded text-xs font-bold hover:bg-surface-muted cursor-pointer"
                          >
                            −
                          </button>
                          <span className="min-w-[18px] text-center font-bold tabular-nums text-ink">
                            {extraQtd}
                          </span>
                          <button
                            type="button"
                            onClick={() => setExtraQtd((q) => Math.min(20, q + 1))}
                            className="h-5 w-5 rounded text-xs font-bold hover:bg-surface-muted cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {extrasCatalogo.map((srv) => (
                          <button
                            key={srv.id}
                            type="button"
                            disabled={busy}
                            onClick={() => handleAddExtraCatalogo(srv)}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-2.5 text-xs font-medium text-ink transition hover:border-accent hover:bg-accent-soft hover:text-accent-ink disabled:opacity-50 cursor-pointer"
                          >
                            {srv.tipo === "bebida" ? (
                              <Coffee className="h-3 w-3 text-info-ink" />
                            ) : (
                              <Plus className="h-3.5 w-3.5 text-accent" />
                            )}
                            <span>{srv.nome}</span>
                            <span className="tabular-nums text-ink-muted">
                              {formatBRL(srv.preco_centavos)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Extra livre (somente comanda em aberto!) */}
                  {ag.status === "agendado" && (!showExtraLivre ? (
                    <button
                      type="button"
                      onClick={() => setShowExtraLivre(true)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent-ink hover:underline cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Outro item / valor livre
                    </button>
                  ) : (
                    <form
                      onSubmit={handleAddExtraLivre}
                      className="space-y-2 border-t border-border-subtle pt-3"
                    >
                      <div className="flex gap-1.5">
                        {(["produto", "bebida"] as const).map((tp) => (
                          <button
                            key={tp}
                            type="button"
                            onClick={() => setExtraTipoLivre(tp)}
                            className={`h-7 rounded-lg border px-2.5 text-[11px] font-semibold cursor-pointer ${
                              extraTipoLivre === tp
                                ? "border-accent bg-accent-soft text-accent-ink"
                                : "border-border-subtle bg-surface text-ink-muted"
                            }`}
                          >
                            {tp === "produto" ? "Produto" : "Bebida (0%)"}
                          </button>
                        ))}
                      </div>
                      <div className="grid gap-2 sm:grid-cols-[1fr_110px_auto]">
                        <input
                          required
                          value={extraDesc}
                          onChange={(e) => setExtraDesc(e.target.value)}
                          placeholder={
                            extraTipoLivre === "bebida"
                              ? "Ex.: Cerveja"
                              : "Ex.: Pomada especial"
                          }
                          className="h-10 rounded-lg border border-border-subtle bg-input px-3 text-xs focus:border-accent focus:outline-none"
                        />
                        <input
                          required
                          inputMode="decimal"
                          value={extraValor}
                          onChange={(e) => setExtraValor(e.target.value)}
                          placeholder="R$ 30,00"
                          className="h-10 rounded-lg border border-border-subtle bg-input px-3 text-xs tabular-nums focus:border-accent focus:outline-none"
                        />
                        <div className="flex gap-1.5">
                          <button
                            type="submit"
                            disabled={busy}
                            className="h-10 flex-1 rounded-lg bg-accent px-3 text-xs font-bold text-on-accent hover:bg-accent-hover cursor-pointer"
                          >
                            Lançar
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowExtraLivre(false)}
                            className="h-10 w-10 rounded-lg border border-border-subtle text-ink-muted hover:bg-surface-muted flex items-center justify-center cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </form>
                  ))}
                </div>
              )}

              {/* FLUXO AGENDADO -> VALOR EDITÁVEL, MOTIVO OBRIGATÓRIO, PAGAMENTO & ORIGEM */}
              {ag.status === "agendado" && modoAcao === "normal" && (
                <div className="space-y-4">
                  {/* B1 + 5.1: Valor editável com cálculo automático de desconto */}
                  <div className="space-y-3 rounded-2xl border border-border-subtle bg-canvas/55 p-3.5 sm:p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-muted">
                        <Tag className="h-3.5 w-3.5 text-accent" />
                        Valor da comanda
                      </span>
                      <span className="text-xs text-ink-muted tabular-nums">
                        Tabela:{" "}
                        <strong className="text-ink">
                          {formatBRL(totalAtendimento)}
                        </strong>
                      </span>
                    </div>
                    {motivoAjuste === "visita_clube" && (
                      <div className="rounded-lg border border-accent/35 bg-accent-soft/50 px-3 py-1.5 text-[11px] font-medium text-ink tabular-nums">
                        Serviço{" "}
                        <strong>R$ 0,00</strong>{" "}
                        <span className="text-ink-muted">(coberto pelo Clube)</span>
                        {extrasTotal > 0 && (
                          <>
                            {" "}· Produtos/Extras{" "}
                            <strong>{formatBRL(extrasTotal)}</strong>
                          </>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label
                          htmlFor="valorReceber"
                          className="block text-[11px] font-medium text-ink-muted"
                        >
                          Valor a receber (R$)
                        </label>
                        <input
                          id="valorReceber"
                          inputMode="decimal"
                          value={
                            valorPagoEditado === null
                              ? centavosToInput(totalAtendimento)
                              : valorPagoEditado
                          }
                          onChange={(e) => {
                            setValorPagoEditado(e.target.value);
                            setDescontoEditado(null);
                            setError(null);
                          }}
                          placeholder="0,00"
                          className="h-11 w-full rounded-xl border border-border-strong/70 bg-input px-3 text-sm font-bold tabular-nums text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                        />
                      </div>
                      <div className="space-y-1">
                        <label
                          htmlFor="valorDesconto"
                          className="block text-[11px] font-medium text-ink-muted"
                        >
                          Desconto (R$)
                        </label>
                        <input
                          id="valorDesconto"
                          inputMode="decimal"
                          value={descontoInputStr}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setDescontoEditado(raw);
                            const desc = parseMoneyInputToCentavos(raw);
                            if (desc !== null) {
                              const novoPago = Math.max(0, totalAtendimento - desc);
                              setValorPagoEditado(centavosToInput(novoPago));
                            }
                            setError(null);
                          }}
                          placeholder="0,00"
                          className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm font-semibold tabular-nums text-ink focus:border-accent focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setValorPagoEditado(centavosToInput(totalAtendimento));
                          setDescontoEditado(null);
                          if (motivoAjuste !== "vale_presente") {
                            setMotivoAjuste(null);
                          }
                        }}
                        className={`h-7 rounded-lg border px-2.5 text-[11px] font-medium transition cursor-pointer ${
                          valorPagoDisplayCentavos === totalAtendimento
                            ? "border-accent/50 bg-accent-soft text-accent-ink"
                            : "border-border-subtle bg-surface text-ink-muted hover:text-ink"
                        }`}
                      >
                        Valor cheio
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setValorPagoEditado("0,00");
                          setDescontoEditado(null);
                          setError(null);
                        }}
                        className={`h-7 rounded-lg border px-2.5 text-[11px] font-medium transition cursor-pointer ${
                          valorPagoDisplayCentavos === 0
                            ? "border-warning-border bg-warning-bg text-warning-ink"
                            : "border-border-subtle bg-surface text-ink-muted hover:text-ink"
                        }`}
                      >
                        Zerar (R$ 0,00)
                      </button>
                    </div>

                    {valorPagoParsedCentavos === null && (
                      <p className="text-[11px] font-medium text-danger-ink">
                        Digite um valor válido (ex.: 40,00 ou 0,00).
                      </p>
                    )}

                    {/* Regra bloqueante 5.1: comanda zerada ou com desconto exige motivo! */}
                    {calculoPreview.exigeMotivo && (
                      <div className="space-y-2.5 rounded-xl border border-warning-border bg-warning-bg/70 p-3">
                        <div className="flex items-start gap-2 text-xs text-warning-ink">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                          <div>
                            <p className="font-bold">
                              {valorPagoDisplayCentavos === 0
                                ? "Por que esta comanda está zerada?"
                                : "Por que esta comanda está com desconto?"}
                            </p>
                            <p className="mt-0.5 text-[11px] opacity-90">
                              Desconto de{" "}
                              <strong className="tabular-nums">
                                {formatBRL(calculoPreview.descontoCentavos)}
                              </strong>{" "}
                              · Escolha um motivo obrigatório para liberar o fechamento.
                            </p>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {MOTIVOS_AJUSTE_COMANDA.map((m) => (
                            <button
                              key={m.value}
                              type="button"
                              onClick={() => {
                                setMotivoAjuste(m.value);
                                if (m.value === "visita_clube") {
                                  // #3: Ao selecionar Visita do Clube, cobra somente os produtos/bebidas/extras!
                                  setValorPagoEditado(centavosToInput(extrasTotal));
                                  setDescontoEditado(null);
                                }
                                setError(null);
                              }}
                              className={`rounded-xl border px-2.5 py-2 text-left transition cursor-pointer ${
                                motivoAjuste === m.value
                                  ? "border-accent bg-accent text-on-accent"
                                  : "border-border-subtle bg-surface text-ink hover:border-accent/50"
                              }`}
                            >
                              <span className="block text-xs font-semibold leading-tight">
                                {m.label}
                              </span>
                              <span
                                className={`block text-[10px] leading-tight mt-0.5 ${
                                  motivoAjuste === m.value
                                    ? "text-on-accent/80"
                                    : "text-ink-muted"
                                }`}
                              >
                                {m.hint}
                              </span>
                            </button>
                          ))}
                        </div>
                        {motivoAjuste === "voucher_cortesia" && (
                          <p className="rounded-lg border border-border-subtle bg-surface px-2.5 py-1.5 text-[11px] text-ink-muted">
                            Cortesia: comissão zerada (R$ 0,00).
                          </p>
                        )}
                        {motivoAjuste === "outro" &&
                          obsComanda.trim().length < 2 && (
                            <p className="text-[11px] font-semibold text-danger-ink">
                              Preencha as notas da comanda abaixo explicando o motivo.
                            </p>
                          )}
                      </div>
                    )}

                    {/* B14: Painel de validação do vale-presente pago (visível mesmo em valor cheio!) */}
                    {motivoAjuste === "vale_presente" && (
                      <div className="space-y-2 rounded-xl border border-info-border bg-info-bg p-3 text-[11px] text-info-ink">
                        <p>
                          <strong>Vale-presente pago:</strong> não duplica no
                          faturamento (já entrou na venda) e gera comissão normal
                          sobre {formatBRL(totalAtendimento)}.
                        </p>
                        <div className="flex gap-1.5">
                          <input
                            value={valeCodigoInput}
                            onChange={(e) => {
                              setValeCodigoInput(e.target.value.toUpperCase());
                              setValeErr(null);
                            }}
                            placeholder="Código (VP-XXXX-XXXX)"
                            className="h-8 flex-1 rounded-lg border border-info-border bg-surface px-2.5 font-mono text-[11px] uppercase text-ink focus:border-accent focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={valeValidando || !valeCodigoInput.trim()}
                            onClick={async () => {
                              setValeValidando(true);
                              setValeErr(null);
                              setValeValidado(null);
                              try {
                                const res = await fetch(
                                  `/api/vales/consultar?codigo=${encodeURIComponent(valeCodigoInput.trim())}`
                                );
                                const json = await res.json();
                                if (!res.ok) {
                                  setValeErr(json.error ?? "Vale não encontrado.");
                                  return;
                                }
                                const v = json.vale;
                                setValeValidado(v);
                                if (v.pode_usar) {
                                  const abat = Math.min(v.saldo_atual_centavos, totalAtendimento);
                                  setValeValorInput(centavosToInput(abat));
                                  setValorPagoEditado(centavosToInput(totalAtendimento));
                                  setDescontoEditado(null);
                                  setFormaPagamento("vale_presente");
                                  if (abat < totalAtendimento) {
                                    setDividirPagamento(true);
                                    setValorForma1(centavosToInput(abat));
                                    setForma2("pix");
                                  } else {
                                    setDividirPagamento(false);
                                  }
                                } else {
                                  setValeErr(`Este vale não está disponível (${v.status}).`);
                                }
                              } catch {
                                setValeErr("Erro ao validar código.");
                              } finally {
                                setValeValidando(false);
                              }
                            }}
                            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 text-[11px] font-bold text-on-accent disabled:opacity-50 cursor-pointer"
                          >
                            {valeValidando ? "..." : "Validar"}
                          </button>
                        </div>
                        {valeErr && (
                          <p className="font-semibold text-danger-ink">{valeErr}</p>
                        )}
                        {valeValidado?.pode_usar && (
                          <div className="space-y-1.5 rounded-lg bg-surface p-2 text-ink">
                            <p className="text-[11px]">
                              <strong>{valeValidado.destinatario_nome}</strong> · Saldo:{" "}
                              <strong className="tabular-nums text-success-ink">
                                {formatBRL(valeValidado.saldo_atual_centavos)}
                              </strong>
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[10px] text-ink-muted">Abater (R$):</span>
                              <input
                                inputMode="decimal"
                                value={valeValorInput}
                                onChange={(e) => {
                                  setValeValorInput(e.target.value);
                                  const abat = parseMoneyInputToCentavos(e.target.value);
                                  if (abat !== null && abat > 0 && abat < totalAtendimento) {
                                    setDividirPagamento(true);
                                    setValorForma1(centavosToInput(abat));
                                  } else if (abat === totalAtendimento) {
                                    setDividirPagamento(false);
                                  }
                                }}
                                className="h-7 w-24 rounded border border-border-subtle bg-input px-2 text-xs font-bold tabular-nums focus:border-accent focus:outline-none"
                              />
                              {(() => {
                                const abat = parseMoneyInputToCentavos(valeValorInput) ?? 0;
                                const comp = Math.max(0, totalAtendimento - abat);
                                return comp > 0 ? (
                                  <span className="text-[10px] font-semibold text-warning-ink tabular-nums">
                                    Complemento: {formatBRL(comp)}
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-semibold text-success-ink">
                                    Cobre 100% da comanda
                                  </span>
                                );
                              })()}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                        Recebido via:
                      </p>
                      {valorPagoDisplayCentavos > 0 && !formaPagamento ? (
                        <span className="text-[11px] font-medium text-warning-ink">
                          Selecione para concluir
                        </span>
                      ) : valorPagoDisplayCentavos > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            const next = !dividirPagamento;
                            setDividirPagamento(next);
                            if (next && formaPagamento) {
                              const half = Math.floor(valorPagoDisplayCentavos / 2);
                              setValorForma1(centavosToInput(half));
                              const alt = toFormaPagamentoComanda(formaPagamento) === "pix" ? "credito" : "pix";
                              setForma2(alt);
                            }
                            setError(null);
                          }}
                          className="text-[11px] font-semibold text-accent-ink hover:underline cursor-pointer"
                        >
                          {dividirPagamento
                            ? "Usar apenas 1 forma"
                            : "+ Dividir em 2 formas"}
                        </button>
                      ) : null}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {FORMAS_PAGAMENTO.map((fp) => (
                        <button
                          key={fp.value}
                          type="button"
                          onClick={() => {
                            setFormaPagamento(fp.value);
                            setError(null);
                          }}
                          className={`h-10 rounded-xl border text-xs font-semibold transition active:scale-[0.97] cursor-pointer ${
                            formaPagamento === fp.value
                              ? "border-accent bg-accent text-on-accent shadow-calm"
                              : "border-border-strong/60 bg-input text-ink hover:border-accent/60 hover:bg-accent-soft/40"
                          }`}
                        >
                          {fp.label}
                        </button>
                      ))}
                    </div>

                    {dividirPagamento && valorPagoDisplayCentavos > 0 && formaPagamento && (
                      <div className="space-y-2.5 rounded-xl border border-accent/40 bg-accent-soft/35 p-3">
                        <p className="text-[11px] font-bold text-ink">
                          Pagamento dividido (soma exata:{" "}
                          <span className="tabular-nums">
                            {formatBRL(valorPagoDisplayCentavos)}
                          </span>
                          )
                        </p>
                        <div className="grid grid-cols-[1fr_110px] items-center gap-2 text-xs">
                          <span className="font-semibold text-ink">
                            1ª: {getPagamentoLabel(formaPagamento)}
                          </span>
                          <input
                            inputMode="decimal"
                            value={valorForma1}
                            onChange={(e) => {
                              setValorForma1(e.target.value);
                              setError(null);
                            }}
                            placeholder="0,00"
                            className="h-9 rounded-lg border border-border-subtle bg-surface px-2.5 text-right text-xs font-bold tabular-nums focus:border-accent focus:outline-none"
                          />
                        </div>
                        <div className="grid grid-cols-[1fr_110px] items-center gap-2 text-xs">
                          <select
                            value={forma2}
                            onChange={(e) =>
                              setForma2(e.target.value as FormaPagamentoComanda)
                            }
                            aria-label="Segunda forma de pagamento"
                            className="h-9 rounded-lg border border-border-subtle bg-surface px-2 text-xs font-semibold text-ink"
                          >
                            {FORMAS_PAGAMENTO_COMANDA.map((f) => (
                              <option key={f.value} value={f.value}>
                                2ª: {f.label}
                              </option>
                            ))}
                          </select>
                          <div className="flex h-9 items-center justify-end rounded-lg border border-border-subtle bg-surface-muted/60 px-2.5 text-xs font-bold tabular-nums text-ink">
                            {formatBRL(valorForma2Centavos)}
                          </div>
                        </div>
                        {!splitValido && (
                          <p className="text-[11px] font-semibold text-danger-ink">
                            A 1ª forma deve ficar entre R$ 0,01 e{" "}
                            {formatBRL(Math.max(0, valorPagoDisplayCentavos - 1))}.
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Gorjeta separada (B13) */}
                  <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas/55 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="gorjetaInput"
                        className="text-xs font-semibold uppercase tracking-wider text-ink-muted"
                      >
                        Gorjeta <span className="font-normal normal-case">(opcional)</span>
                      </label>
                      <span className="text-[10px] text-ink-muted">
                        Fora do faturamento e comissão
                      </span>
                    </div>
                    <div className="grid grid-cols-[1fr_130px] gap-2">
                      <input
                        id="gorjetaInput"
                        inputMode="decimal"
                        value={gorjetaInput}
                        onChange={(e) => setGorjetaInput(e.target.value)}
                        placeholder="0,00"
                        className="h-9 rounded-lg border border-border-subtle bg-input px-3 text-xs font-semibold tabular-nums focus:border-accent focus:outline-none"
                      />
                      <select
                        value={gorjetaForma}
                        onChange={(e) =>
                          setGorjetaForma(
                            e.target.value as
                              | "pix"
                              | "credito"
                              | "debito"
                              | "dinheiro"
                              | "outro"
                          )
                        }
                        aria-label="Forma da gorjeta"
                        className="h-9 rounded-lg border border-border-subtle bg-input px-2 text-xs text-ink"
                      >
                        <option value="pix">Pix</option>
                        <option value="credito">Crédito</option>
                        <option value="debito">Débito</option>
                        <option value="dinheiro">Dinheiro</option>
                        <option value="outro">Outro</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      Origem do cliente
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {ORIGENS_SELECIONAVEIS.map((o) => (
                        <button
                          key={o.value}
                          type="button"
                          onClick={() => setOrigemCliente(o.value)}
                          className={`h-9 rounded-lg border px-3 text-xs font-medium transition cursor-pointer ${
                            origemCliente === o.value
                              ? "border-accent bg-accent-soft text-accent-ink"
                              : "border-border-subtle bg-input text-ink-muted hover:text-ink"
                          }`}
                        >
                          {o.short}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Preview de comissão */}
                  <div className="flex items-center justify-between rounded-xl border border-border-subtle bg-surface-muted/40 px-3.5 py-2.5 text-xs">
                    <span className="text-ink-muted">Comissão prevista</span>
                    <span className="font-bold tabular-nums text-success-ink">
                      {formatBRL(comissaoTotal)}
                    </span>
                  </div>
                </div>
              )}

              {/* RESUMO QUANDO CONCLUÍDO */}
              {ag.status === "concluido" && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-success-border bg-success-bg p-4 space-y-2 text-xs">
                    {Number(ag.desconto ?? 0) > 0 || ag.motivo_ajuste ? (
                      <>
                        <div className="flex items-center justify-between gap-2 pb-1 border-b border-success-border/60">
                          <span className="inline-flex items-center gap-1 rounded-full border border-warning-border bg-warning-bg px-2 py-0.5 text-[10px] font-bold text-warning-ink">
                            <Tag className="h-3 w-3" />
                            {getMotivoAjusteLabel(ag.motivo_ajuste)}
                          </span>
                          <span className="tabular-nums text-success-ink/80">
                            Tabela: {formatBRL(Math.round(Number(ag.valor_tabela ?? 0) * 100) || (ag.preco_servico_centavos + ag.valor_extras_centavos))}
                          </span>
                        </div>
                        {Number(ag.desconto ?? 0) > 0 && (
                          <div className="flex justify-between">
                            <span className="text-success-ink/80">Desconto</span>
                            <span className="font-semibold tabular-nums text-warning-ink">
                              -{formatBRL(Math.round(Number(ag.desconto ?? 0) * 100))}
                            </span>
                          </div>
                        )}
                      </>
                    ) : null}
                    <div className="flex justify-between">
                      <span className="text-success-ink/80">Total recebido</span>
                      <span className="text-sm font-bold tabular-nums text-success-ink">
                        {formatBRL(ag.valor_total_centavos)}
                      </span>
                    </div>
                    {Number(ag.gorjeta ?? 0) > 0 && (
                      <div className="flex justify-between">
                        <span className="text-success-ink/80">
                          Gorjeta (separada · 100% barbeiro)
                        </span>
                        <span className="font-semibold tabular-nums text-ink">
                          +{formatBRL(Math.round(Number(ag.gorjeta ?? 0) * 100))}
                        </span>
                      </div>
                    )}
                    {detail?.pagamentos && detail.pagamentos.length > 1 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {detail.pagamentos.map((pg) => (
                          <span
                            key={pg.id}
                            className="rounded-md border border-success-border bg-surface px-2 py-0.5 text-[10px] font-semibold tabular-nums text-ink"
                          >
                            {getFormaPagamentoComandaLabel(pg.forma)}:{" "}
                            {formatBRL(Math.round(pg.valor * 100))}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-success-ink/80">
                        Comissão serviço ({formatPct(ag.comissao_servico_pct_snapshot)})
                      </span>
                      <span className="font-semibold tabular-nums text-success-ink">
                        {formatBRL(ag.comissao_servico_centavos ?? 0)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-success-ink/80">Comissão extras</span>
                      <span className="font-semibold tabular-nums text-success-ink">
                        {formatBRL(extrasComissaoTotal)}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-success-border pt-2">
                      <span className="font-semibold text-success-ink">
                        Total comissão
                      </span>
                      <span className="text-sm font-bold tabular-nums text-success-ink">
                        {formatBRL(comissaoTotal)}
                      </span>
                    </div>
                  </div>

                  {!editandoPagamento ? (
                    <div className="flex items-center justify-between rounded-xl border border-border-subtle bg-canvas/60 px-3.5 py-2.5 text-xs">
                      <span className="text-ink-muted">
                        <strong className="text-ink">
                          {getPagamentoLabel(ag.forma_pagamento)}
                        </strong>{" "}
                        · Origem:{" "}
                        <strong className="text-ink">
                          {getOrigemLabel(ag.origem_cliente)}
                        </strong>
                      </span>
                      {isDonoDetail && (
                        <button
                          type="button"
                          onClick={() => setEditandoPagamento(true)}
                          className="font-semibold text-accent-ink hover:underline cursor-pointer"
                        >
                          Alterar
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-xl border border-border-subtle bg-canvas/60 p-3.5">
                      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                        {FORMAS_PAGAMENTO.map((fp) => (
                          <button
                            key={fp.value}
                            type="button"
                            onClick={() => setFormaPagamento(fp.value)}
                            className={`h-9 rounded-lg border text-xs font-medium cursor-pointer ${
                              formaPagamento === fp.value
                                ? "border-accent bg-accent-soft text-accent-ink"
                                : "border-border-subtle bg-input text-ink-muted"
                            }`}
                          >
                            {fp.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {ORIGENS_SELECIONAVEIS.map((o) => (
                          <button
                            key={o.value}
                            type="button"
                            onClick={() => setOrigemCliente(o.value)}
                            className={`h-8 rounded-lg border px-2.5 text-xs font-medium cursor-pointer ${
                              origemCliente === o.value
                                ? "border-accent bg-accent-soft text-accent-ink"
                                : "border-border-subtle bg-input text-ink-muted"
                            }`}
                          >
                            {o.short}
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setEditandoPagamento(false)}
                          className="h-9 flex-1 rounded-lg border border-border-subtle text-xs text-ink cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleSalvarPagamento}
                          className="h-9 flex-1 rounded-lg bg-accent text-xs font-bold text-on-accent cursor-pointer"
                        >
                          Salvar ajuste
                        </button>
                      </div>
                    </div>
                  )}

                  {isDonoDetail ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setPinError(null);
                        setPinModal("reabrir");
                      }}
                      className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-border-subtle text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reabrir atendimento (exige PIN)
                    </button>
                  ) : (
                    <p className="rounded-xl border border-border-subtle bg-canvas/55 px-3 py-2 text-center text-[11px] text-ink-muted">
                      Comanda fechada — apenas o administrador pode reabrir ou corrigir.
                    </p>
                  )}
                </div>
              )}

              {/* RESUMO QUANDO FALTA OU CANCELADO */}
              {(ag.status === "falta" || ag.status === "cancelado") && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-danger-border bg-danger-bg p-4 text-xs text-danger-ink space-y-1">
                    <p className="font-semibold">
                      {ag.status === "falta"
                        ? "Cliente faltou (no-show)"
                        : `Cancelado por ${ag.cancelado_por ?? "—"}`}
                    </p>
                    <p className="tabular-nums">
                      Valor do serviço:{" "}
                      <strong>{formatBRL(ag.preco_servico_centavos)}</strong>
                    </p>
                    {ag.motivo_cancelamento && (
                      <p>Motivo: {ag.motivo_cancelamento}</p>
                    )}
                  </div>
                  {!confirmReabrir ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmReabrir(true)}
                      className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-input text-xs font-semibold text-ink hover:bg-surface-muted cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reabrir horário
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 rounded-xl border border-warning-border bg-warning-bg/70 p-2.5 text-xs">
                      <span className="flex-1 text-warning-ink font-medium">
                        Reabrir este horário?
                      </span>
                      <button
                        type="button"
                        onClick={() => setConfirmReabrir(false)}
                        className="h-8 rounded-lg border border-border-subtle bg-surface px-2.5 font-medium text-ink cursor-pointer"
                      >
                        Não
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleReabrir}
                        className="h-8 rounded-lg bg-warning-ink px-3 font-bold text-canvas disabled:opacity-60 cursor-pointer"
                      >
                        Confirmar
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* F3 — Notas da comanda (visível e editável para dono e barbeiro) */}
              <div className="space-y-2 rounded-2xl border border-border-subtle bg-canvas/55 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="obsComanda"
                    className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-muted"
                  >
                    <FileText className="h-3.5 w-3.5 text-accent" />
                    Notas da comanda
                    {calculoPreview.exigeMotivo && motivoAjuste === "outro" && (
                      <span className="text-danger-ink">*</span>
                    )}
                  </label>
                  <button
                    type="button"
                    disabled={savingNota}
                    onClick={handleSalvarNota}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-border-subtle bg-surface px-2.5 text-[11px] font-semibold text-ink hover:bg-surface-muted disabled:opacity-60 cursor-pointer"
                  >
                    {savingNota ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : notaSalva ? (
                      <Check className="h-3 w-3 text-success-ink" />
                    ) : null}
                    {notaSalva ? "Salva" : "Salvar nota"}
                  </button>
                </div>
                <textarea
                  id="obsComanda"
                  rows={2}
                  maxLength={500}
                  value={obsComanda}
                  onChange={(e) => {
                    setObsComanda(e.target.value);
                    setNotaSalva(false);
                    setError(null);
                  }}
                  placeholder="Pedidos especiais, voucher, modelo, observação do desconto..."
                  className="w-full rounded-xl border border-border-subtle bg-input px-3 py-2 text-xs text-ink placeholder:text-ink-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
                />
              </div>

              {/* Histórico (Auditoria) */}
              {eventos.length > 0 && (
                <div className="border-t border-border-subtle pt-3">
                  <button
                    type="button"
                    onClick={() => setShowHistorico((v) => !v)}
                    className="flex w-full items-center justify-between text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <History className="h-3.5 w-3.5" />
                      Histórico ({eventos.length})
                    </span>
                    {showHistorico ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>

                  {showHistorico && (
                    <div className="mt-2.5 space-y-1.5">
                      {eventos.map((ev) => (
                        <div
                          key={ev.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-1.5 text-[11px] text-ink-muted"
                        >
                          <span>
                            <strong className="text-ink">
                              {EVENTO_LABELS[ev.tipo] ?? ev.tipo}
                            </strong>{" "}
                            · {ev.ator_tipo}
                          </span>
                          <span className="font-mono tabular-nums shrink-0">
                            {formatTimeInTz(ev.created_at, timeZone)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Rodapé fixo para ações de fechamento (visível no mobile sem rolar) */}
        {ag && ag.status === "agendado" && (
          <div className="shrink-0 border-t border-border-subtle bg-surface px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
            {modoAcao === "normal" ? (
              <div className="space-y-2">
                {calculoPreview.erroValidacao ? (
                  <p className="text-center text-[11px] font-semibold text-warning-ink">
                    {calculoPreview.erroValidacao}
                  </p>
                ) : !formaPagamento ? (
                  <p className="text-center text-[11px] font-medium text-ink-muted">
                    Escolha acima em <strong className="text-ink">Recebido via</strong> para liberar o botão concluir.
                  </p>
                ) : null}
                <button
                  type="button"
                  disabled={busy || !podeConcluir}
                  onClick={handleConcluir}
                  className="btn-concluir flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent text-sm font-bold text-on-accent shadow-calm transition hover:bg-accent-hover disabled:cursor-not-allowed cursor-pointer"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  Concluir · {formatBRL(valorPagoDisplayCentavos)}
                </button>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    title="Marcar que o cliente faltou"
                    onClick={() => {
                      setMotivo("");
                      setModoAcao("falta");
                    }}
                    className="flex h-10 items-center justify-center gap-1 rounded-xl border border-danger-border bg-danger-bg px-2 text-xs font-semibold text-danger-ink hover:opacity-90 active:scale-[0.98] transition cursor-pointer"
                  >
                    <UserX className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Não veio</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setError(null);
                      setModoAcao("remarcar");
                    }}
                    className="flex h-10 items-center justify-center gap-1 rounded-xl border border-accent/40 bg-accent-soft px-2 text-xs font-semibold text-accent-ink hover:opacity-90 active:scale-[0.98] transition cursor-pointer"
                  >
                    <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Remarcar</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setMotivo("");
                      setModoAcao("cancelar");
                    }}
                    className="flex h-10 items-center justify-center gap-1 rounded-xl border border-border-subtle bg-input px-2 text-xs font-semibold text-ink-muted hover:text-ink active:scale-[0.98] transition cursor-pointer"
                  >
                    <CalendarX2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Cancelar</span>
                  </button>
                </div>
              </div>
            ) : modoAcao === "remarcar" ? (
              <div className="space-y-3 rounded-xl border border-accent/40 bg-accent-soft/45 p-3">
                <p className="text-xs font-bold text-ink">
                  Remarcar horário ({ag.duracao_min} min)
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label className="block text-[10px] font-semibold uppercase text-ink-muted">
                      Nova data
                    </label>
                    <DatePicker
                      size="sm"
                      value={remarcarData}
                      onChange={setRemarcarData}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[10px] font-semibold uppercase text-ink-muted">
                      Novo horário
                    </label>
                    <TimePicker
                      value={remarcarHora}
                      onChange={setRemarcarHora}
                      minuteStep={5}
                      className="h-9 w-full rounded-xl px-2.5 text-xs"
                    />
                  </div>
                </div>
                {isDonoDetail && barbeirosAtivos.length > 1 && (
                  <div className="space-y-1">
                    <label className="block text-[10px] font-semibold uppercase text-ink-muted">
                      Barbeiro
                    </label>
                    <Select
                      value={remarcarBarbeiroId}
                      onChange={setRemarcarBarbeiroId}
                      options={barbeirosAtivos.map((b) => ({
                        value: b.id,
                        label: b.apelido || b.nome,
                        dotColor: b.cor_agenda,
                      }))}
                    />
                  </div>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setModoAcao("normal")}
                    className="h-9 flex-1 rounded-lg border border-border-subtle bg-surface text-xs font-medium text-ink cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRemarcar}
                    className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-accent text-xs font-bold text-on-accent hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
                  >
                    {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Confirmar remarcação
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5 rounded-xl border border-danger-border bg-danger-bg/60 p-3">
                <p className="text-xs font-semibold text-danger-ink">
                  {modoAcao === "falta"
                    ? `Registrar falta (perda de ${formatBRL(ag.preco_servico_centavos)})?`
                    : "Confirmar cancelamento deste horário?"}
                </p>
                {modoAcao === "cancelar" && (
                  <div className="flex flex-wrap gap-1.5">
                    {MOTIVOS_CANCELAMENTO.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMotivo(motivo === m ? "" : m)}
                        className={`h-7 rounded-lg border px-2 text-[11px] font-medium cursor-pointer ${
                          motivo === m
                            ? "border-danger-ink bg-danger-bg text-danger-ink"
                            : "border-border-subtle bg-surface text-ink-muted"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                )}
                <input
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  placeholder={
                    modoAcao === "falta"
                      ? "Observação opcional (ex.: não atendeu)"
                      : "Motivo opcional"
                  }
                  className="h-9 w-full rounded-lg border border-border-subtle bg-surface px-3 text-xs focus:border-accent focus:outline-none"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setModoAcao("normal")}
                    className="h-9 flex-1 rounded-lg border border-border-subtle bg-surface text-xs font-medium text-ink cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={
                      modoAcao === "falta" ? handleFalta : handleCancelar
                    }
                    className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-danger-ink text-xs font-bold text-canvas disabled:opacity-60 cursor-pointer"
                  >
                    {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {modoAcao === "falta"
                      ? "Confirmar falta"
                      : "Sim, cancelar"}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      <ModalPinAdmin
        open={Boolean(pinModal)}
        titulo={
          pinModal === "reabrir"
            ? "Reabrir comanda fechada"
            : pinModal === "override_extra"
              ? "Ajustar comissão do item"
              : "Alterar pagamento da comanda"
        }
        descricao="Ação auditada. Informe o motivo e seu PIN individual de 4 dígitos."
        confirmLabel={
          pinModal === "reabrir"
            ? "Reabrir"
            : pinModal === "override_extra"
              ? "Aplicar ajuste"
              : "Confirmar ajuste"
        }
        busy={busy}
        error={pinError}
        bloqueadoAte={pinBloqueadoAte}
        onClose={() => {
          setPinModal(null);
          setPinError(null);
          setPinBloqueadoAte(null);
        }}
        onConfirm={handleConfirmPinAction}
      />
    </div>
  );
}
