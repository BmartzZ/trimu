"use client";

import { useMemo, useState } from "react";
import { ArrowRight, Ban, Plus } from "lucide-react";
import {
  formatDateLongPt,
  formatTimeInTz,
  getDayOfWeekFromDateStr,
  getMonthCalendarDays,
} from "@/lib/slots";
import { STATUS_META } from "@/lib/constants";
import type {
  AgendamentoItem,
  Barbeiro,
  BloqueioAgenda,
  HorarioBarbearia,
} from "@/types/database";

const WEEKDAYS_HEADER = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

export function CalendarMonthView({
  dataRef,
  todayStr,
  timeZone,
  agendamentosAtivos,
  bloqueios,
  horariosLoja,
  barbeiroMap,
  onSelectAgendamento,
  onOpenDay,
  onQuickEncaixe,
}: {
  dataRef: string;
  todayStr: string;
  timeZone: string;
  agendamentosAtivos: AgendamentoItem[];
  bloqueios: BloqueioAgenda[];
  horariosLoja: HorarioBarbearia[];
  barbeiroMap: Map<string, Barbeiro>;
  onSelectAgendamento: (ag: AgendamentoItem) => void;
  onOpenDay: (dateStr: string) => void;
  onQuickEncaixe: (dateStr: string) => void;
}) {
  const { monthPrefix, days } = useMemo(
    () => getMonthCalendarDays(dataRef, timeZone),
    [dataRef, timeZone]
  );

  const [selectedDay, setSelectedDay] = useState<string>(dataRef);

  const activeDay = selectedDay.startsWith(monthPrefix)
    ? selectedDay
    : todayStr.startsWith(monthPrefix)
      ? todayStr
      : `${monthPrefix}-01`;

  const localDateFmt = useMemo(
    () =>
      new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }),
    [timeZone]
  );

  const agsByDay = useMemo(() => {
    const map = new Map<string, AgendamentoItem[]>();
    for (const ag of agendamentosAtivos) {
      const key = localDateFmt.format(new Date(ag.inicio));
      const list = map.get(key);
      if (list) list.push(ag);
      else map.set(key, [ag]);
    }
    return map;
  }, [agendamentosAtivos, localDateFmt]);

  const bloqsByDay = useMemo(() => {
    const map = new Map<string, number>();
    for (const bl of bloqueios) {
      const key = localDateFmt.format(new Date(bl.inicio));
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [bloqueios, localDateFmt]);

  const lojaPorDiaSemana = useMemo(
    () => new Map(horariosLoja.map((h) => [h.dia_semana, h])),
    [horariosLoja]
  );

  const selectedDayAgs = agsByDay.get(activeDay) ?? [];

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-calm">
        {/* Cabeçalho dos dias da semana */}
        <div className="grid grid-cols-7 border-b border-border-subtle bg-canvas/70">
          {WEEKDAYS_HEADER.map((w) => (
            <div
              key={w}
              className="py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-ink-muted"
            >
              {w}
            </div>
          ))}
        </div>

        {/* Grade mensal */}
        <div className="grid grid-cols-7">
          {days.map((dayStr, idx) => {
            const isCurrentMonth = dayStr.startsWith(monthPrefix);
            const isToday = dayStr === todayStr;
            const isSelected = dayStr === activeDay;
            const dow = getDayOfWeekFromDateStr(dayStr);
            const lojaDia = lojaPorDiaSemana.get(dow);
            const fechado = lojaDia ? !lojaDia.aberto : false;
            const dayNum = Number(dayStr.slice(8, 10));
            const dayAgs = agsByDay.get(dayStr) ?? [];
            const bloqCount = bloqsByDay.get(dayStr) ?? 0;

            const borderRight = (idx + 1) % 7 !== 0 ? "border-r" : "";
            const borderBottom = idx < days.length - 7 ? "border-b" : "";

            return (
              <div
                key={dayStr}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedDay(dayStr)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedDay(dayStr);
                  }
                }}
                onDoubleClick={() => onOpenDay(dayStr)}
                className={`group flex min-h-14 flex-col p-1.5 text-left transition outline-none cursor-pointer sm:min-h-28 sm:p-2 ${borderRight} ${borderBottom} border-border-subtle/70 ${
                  isSelected
                    ? "bg-accent-soft/45 ring-1 ring-inset ring-accent/50"
                    : !isCurrentMonth
                      ? "bg-canvas/40 opacity-45 hover:opacity-80"
                      : fechado
                        ? "bg-hatched bg-surface-muted/25 hover:bg-surface-muted/45"
                        : "hover:bg-surface-muted/35"
                }`}
              >
                {/* Topo da célula: número do dia + contador */}
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums transition sm:h-7 sm:w-7 ${
                      isToday
                        ? "bg-accent text-on-accent font-bold"
                        : isSelected
                          ? "bg-solid text-on-solid"
                          : isCurrentMonth
                            ? "text-ink"
                            : "text-ink-muted"
                    }`}
                  >
                    {dayNum}
                  </span>

                  <div className="hidden items-center gap-1 sm:flex">
                    {bloqCount > 0 && (
                      <Ban
                        className="h-3 w-3 text-ink-muted/70"
                        aria-label={`${bloqCount} bloqueio(s)`}
                      />
                    )}
                    {dayAgs.length > 0 && (
                      <span className="rounded bg-surface-muted px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-ink-muted">
                        {dayAgs.length}
                      </span>
                    )}
                  </div>
                </div>

                {/* Desktop: chips compactos de agendamento */}
                <div className="mt-1.5 hidden flex-1 space-y-1 sm:block">
                  {fechado && dayAgs.length === 0 && (
                    <span className="block pt-1 text-[10px] font-medium text-ink-muted/60">
                      Fechada
                    </span>
                  )}

                  {dayAgs.slice(0, 3).map((ag) => {
                    const meta = STATUS_META[ag.status];
                    const barb = barbeiroMap.get(ag.barbeiro_id);
                    return (
                      <button
                        key={ag.id}
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setSelectedDay(dayStr);
                          onSelectAgendamento(ag);
                        }}
                        className={`relative z-10 flex w-full items-center gap-1 truncate rounded-md border px-1.5 py-0.5 text-left text-[10px] font-medium transition hover:brightness-110 cursor-pointer ${meta.cardClass}`}
                      >
                        <span
                          className="barber-avatar h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: barb?.cor_agenda }}
                        />
                        <span className="font-mono font-bold tabular-nums">
                          {formatTimeInTz(ag.inicio, timeZone)}
                        </span>
                        <span className="truncate">
                          {ag.cliente?.nome ?? "Cliente"}
                        </span>
                      </button>
                    );
                  })}

                  {dayAgs.length > 3 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenDay(dayStr);
                      }}
                      className="block w-full rounded px-1 py-0.5 text-left text-[10px] font-semibold text-accent-ink hover:bg-accent-soft cursor-pointer"
                    >
                      +{dayAgs.length - 3} mais
                    </button>
                  )}
                </div>

                {/* Mobile: pontinhos coloridos estilo iPhone Calendar */}
                <div className="mt-1 flex flex-wrap items-center justify-center gap-0.5 sm:hidden">
                  {dayAgs.slice(0, 4).map((ag) => (
                    <span
                      key={ag.id}
                      className={`h-1.5 w-1.5 rounded-full ${STATUS_META[ag.status].dotColor}`}
                    />
                  ))}
                  {dayAgs.length > 4 && (
                    <span className="text-[9px] font-bold leading-none text-accent-ink">
                      +
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Painel do dia selecionado (excelente no celular e prático no desktop) */}
      <div className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-calm sm:p-5 space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-bold text-ink">
              {formatDateLongPt(activeDay, timeZone)}
            </p>
            <p className="text-xs text-ink-muted">
              {selectedDayAgs.length === 0
                ? "Nenhum agendamento ativo neste dia"
                : `${selectedDayAgs.length} ${
                    selectedDayAgs.length === 1
                      ? "agendamento ativo"
                      : "agendamentos ativos"
                  }`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onQuickEncaixe(activeDay)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border-subtle bg-input px-3 text-xs font-semibold text-ink hover:border-accent/50 hover:text-accent-ink cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Encaixe
            </button>
            <button
              type="button"
              onClick={() => onOpenDay(activeDay)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-solid px-3 text-xs font-semibold text-on-solid hover:bg-solid-hover cursor-pointer"
            >
              Ver grade do dia
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {selectedDayAgs.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {selectedDayAgs.map((ag) => {
              const meta = STATUS_META[ag.status];
              const barb = barbeiroMap.get(ag.barbeiro_id);
              return (
                <button
                  key={ag.id}
                  type="button"
                  onClick={() => onSelectAgendamento(ag)}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition hover:brightness-110 cursor-pointer ${meta.cardClass}`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="font-mono text-xs font-bold tabular-nums">
                      {formatTimeInTz(ag.inicio, timeZone)}
                    </span>
                    <div className="min-w-0 leading-tight">
                      <p className="truncate text-sm font-semibold">
                        {ag.cliente?.nome ?? "Cliente"}
                      </p>
                      <p className="truncate text-[11px] opacity-75">
                        {barb?.apelido || barb?.nome || "—"} ·{" "}
                        {ag.servico_nome_snapshot}
                      </p>
                    </div>
                  </div>
                  <span
                    className="barber-avatar h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: barb?.cor_agenda }}
                  />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
