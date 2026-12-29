"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Ban,
  CalendarX2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  Moon,
  Plus,
  Trash2,
  Utensils,
} from "lucide-react";
import {
  addDaysToDateStr,
  addMonthsToDateStr,
  applyExcecaoCalendario,
  formatDateLongPt,
  formatDateShortPt,
  formatMonthYearPt,
  formatTimeInTz,
  formatWeekdayShortPt,
  getDayOfWeekFromDateStr,
  getMinutesOfDayInTz,
  getMondayOfWeekStr,
  hhmmToMinutes,
  minutesToHHMM,
} from "@/lib/slots";
import { getInitials } from "@/lib/dates";
import { STATUS_META } from "@/lib/constants";
import { notifyNotificationsChanged } from "@/lib/notifications";
import { ModalEncaixe } from "@/components/agenda/ModalEncaixe";
import { ModalBloqueio } from "@/components/agenda/ModalBloqueio";
import { ModalCancelados } from "@/components/agenda/ModalCancelados";
import { CalendarMonthView } from "@/components/agenda/CalendarMonthView";
import { FechamentoSheet } from "@/components/fechamento/FechamentoSheet";
import { DatePicker } from "@/components/ui/DatePicker";
import type {
  AgendamentoItem,
  Barbeiro,
  BloqueioAgenda,
  ExcecaoCalendario,
  HorarioBarbearia,
  HorarioBarbeiro,
  Servico,
} from "@/types/database";

interface AgendaPayload {
  modo: "dia" | "semana" | "mes";
  dataRef: string;
  startDate: string;
  endDate: string;
  fusoHorario: string;
  intervaloGradeMin: number;
  barbeiros: Barbeiro[];
  servicos: Servico[];
  horariosLoja: HorarioBarbearia[];
  horariosBarbeiros: HorarioBarbeiro[];
  bloqueios: BloqueioAgenda[];
  excecoesCalendario?: ExcecaoCalendario[];
  agendamentos: AgendamentoItem[];
}

