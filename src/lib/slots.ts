import { TZDate } from "@date-fns/tz";
import { addDays, format } from "date-fns";
import { ptBR } from "date-fns/locale";
import type {
  ExcecaoCalendario,
  HorarioBarbearia,
  HorarioBarbeiro,
  StatusAgendamento,
} from "@/types/database";

export interface TimeIntervalMs {
  start: number;
  end: number;
}

export interface BreakIntervalMs extends TimeIntervalMs {
  label: "Almoço" | "Janta";
}

export interface SlotOption {
  hora: string;
  inicioIso: string;
  fimIso: string;
  barbeiroIds: string[];
}

export function getTodayDateStr(timeZone: string): string {
  const nowTz = new TZDate(Date.now(), timeZone);
  return format(nowTz, "yyyy-MM-dd");
}

export function addDaysToDateStr(dateStr: string, days: number, timeZone: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new TZDate(y, m - 1, d, 12, 0, 0, timeZone);
  return format(addDays(dt, days), "yyyy-MM-dd");
}

export function getDayOfWeekFromDateStr(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
}

export function getMondayOfWeekStr(dateStr: string, timeZone: string): string {
  const dow = getDayOfWeekFromDateStr(dateStr);
  const diff = dow === 0 ? -6 : 1 - dow;
  return addDaysToDateStr(dateStr, diff, timeZone);
}

export function localDateTimeToUtcDate(
  dateStr: string,
  hhmm: string,
  timeZone: string
): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = hhmm.slice(0, 5).split(":").map(Number);
  const tzDate = new TZDate(y, m - 1, d, hh, mm, 0, timeZone);
  return new Date(tzDate.getTime());
}