export function AgendaView({
  isDono,
  slugBarbearia,
  initialDate,
  initialOpenCancelados = false,
  initialAgendamentoId = null,
  timeZone,
}: {
  isDono: boolean;
  slugBarbearia: string;
  initialDate: string;
  initialOpenCancelados?: boolean;
  initialAgendamentoId?: string | null;
  timeZone: string;
}) {
  const [modo, setModo] = useState<"dia" | "semana" | "mes">("dia");
  const [dataRef, setDataRef] = useState(initialDate);
  const [barbeiroFiltro, setBarbeiroFiltro] = useState<string>("todos");
  const [mobileBarbeiroId, setMobileBarbeiroId] = useState<string>("");
  const [barberPage, setBarberPage] = useState<number>(1);

  const [payload, setPayload] = useState<AgendaPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modais / sheets
  const [encaixeOpen, setEncaixeOpen] = useState(false);
  const [encaixeDefaults, setEncaixeDefaults] = useState<{
    barbeiroId: string;
    data: string;
    hora: string;
  }>({ barbeiroId: "", data: initialDate, hora: "09:00" });

  const [bloqueioOpen, setBloqueioOpen] = useState(false);
  const [bloqueioPreset, setBloqueioPreset] = useState({
    motivo: "",
    horaInicio: "09:00",
    horaFim: "12:00",
  });
  const [canceladosOpen, setCanceladosOpen] = useState(initialOpenCancelados);
  const [selectedAg, setSelectedAg] = useState<AgendamentoItem | null>(null);
  const [openedAgId, setOpenedAgId] = useState<string | null>(
    initialAgendamentoId
  );

  const [refreshTick, setRefreshTick] = useState(0);
  const fetchAgenda = useCallback(() => {
    setRefreshTick((t) => t + 1);
    notifyNotificationsChanged();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const qs = new URLSearchParams({
      modo,
      data: dataRef,
      barbeiroId: barbeiroFiltro,
    });
    fetch(`/api/agenda?${qs.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Erro ao carregar agenda.");
        return json as AgendaPayload;
      })
      .then((json) => {
        setPayload(json);
        setError(null);
        if (json.barbeiros?.length > 0) {
          setMobileBarbeiroId((prev) =>
            json.barbeiros.some((b: Barbeiro) => b.id === prev)
              ? prev
              : json.barbeiros[0].id
          );
        }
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
  }, [modo, dataRef, barbeiroFiltro, refreshTick]);

  function stepDate(direction: -1 | 1) {
    if (modo === "mes") {
      setDataRef((prev) => addMonthsToDateStr(prev, direction));
      return;
    }
    const delta = modo === "semana" ? direction * 7 : direction;
    setDataRef((prev) => addDaysToDateStr(prev, delta, timeZone));
  }

  function openEncaixeAt(barbeiroId: string, data: string, hora: string) {
    setEncaixeDefaults({ barbeiroId, data, hora });
    setEncaixeOpen(true);
  }

  async function removeBloqueio(id: string) {
    try {
      const res = await fetch(`/api/agenda/bloqueios/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setError(json.error ?? "Não foi possível remover o bloqueio.");
        return;
      }
      setError(null);
      fetchAgenda();
    } catch {
      setError("Erro de conexão ao remover o bloqueio.");
    }
  }

  const barbeirosExibidos = useMemo(() => {
    if (!payload) return [];
    if (!isDono || barbeiroFiltro === "todos") return payload.barbeiros;
    return payload.barbeiros.filter((b) => b.id === barbeiroFiltro);
  }, [payload, isDono, barbeiroFiltro]);

  // Paginação desktop: no máximo 4 barbeiros lado a lado quando em "Todos"
  const BARBEIROS_POR_PAGINA = 4;
  const totalBarberPages = Math.max(
    1,
    Math.ceil(barbeirosExibidos.length / BARBEIROS_POR_PAGINA)
  );
  const currentBarberPage = Math.min(barberPage, totalBarberPages);
  const pageStartIdx = (currentBarberPage - 1) * BARBEIROS_POR_PAGINA;
  const barbeirosPaginaDesktop = barbeirosExibidos.slice(
    pageStartIdx,
    pageStartIdx + BARBEIROS_POR_PAGINA
  );
  const showDesktopPagination =
    barbeiroFiltro === "todos" && totalBarberPages > 1;

  const barbeiroMap = useMemo(() => {
    const m = new Map<string, Barbeiro>();
    for (const b of payload?.barbeiros ?? []) m.set(b.id, b);
    return m;
  }, [payload]);

  const contadores = useMemo(() => {
    const c = { agendado: 0, concluido: 0, falta: 0, cancelado: 0 };
    for (const a of payload?.agendamentos ?? []) {
      c[a.status] += 1;
    }
    return c;
  }, [payload]);

  const agendamentosCancelados = useMemo(
    () => (payload?.agendamentos ?? []).filter((a) => a.status === "cancelado"),
    [payload]
  );

  // Cancelados não ocupam espaço na grade principal
  const agendamentosAtivos = useMemo(
    () => (payload?.agendamentos ?? []).filter((a) => a.status !== "cancelado"),
    [payload]
  );

  // Slots de horário para a visão diária (respeitando exceções B7!)
  const dayMeta = useMemo(() => {
    if (!payload || modo !== "dia") return null;
    const dow = getDayOfWeekFromDateStr(dataRef);
    const lojaBase = payload.horariosLoja.find((h) => h.dia_semana === dow);
    const excecaoDia =
      (payload.excecoesCalendario ?? []).find((ex) => ex.data === dataRef) ??
      null;
    const loja = applyExcecaoCalendario(dataRef, lojaBase, excecaoDia);
    const isAbertoEspecial = excecaoDia?.tipo === "aberto_especial";
    const step = payload.intervaloGradeMin || 30;
    const startMin = hhmmToMinutes(loja?.hora_abertura) ?? 8 * 60;
    const endMin = hhmmToMinutes(loja?.hora_fechamento) ?? 20 * 60;

    const times: number[] = [];
    for (let m = startMin; m < endMin; m += step) {
      times.push(m);
    }

    return { dow, loja, excecaoDia, isAbertoEspecial, step, startMin, endMin, times };
  }, [payload, modo, dataRef]);

  // Dias da semana para a visão semanal
  const weekDays = useMemo(() => {
    if (modo !== "semana") return [];
    const monday = getMondayOfWeekStr(dataRef, timeZone);
    return Array.from({ length: 7 }, (_, i) => addDaysToDateStr(monday, i, timeZone));
  }, [modo, dataRef, timeZone]);

  function getCellState(barbeiroId: string, minuteOfDay: number) {
    if (!payload || !dayMeta) {
      return { tipo: "fechado" as const };
    }
    const { dow, loja, step } = dayMeta;
    const cellEnd = minuteOfDay + step;

    if (!loja?.aberto) {
      return { tipo: "fechado" as const, label: "Loja fechada" };
    }

    const esc = payload.horariosBarbeiros.find(
      (h) => h.barbeiro_id === barbeiroId && h.dia_semana === dow
    );
    if (!dayMeta.isAbertoEspecial && esc && !esc.trabalha) {
      return { tipo: "fechado" as const, label: "Folga" };
    }

    const bStart =
      !dayMeta.isAbertoEspecial && esc?.hora_inicio
        ? (hhmmToMinutes(esc.hora_inicio) ?? dayMeta.startMin)
        : dayMeta.startMin;
    const bEnd =
      !dayMeta.isAbertoEspecial && esc?.hora_fim
        ? (hhmmToMinutes(esc.hora_fim) ?? dayMeta.endMin)
        : dayMeta.endMin;
    if (minuteOfDay < bStart || minuteOfDay >= bEnd) {
      return { tipo: "fechado" as const, label: "Fora do turno" };
    }

    // Verifica apenas agendamentos ATIVOS (cancelados ficam no botão separado)
    const agsNoSlot = agendamentosAtivos.filter((a) => {
      if (a.barbeiro_id !== barbeiroId) return false;
      const aIni = getMinutesOfDayInTz(a.inicio, timeZone);
      const aFim = getMinutesOfDayInTz(a.fim, timeZone);
      return aIni < cellEnd && aFim > minuteOfDay;
    });

    const iniciandoAqui = agsNoSlot.filter((a) => {
      const aIni = getMinutesOfDayInTz(a.inicio, timeZone);
      return aIni >= minuteOfDay && aIni < cellEnd;
    });

    const ocupadoAtivo = agsNoSlot.some(
      (a) => a.status === "agendado" || a.status === "concluido"
    );

    // Pausas (Almoço / Janta)
    const matchesRange = (ini: string | null | undefined, fim: string | null | undefined) => {
      const s = hhmmToMinutes(ini);
      const e = hhmmToMinutes(fim);
      return s !== null && e !== null && minuteOfDay < e && cellEnd > s;
    };

    const isAlmoco = dayMeta.isAbertoEspecial
      ? false
      : esc
        ? matchesRange(esc.almoco_inicio, esc.almoco_fim)
        : matchesRange(loja.intervalo_inicio, loja.intervalo_fim);
    const isJanta = dayMeta.isAbertoEspecial
      ? false
      : esc
        ? matchesRange(esc.janta_inicio, esc.janta_fim)
        : matchesRange(loja.janta_inicio, loja.janta_fim);

    // Bloqueios manuais
    const bloqueio = payload.bloqueios.find((bl) => {
      if (bl.barbeiro_id !== null && bl.barbeiro_id !== barbeiroId) return false;
      const s = getMinutesOfDayInTz(bl.inicio, timeZone);
      const e = getMinutesOfDayInTz(bl.fim, timeZone);
      return minuteOfDay < e && cellEnd > s;
    });

    return {
      tipo: "aberto" as const,
      iniciandoAqui,
      ocupadoAtivo,
      isAlmoco,
      isJanta,
      bloqueio,
    };
  }

  function renderDayColumn(barb: Barbeiro) {
    if (!dayMeta) return null;

    // F1: detecta agendamentos ativos deste barbeiro que caem fora do expediente/grade
    const esc = payload?.horariosBarbeiros.find(
      (h) => h.barbeiro_id === barb.id && h.dia_semana === dayMeta.dow
    );
    const barbAgsDia = agendamentosAtivos
      .filter((a) => a.barbeiro_id === barb.id)
      .sort((a, b) => a.inicio.localeCompare(b.inicio));

    const foraDoExpediente = barbAgsDia.filter((ag) => {
      if (!dayMeta.loja?.aberto) return true;
      if (!dayMeta.isAbertoEspecial && esc && !esc.trabalha) return true;
      const bStart =
        !dayMeta.isAbertoEspecial && esc?.hora_inicio
          ? (hhmmToMinutes(esc.hora_inicio) ?? dayMeta.startMin)
          : dayMeta.startMin;
      const bEnd =
        !dayMeta.isAbertoEspecial && esc?.hora_fim
          ? (hhmmToMinutes(esc.hora_fim) ?? dayMeta.endMin)
          : dayMeta.endMin;
      const aIni = getMinutesOfDayInTz(ag.inicio, timeZone);
      // Fora do turno do barbeiro ou fora dos slots renderizados
      return aIni < bStart || aIni >= bEnd || aIni < dayMeta.startMin || aIni >= dayMeta.endMin;
    });

    const renderForaExpedienteList = () => {
      if (foraDoExpediente.length === 0) return null;
      return (
        <div className="space-y-1.5 rounded-xl border border-warning-border/80 bg-warning-bg/35 p-2.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-warning-ink">
            Fora do expediente ({foraDoExpediente.length})
          </p>
          {foraDoExpediente.map((ag) => {
            const meta = STATUS_META[ag.status];
            const ini = formatTimeInTz(ag.inicio, timeZone);
            return (
              <button
                key={ag.id}
                type="button"
                onClick={() => setSelectedAg(ag)}
                title={`${meta.label} · Fora do expediente — clique para ver detalhes`}
                className={`group flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition hover:brightness-110 cursor-pointer ${meta.cardClass}`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="w-11 shrink-0 font-mono text-xs font-bold tabular-nums opacity-95">
                    {ini}
                  </span>
                  <div className="min-w-0 leading-tight">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-semibold">
                        {ag.cliente?.nome ?? "Cliente"}
                      </p>
                      <span className="rounded border border-warning-border bg-warning-bg px-1.5 py-[1px] text-[9px] font-bold text-warning-ink">
                        Fora do expediente
                      </span>
                    </div>
                    <p className="truncate text-[11px] opacity-75">
                      {ag.servico_nome_snapshot}
                    </p>
                  </div>
                </div>
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${meta.dotColor}`}
                  aria-label={meta.label}
                />
              </button>
            );
          })}
        </div>
      );
    };

    if (!dayMeta.loja?.aberto) {
      return (
        <div className="space-y-2.5">
          {renderForaExpedienteList()}
          <div className="rounded-xl border border-dashed border-border-subtle bg-surface-muted/30 p-6 text-center text-sm text-ink-muted">
            {dayMeta.excecaoDia?.tipo === "fechado"
              ? `Fechado${dayMeta.excecaoDia.motivo ? ` · ${dayMeta.excecaoDia.motivo}` : " (exceção de calendário)"}`
              : "Barbearia fechada neste dia."}
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-1.5">
        {dayMeta.isAbertoEspecial && (
          <div className="rounded-lg border border-success-border bg-success-bg px-2.5 py-1.5 text-[11px] font-semibold text-success-ink">
            Abertura especial
            {dayMeta.excecaoDia?.motivo ? ` · ${dayMeta.excecaoDia.motivo}` : ""}
          </div>
        )}
        {renderForaExpedienteList()}
        {dayMeta.times.map((min) => {
          const hora = minutesToHHMM(min);
          const state = getCellState(barb.id, min);

          if (state.tipo === "fechado") {
            return (
              <div
                key={hora}
                className="bg-hatched flex min-h-11 items-center gap-3 rounded-xl border border-border-subtle/50 bg-surface-muted/25 px-3 text-xs text-ink-muted/65"
              >
                <span className="w-11 shrink-0 font-mono tabular-nums">{hora}</span>
                <span>{state.label}</span>
              </div>
            );
          }

          if (state.iniciandoAqui.length > 0) {
            return (
              <div key={hora} className="space-y-1.5">
                {state.iniciandoAqui.map((ag) => {
                  const meta = STATUS_META[ag.status];
                  const ini = formatTimeInTz(ag.inicio, timeZone);
                  return (
                    <button
                      key={ag.id}
                      type="button"
                      onClick={() => setSelectedAg(ag)}
                      title={`${meta.label} — clique para ver detalhes`}
                      className={`group flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition hover:brightness-110 cursor-pointer ${meta.cardClass}`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="w-11 shrink-0 font-mono text-xs font-bold tabular-nums opacity-95">
                          {ini}
                        </span>
                        <div className="min-w-0 leading-tight">
                          <p className="truncate text-sm font-semibold">
                            {ag.cliente?.nome ?? "Cliente"}
                          </p>
                          <p className="truncate text-[11px] opacity-75">
                            {ag.servico_nome_snapshot}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${meta.dotColor}`}
                        aria-label={meta.label}
                      />
                    </button>
                  );
                })}
              </div>
            );
          }

          if (state.ocupadoAtivo) {
            // Continuação de um atendimento que começou no slot anterior
            return null;
          }

          if (state.bloqueio) {
            return (
              <div
                key={hora}
                className="bg-hatched flex min-h-11 items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface-muted/55 px-3 py-2 text-xs text-ink-muted"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="w-11 shrink-0 font-mono tabular-nums">{hora}</span>
                  <Ban className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate font-medium">
                    {state.bloqueio.motivo}
                    {state.bloqueio.barbeiro_id === null ? " (loja)" : ""}
                  </span>
                </div>
                {(isDono || state.bloqueio.barbeiro_id === barb.id) && (
                  <button
                    type="button"
                    onClick={() => removeBloqueio(state.bloqueio!.id)}
                    title="Remover bloqueio"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg hover:bg-danger-bg hover:text-danger-ink cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          }

          if (state.isAlmoco) {
            return (
              <div
                key={hora}
                className="flex min-h-11 items-center gap-2.5 rounded-xl border border-lunch-border bg-lunch-bg px-3 text-xs text-lunch-ink"
              >
                <span className="w-11 shrink-0 font-mono tabular-nums">{hora}</span>
                <Utensils className="h-3.5 w-3.5 shrink-0" />
                <span className="font-medium">Almoço</span>
              </div>
            );
          }

          if (state.isJanta) {
            return (
              <div
                key={hora}
                className="flex min-h-11 items-center gap-2.5 rounded-xl border border-dinner-border bg-dinner-bg px-3 text-xs text-dinner-ink"
              >
                <span className="w-11 shrink-0 font-mono tabular-nums">{hora}</span>
                <Moon className="h-3.5 w-3.5 shrink-0" />
                <span className="font-medium">Janta</span>
              </div>
            );
          }

          return (
            <button
              key={hora}
              type="button"
              onClick={() => openEncaixeAt(barb.id, dataRef, hora)}
              className="group flex min-h-11 w-full items-center justify-between rounded-xl border border-dashed border-border-subtle bg-input/50 px-3 text-xs text-ink-muted transition hover:border-accent/60 hover:bg-accent-soft/40 hover:text-accent-ink cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <span className="w-11 shrink-0 font-mono tabular-nums">{hora}</span>
                <span>Livre</span>
              </span>
              <span className="inline-flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
                <Plus className="h-3.5 w-3.5" />
                Encaixe
              </span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Agenda</h1>
          <p className="mt-0.5 text-sm text-ink-muted">
            {modo === "dia"
              ? formatDateLongPt(dataRef, timeZone)
              : modo === "mes"
                ? formatMonthYearPt(dataRef, timeZone)
                : `Semana de ${formatDateShortPt(weekDays[0] ?? dataRef, timeZone)} a ${formatDateShortPt(weekDays[6] ?? dataRef, timeZone)}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/${slugBarbearia}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3.5 text-xs font-medium text-ink transition hover:bg-surface-muted"
          >
            <ExternalLink className="h-3.5 w-3.5 text-accent" />
            Link de agendamento
          </a>
          <button
            type="button"
            onClick={() => setCanceladosOpen(true)}
            className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-medium transition cursor-pointer ${
              contadores.cancelado > 0
                ? "border-danger-border bg-danger-bg text-danger-ink hover:opacity-90"
                : "border-border-subtle bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink"
            }`}
          >
            <CalendarX2 className="h-3.5 w-3.5" />
            Cancelados
            <span
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                contadores.cancelado > 0
                  ? "bg-canvas/50 text-danger-ink"
                  : "bg-surface-muted text-ink-muted"
              }`}
            >
              {contadores.cancelado}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              const now = new Date();
              const rawMin = now.getHours() * 60 + now.getMinutes();
              const roundedStart = Math.min(Math.ceil(rawMin / 15) * 15, 22 * 60);
              const startStr =
                roundedStart >= 6 * 60 ? minutesToHHMM(roundedStart) : "09:00";
              const endStr =
                roundedStart >= 6 * 60
                  ? minutesToHHMM(Math.min(roundedStart + 60, 23 * 60 + 45))
                  : "10:00";
              setBloqueioPreset({
                motivo: "",
                horaInicio: startStr,
                horaFim: endStr,
              });
              setBloqueioOpen(true);
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3.5 text-xs font-medium text-ink transition hover:bg-surface-muted cursor-pointer"
          >
            <Ban className="h-3.5 w-3.5 text-ink-muted" />
            Bloqueio de agenda
          </button>
          <button
            type="button"
            onClick={() =>
              openEncaixeAt(
                barbeirosExibidos[0]?.id ?? payload?.barbeiros[0]?.id ?? "",
                dataRef,
                "09:00"
              )
            }
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent px-4 text-sm font-bold text-on-accent shadow-calm transition hover:bg-accent-hover cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Encaixe
          </button>
        </div>
      </div>

      {/* Controles de data e visualização */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-surface p-3.5 shadow-calm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border border-border-subtle bg-input">
            <button
              type="button"
              onClick={() => stepDate(-1)}
              aria-label="Anterior"
              className="flex h-10 w-10 items-center justify-center rounded-l-xl text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setDataRef(initialDate)}
              className="h-10 border-x border-border-subtle px-3 text-xs font-semibold text-ink hover:bg-surface-muted cursor-pointer"
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() => stepDate(1)}
              aria-label="Próximo"
              className="flex h-10 w-10 items-center justify-center rounded-r-xl text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <DatePicker
            size="sm"
            value={dataRef}
            onChange={(val) => val && setDataRef(val)}
          />
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-border-subtle bg-input p-1">
          <button
            type="button"
            onClick={() => setModo("dia")}
            className={`h-8 flex-1 rounded-lg border px-3.5 text-xs font-semibold transition sm:flex-none cursor-pointer ${
              modo === "dia"
                ? "border-accent/35 bg-accent-soft text-accent-ink"
                : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            Dia
          </button>
          <button
            type="button"
            onClick={() => setModo("semana")}
            className={`h-8 flex-1 rounded-lg border px-3.5 text-xs font-semibold transition sm:flex-none cursor-pointer ${
              modo === "semana"
                ? "border-accent/35 bg-accent-soft text-accent-ink"
                : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            Semana
          </button>
          <button
            type="button"
            onClick={() => setModo("mes")}
            className={`h-8 flex-1 rounded-lg border px-3.5 text-xs font-semibold transition sm:flex-none cursor-pointer ${
              modo === "mes"
                ? "border-accent/35 bg-accent-soft text-accent-ink"
                : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            Calendário
          </button>
        </div>
      </div>

      {/* Filtro de barbeiros (somente dono) + legenda compacta */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {isDono && (payload?.barbeiros.length ?? 0) > 1 ? (
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => {
                setBarbeiroFiltro("todos");
                setBarberPage(1);
              }}
              className={`h-9 shrink-0 rounded-xl border px-3 text-xs font-medium transition cursor-pointer ${
                barbeiroFiltro === "todos"
                  ? "border-accent/50 bg-accent-soft text-accent-ink"
                  : "border-border-subtle bg-surface text-ink-muted hover:text-ink"
              }`}
            >
              Todos ({payload?.barbeiros.length ?? 0})
            </button>
            {payload?.barbeiros.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  setBarbeiroFiltro(b.id);
                  setMobileBarbeiroId(b.id);
                  setBarberPage(1);
                }}
                className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-xl border px-3 text-xs font-medium transition cursor-pointer ${
                  barbeiroFiltro === b.id
                    ? "border-accent/50 bg-accent-soft text-accent-ink"
                    : "border-border-subtle bg-surface text-ink-muted hover:text-ink"
                }`}
              >
                <span
                  className="barber-avatar h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: b.cor_agenda }}
                />
                {b.apelido || b.nome}
              </button>
            ))}
          </div>
        ) : (
          <div />
        )}

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-info-ink" />
            Agend. ({contadores.agendado})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-success-ink" />
            Concl. ({contadores.concluido})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-danger-ink" />
            Faltas ({contadores.falta})
          </span>
        </div>
      </div>

      {/* Estado de erro / carregamento */}
      {error && (
        <div className="rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-ink">
          {error}
        </div>
      )}

      {loading && !payload ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-border-subtle bg-surface py-16 text-sm text-ink-muted">
          <Loader2 className="h-5 w-5 animate-spin text-accent" />
          Carregando agenda...
        </div>
      ) : payload && payload.barbeiros.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border-subtle bg-surface p-8 text-center text-sm text-ink-muted">
          Nenhum barbeiro ativo encontrado para exibir na agenda.
        </div>
      ) : modo === "dia" && payload ? (
        <>
          {/* Seletor rápido de barbeiro no celular e tablet (1 por vez) */}
          {barbeirosExibidos.length > 1 && (
            <div className="flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
              {barbeirosExibidos.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setMobileBarbeiroId(b.id)}
                  className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition active:scale-95 cursor-pointer ${
                    mobileBarbeiroId === b.id
                      ? "border-accent bg-accent-soft text-accent-ink"
                      : "border-border-subtle bg-surface text-ink-muted"
                  }`}
                >
                  <span
                    className="barber-avatar h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: b.cor_agenda }}
                  />
                  {b.apelido || b.nome}
                </button>
              ))}
            </div>
          )}

          {/* Visão mobile e tablet (sempre 1 barbeiro por vez) */}
          <div className="lg:hidden">
            {(() => {
              const target =
                barbeirosExibidos.find((b) => b.id === mobileBarbeiroId) ??
                barbeirosExibidos[0];
              if (!target) return null;
              return (
                <div className="rounded-2xl border border-border-subtle bg-surface p-3.5 shadow-calm space-y-3">
                  <div className="flex items-center gap-2.5 border-b border-border-subtle pb-3">
                    <span
                      className="barber-avatar flex h-9 w-9 items-center justify-center rounded-xl text-xs font-bold text-white"
                      style={{ backgroundColor: target.cor_agenda }}
                    >
                      {getInitials(target.nome)}
                    </span>
                    <div>
                      <p className="text-sm font-bold text-ink">
                        {target.apelido || target.nome}
                      </p>
                      <p className="text-xs text-ink-muted">
                        Toque em um horário livre para encaixe
                      </p>
                    </div>
                  </div>
                  {renderDayColumn(target)}
                </div>
              );
            })()}
          </div>

          {/* Barra de paginação desktop (quando > 4 barbeiros em "Todos") */}
          {showDesktopPagination && (
            <div className="hidden items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-surface px-4 py-2.5 shadow-calm lg:flex">
              <p className="text-xs text-ink-muted tabular-nums">
                Exibindo{" "}
                <strong className="text-ink">
                  {pageStartIdx + 1}–
                  {Math.min(
                    pageStartIdx + BARBEIROS_POR_PAGINA,
                    barbeirosExibidos.length
                  )}
                </strong>{" "}
                de{" "}
                <strong className="text-ink">{barbeirosExibidos.length}</strong>{" "}
                barbeiros
              </p>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentBarberPage === 1}
                  onClick={() =>
                    setBarberPage((p) => Math.max(1, Math.min(p, totalBarberPages) - 1))
                  }
                  aria-label="Página anterior de barbeiros"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-input text-ink-muted transition hover:bg-surface-muted hover:text-ink disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                {Array.from({ length: totalBarberPages }, (_, idx) => {
                  const pageNum = idx + 1;
                  const active = pageNum === currentBarberPage;
                  return (
                    <button
                      key={pageNum}
                      type="button"
                      onClick={() => setBarberPage(pageNum)}
                      className={`h-8 rounded-lg border px-3 text-xs font-semibold tabular-nums transition cursor-pointer ${
                        active
                          ? "border-accent/50 bg-accent-soft text-accent-ink"
                          : "border-border-subtle bg-input text-ink-muted hover:bg-surface-muted hover:text-ink"
                      }`}
                    >
                      Página {pageNum}
                    </button>
                  );
                })}

                <button
                  type="button"
                  disabled={currentBarberPage === totalBarberPages}
                  onClick={() =>
                    setBarberPage((p) =>
                      Math.min(totalBarberPages, Math.max(1, p) + 1)
                    )
                  }
                  aria-label="Próxima página de barbeiros"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-border-subtle bg-input text-ink-muted transition hover:bg-surface-muted hover:text-ink disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* Visão desktop (máximo 4 colunas lado a lado) */}
          <div
            key={showDesktopPagination ? `p-${currentBarberPage}` : "all"}
            className={`animate-trimu-fade hidden gap-4 lg:grid ${
              barbeirosPaginaDesktop.length === 1
                ? "grid-cols-1"
                : barbeirosPaginaDesktop.length === 2
                  ? "grid-cols-2"
                  : barbeirosPaginaDesktop.length === 3
                    ? "grid-cols-3"
                    : "grid-cols-4"
            }`}
          >
            {barbeirosPaginaDesktop.map((b) => {
              const count = payload.agendamentos.filter(
                (a) => a.barbeiro_id === b.id && a.status !== "cancelado"
              ).length;
              return (
                <div
                  key={b.id}
                  className="rounded-2xl border border-border-subtle bg-surface p-3.5 shadow-calm space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-border-subtle pb-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="barber-avatar flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white"
                        style={{ backgroundColor: b.cor_agenda }}
                      >
                        {getInitials(b.nome)}
                      </span>
                      <p className="truncate text-sm font-bold text-ink">
                        {b.apelido || b.nome}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-lg bg-surface-muted px-2 py-0.5 text-[11px] font-semibold tabular-nums text-ink-muted">
                      {count}
                    </span>
                  </div>
                  {renderDayColumn(b)}
                </div>
              );
            })}
          </div>
        </>
      ) : modo === "mes" && payload ? (
        <CalendarMonthView
          dataRef={dataRef}
          todayStr={initialDate}
          timeZone={timeZone}
          agendamentosAtivos={agendamentosAtivos}
          bloqueios={payload.bloqueios}
          horariosLoja={payload.horariosLoja}
          barbeiroMap={barbeiroMap}
          onSelectAgendamento={(ag) => setSelectedAg(ag)}
          onOpenDay={(dayStr) => {
            setDataRef(dayStr);
            setModo("dia");
          }}
          onQuickEncaixe={(dayStr) =>
            openEncaixeAt(
              barbeirosExibidos[0]?.id ?? payload.barbeiros[0]?.id ?? "",
              dayStr,
              "09:00"
            )
          }
        />
      ) : (
        /* Visão semanal (7 dias) */
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
          {weekDays.map((dayStr) => {
            const isToday = dayStr === initialDate;
            const dayStart = dayStr;
            const dayAgs = agendamentosAtivos.filter((a) => {
              const localDate = new Intl.DateTimeFormat("en-CA", {
                timeZone,
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
              }).format(new Date(a.inicio));
              return localDate === dayStart;
            });

            return (
              <div
                key={dayStr}
                className={`rounded-2xl border bg-surface p-3 shadow-calm space-y-2.5 ${
                  isToday ? "border-accent" : "border-border-subtle"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setDataRef(dayStr);
                    setModo("dia");
                  }}
                  className="flex w-full items-center justify-between border-b border-border-subtle pb-2 text-left cursor-pointer"
                >
                  <div>
                    <p
                      className={`text-[11px] font-semibold uppercase ${
                        isToday ? "text-accent-ink" : "text-ink-muted"
                      }`}
                    >
                      {formatWeekdayShortPt(dayStr, timeZone)}
                    </p>
                    <p className="text-sm font-bold tabular-nums text-ink">
                      {formatDateShortPt(dayStr, timeZone)}
                    </p>
                  </div>
                  <span className="rounded-md bg-surface-muted px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-ink-muted">
                    {dayAgs.length}
                  </span>
                </button>

                {dayAgs.length === 0 ? (
                  <p className="py-4 text-center text-[11px] text-ink-muted/70">
                    Livre
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {dayAgs.map((ag) => {
                      const meta = STATUS_META[ag.status];
                      const barb = barbeiroMap.get(ag.barbeiro_id);
                      return (
                        <button
                          key={ag.id}
                          type="button"
                          onClick={() => setSelectedAg(ag)}
                          className={`w-full rounded-lg border px-2 py-1.5 text-left text-[11px] transition hover:brightness-110 cursor-pointer ${meta.cardClass}`}
                        >
                          <div className="flex items-center justify-between gap-1 font-semibold tabular-nums">
                            <span>{formatTimeInTz(ag.inicio, timeZone)}</span>
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: barb?.cor_agenda }}
                            />
                          </div>
                          <p className="truncate font-medium">
                            {ag.cliente?.nome ?? "Cliente"}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modais */}
      {encaixeOpen && (
        <ModalEncaixe
          key={`${encaixeDefaults.barbeiroId}-${encaixeDefaults.data}-${encaixeDefaults.hora}`}
          open={encaixeOpen}
          onClose={() => setEncaixeOpen(false)}
          onSaved={fetchAgenda}
          isDono={isDono}
          barbeiros={payload?.barbeiros ?? []}
          servicos={payload?.servicos ?? []}
          defaultBarbeiroId={encaixeDefaults.barbeiroId}
          defaultData={encaixeDefaults.data}
          defaultHora={encaixeDefaults.hora}
          horariosLoja={payload?.horariosLoja ?? []}
          horariosBarbeiros={payload?.horariosBarbeiros ?? []}
        />
      )}

      {bloqueioOpen && (
        <ModalBloqueio
          key={`${dataRef}-${barbeiroFiltro}-${bloqueioPreset.motivo}-${bloqueioPreset.horaInicio}`}
          open={bloqueioOpen}
          onClose={() => setBloqueioOpen(false)}
          onSaved={fetchAgenda}
          isDono={isDono}
          barbeiros={payload?.barbeiros ?? []}
          defaultData={dataRef}
          defaultBarbeiroId={
            isDono && barbeiroFiltro !== "todos" ? barbeiroFiltro : null
          }
          defaultMotivo={bloqueioPreset.motivo}
          defaultHoraInicio={bloqueioPreset.horaInicio}
          defaultHoraFim={bloqueioPreset.horaFim}
        />
      )}

      <FechamentoSheet
        key={selectedAg?.id ?? openedAgId ?? "closed"}
        agendamentoId={selectedAg?.id ?? openedAgId ?? null}
        barbeiroMap={barbeiroMap}
        timeZone={timeZone}
        onClose={() => {
          setSelectedAg(null);
          setOpenedAgId(null);
        }}
        onChanged={fetchAgenda}
      />

      <ModalCancelados
        open={canceladosOpen}
        onClose={() => setCanceladosOpen(false)}
        cancelados={agendamentosCancelados}
        barbeiroMap={barbeiroMap}
        timeZone={timeZone}
        periodoLabel={
          modo === "dia"
            ? formatDateLongPt(dataRef, timeZone)
            : modo === "mes"
              ? formatMonthYearPt(dataRef, timeZone)
              : `Semana de ${formatDateShortPt(weekDays[0] ?? dataRef, timeZone)} a ${formatDateShortPt(weekDays[6] ?? dataRef, timeZone)}`
        }
        onSelectAgendamento={(ag) => setSelectedAg(ag)}
      />
    </div>
  );
}