export function getUtcRangeForLocalDate(
  dateStr: string,
  timeZone: string
): { startIso: string; endIso: string } {
  const start = localDateTimeToUtcDate(dateStr, "00:00", timeZone);
  const nextDate = addDaysToDateStr(dateStr, 1, timeZone);
  const end = localDateTimeToUtcDate(nextDate, "00:00", timeZone);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

export function formatTimeInTz(iso: string, timeZone: string): string {
  const tzDate = new TZDate(new Date(iso).getTime(), timeZone);
  return format(tzDate, "HH:mm");
}

export function formatDateLongPt(dateStr: string, timeZone: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new TZDate(y, m - 1, d, 12, 0, 0, timeZone);
  const formatted = format(dt, "EEEE, d 'de' MMMM", { locale: ptBR });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatDateShortPt(dateStr: string, timeZone: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new TZDate(y, m - 1, d, 12, 0, 0, timeZone);
  return format(dt, "d MMM", { locale: ptBR });
}

export function formatWeekdayShortPt(dateStr: string, timeZone: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new TZDate(y, m - 1, d, 12, 0, 0, timeZone);
  return format(dt, "EEE", { locale: ptBR }).replace(".", "");
}

export function formatMonthYearPt(dateStr: string, timeZone: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new TZDate(y, m - 1, d, 12, 0, 0, timeZone);
  const formatted = format(dt, "MMMM 'de' yyyy", { locale: ptBR });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function addMonthsToDateStr(dateStr: string, months: number): string {
  const [y, m] = dateStr.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1 + months, 1, 12, 0, 0));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

/**
 * Retorna a grade mensal completa (sempre começando na Segunda e terminando no Domingo).
 */
export function getMonthCalendarDays(
  dateStr: string,
  timeZone: string
): { monthPrefix: string; days: string[] } {
  const [y, m] = dateStr.split("-").map(Number);
  const monthPrefix = `${y}-${String(m).padStart(2, "0")}`;
  const firstOfMonth = `${monthPrefix}-01`;
  const lastDayNum = new Date(Date.UTC(y, m, 0, 12, 0, 0)).getUTCDate();
  const lastOfMonth = `${monthPrefix}-${String(lastDayNum).padStart(2, "0")}`;

  const gridStart = getMondayOfWeekStr(firstOfMonth, timeZone);
  const lastDow = getDayOfWeekFromDateStr(lastOfMonth);
  const padEnd = lastDow === 0 ? 0 : 7 - lastDow;
  const gridEnd = addDaysToDateStr(lastOfMonth, padEnd, timeZone);

  const days: string[] = [];
  let cursor = gridStart;
  while (cursor <= gridEnd && days.length < 42) {
    days.push(cursor);
    cursor = addDaysToDateStr(cursor, 1, timeZone);
  }
  return { monthPrefix, days };
}

export function getMinutesOfDayInTz(iso: string, timeZone: string): number {
  const tzDate = new TZDate(new Date(iso).getTime(), timeZone);
  return tzDate.getHours() * 60 + tzDate.getMinutes();
}

export function hhmmToMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const parts = hhmm.slice(0, 5).split(":").map(Number);
  if (parts.length !== 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) {
    return null;
  }
  return parts[0] * 60 + parts[1];
}

export function minutesToHHMM(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function subtractIntervals(
  base: TimeIntervalMs[],
  sub: TimeIntervalMs[]
): TimeIntervalMs[] {
  let result = base.filter((i) => i.end > i.start);
  for (const cut of sub) {
    if (cut.end <= cut.start) continue;
    const next: TimeIntervalMs[] = [];
    for (const seg of result) {
      if (cut.end <= seg.start || cut.start >= seg.end) {
        next.push(seg);
      } else {
        if (cut.start > seg.start) {
          next.push({ start: seg.start, end: cut.start });
        }
        if (cut.end < seg.end) {
          next.push({ start: cut.end, end: seg.end });
        }
      }
    }
    result = next;
  }
  return result.sort((a, b) => a.start - b.start);
}

/**
 * Aplica uma exceção de calendário (feriado fechado ou abertura especial — B7)
 * sobre o horário padrão do dia da semana da barbearia.
 */
export function applyExcecaoCalendario(
  dateStr: string,
  horarioLoja: HorarioBarbearia | undefined,
  excecao: ExcecaoCalendario | null | undefined
): HorarioBarbearia | undefined {
  if (!excecao || excecao.data !== dateStr) return horarioLoja;

  if (excecao.tipo === "fechado") {
    return horarioLoja
      ? { ...horarioLoja, aberto: false }
      : {
          id: `exc-${excecao.id}`,
          barbearia_id: excecao.barbearia_id,
          dia_semana: getDayOfWeekFromDateStr(dateStr),
          aberto: false,
          hora_abertura: null,
          hora_fechamento: null,
          intervalo_inicio: null,
          intervalo_fim: null,
          janta_inicio: null,
          janta_fim: null,
        };
  }

  // abertura especial (ex.: domingo aberto por exceção)
  if (excecao.hora_inicio && excecao.hora_fim) {
    return {
      id: horarioLoja?.id ?? `exc-${excecao.id}`,
      barbearia_id: excecao.barbearia_id,
      dia_semana: getDayOfWeekFromDateStr(dateStr),
      aberto: true,
      hora_abertura: excecao.hora_inicio,
      hora_fechamento: excecao.hora_fim,
      intervalo_inicio: null,
      intervalo_fim: null,
      janta_inicio: null,
      janta_fim: null,
    };
  }

  return horarioLoja;
}

/**
 * Calcula as janelas úteis de um barbeiro em um dia específico (interseção loja ∩ barbeiro
 * menos almoço, janta e bloqueios), respeitando exceções de calendário (B7).
 */
export function computeWorkWindows(params: {
  dateStr: string;
  timeZone: string;
  horarioLoja: HorarioBarbearia | undefined;
  horarioBarbeiro: HorarioBarbeiro | undefined;
  bloqueios: { inicio: string; fim: string }[];
  excecao?: ExcecaoCalendario | null;
}): { windows: TimeIntervalMs[]; breaks: BreakIntervalMs[] } {
  const { dateStr, timeZone, horarioBarbeiro, bloqueios, excecao } = params;
  const horarioLoja = applyExcecaoCalendario(dateStr, params.horarioLoja, excecao);
  const isAbertoEspecial = excecao?.tipo === "aberto_especial" && excecao.data === dateStr;

  if (!horarioLoja?.aberto || !horarioLoja.hora_abertura || !horarioLoja.hora_fechamento) {
    return { windows: [], breaks: [] };
  }

  if (
    !isAbertoEspecial &&
    horarioBarbeiro &&
    (!horarioBarbeiro.trabalha || !horarioBarbeiro.hora_inicio || !horarioBarbeiro.hora_fim)
  ) {
    return { windows: [], breaks: [] };
  }

  const lojaStart = localDateTimeToUtcDate(dateStr, horarioLoja.hora_abertura, timeZone).getTime();
  const lojaEnd = localDateTimeToUtcDate(dateStr, horarioLoja.hora_fechamento, timeZone).getTime();

  const barbStart = !isAbertoEspecial && horarioBarbeiro?.hora_inicio
    ? localDateTimeToUtcDate(dateStr, horarioBarbeiro.hora_inicio, timeZone).getTime()
    : lojaStart;
  const barbEnd = !isAbertoEspecial && horarioBarbeiro?.hora_fim
    ? localDateTimeToUtcDate(dateStr, horarioBarbeiro.hora_fim, timeZone).getTime()
    : lojaEnd;

  const effStart = Math.max(lojaStart, barbStart);
  const effEnd = Math.min(lojaEnd, barbEnd);
  if (effEnd <= effStart) {
    return { windows: [], breaks: [] };
  }

  const breaks: BreakIntervalMs[] = [];
  const pushBreak = (
    ini: string | null | undefined,
    fim: string | null | undefined,
    label: "Almoço" | "Janta"
  ) => {
    if (!ini || !fim) return;
    const s = localDateTimeToUtcDate(dateStr, ini, timeZone).getTime();
    const e = localDateTimeToUtcDate(dateStr, fim, timeZone).getTime();
    if (e > s) breaks.push({ start: s, end: e, label });
  };

  if (!isAbertoEspecial) {
    if (horarioBarbeiro) {
      // Quando o barbeiro possui escala própria, prevalece o almoço/janta individual dele
      // (permite mudar o horário ou desligar a pausa mesmo se a loja tiver um padrão diferente).
      pushBreak(horarioBarbeiro.almoco_inicio, horarioBarbeiro.almoco_fim, "Almoço");
      pushBreak(horarioBarbeiro.janta_inicio, horarioBarbeiro.janta_fim, "Janta");
    } else {
      pushBreak(horarioLoja.intervalo_inicio, horarioLoja.intervalo_fim, "Almoço");
      pushBreak(horarioLoja.janta_inicio, horarioLoja.janta_fim, "Janta");
    }
  }

  const blocksMs: TimeIntervalMs[] = bloqueios.map((b) => ({
    start: new Date(b.inicio).getTime(),
    end: new Date(b.fim).getTime(),
  }));

  const windows = subtractIntervals(
    [{ start: effStart, end: effEnd }],
    [...breaks, ...blocksMs]
  );

  return { windows, breaks };
}

/**
 * Gera horários livres para um barbeiro em um dia respeitando duração do serviço,
 * antecedência mínima e agendamentos ativos ('agendado' / 'concluido').
 */
export function computeAvailableSlotsForBarber(params: {
  dateStr: string;
  timeZone: string;
  intervaloGradeMin: number;
  duracaoServicoMin: number;
  antecedenciaMinimaMin: number;
  enforceMinLeadTime: boolean;
  windows: TimeIntervalMs[];
  agendamentos: { inicio: string; fim: string; status: StatusAgendamento }[];
}): { hora: string; inicioIso: string; fimIso: string }[] {
  const {
    timeZone,
    intervaloGradeMin,
    duracaoServicoMin,
    antecedenciaMinimaMin,
    enforceMinLeadTime,
    windows,
    agendamentos,
  } = params;

  const ocupados: TimeIntervalMs[] = agendamentos
    .filter((a) => a.status === "agendado" || a.status === "concluido")
    .map((a) => ({
      start: new Date(a.inicio).getTime(),
      end: new Date(a.fim).getTime(),
    }));

  const minAllowedStart = enforceMinLeadTime
    ? Date.now() + antecedenciaMinimaMin * 60_000
    : -Infinity;

  const stepMs = intervaloGradeMin * 60_000;
  const durationMs = duracaoServicoMin * 60_000;
  const slots: { hora: string; inicioIso: string; fimIso: string }[] = [];

  for (const w of windows) {
    let cursor = w.start;
    // Alinha o cursor ao início da janela sem ultrapassar o limite
    while (cursor + durationMs <= w.end) {
      const slotEnd = cursor + durationMs;
      const overlaps = ocupados.some((o) => cursor < o.end && slotEnd > o.start);
      if (!overlaps && cursor >= minAllowedStart) {
        const inicioIso = new Date(cursor).toISOString();
        slots.push({
          hora: formatTimeInTz(inicioIso, timeZone),
          inicioIso,
          fimIso: new Date(slotEnd).toISOString(),
        });
      }
      cursor += stepMs;
    }
  }

  return slots;
}
