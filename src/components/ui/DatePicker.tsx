"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";

interface DatePickerProps {
  /** Valor em formato YYYY-MM-DD */
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Formato compacto para barras de ferramenta */
  size?: "sm" | "md";
  placeholder?: string;
  className?: string;
}

const MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const MESES_CURTOS = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

const DIAS_CURTOS = ["D", "S", "T", "Q", "Q", "S", "S"];

function toDateStr(year: number, monthZeroBased: number, day: number): string {
  return `${year}-${String(monthZeroBased + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function getLocalTodayStr(): string {
  const now = new Date();
  return toDateStr(now.getFullYear(), now.getMonth(), now.getDate());
}

function parseYMD(value: string): { y: number; m: number; d: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match) {
    return {
      y: Number(match[1]),
      m: Number(match[2]) - 1,
      d: Number(match[3]),
    };
  }
  const now = new Date();
  return { y: now.getFullYear(), m: now.getMonth(), d: now.getDate() };
}

function formatDisplay(value: string): string {
  const { y, m, d } = parseYMD(value);
  return `${String(d).padStart(2, "0")} ${MESES_CURTOS[m]} ${y}`;
}

export function DatePicker({
  value,
  onChange,
  disabled = false,
  size = "md",
  placeholder,
  className = "",
}: DatePickerProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const parsedValue = parseYMD(value);
  const [viewYear, setViewYear] = useState(parsedValue.y);
  const [viewMonth, setViewMonth] = useState(parsedValue.m);

  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    openUp: boolean;
  } | null>(null);

  const todayStr = getLocalTodayStr();

  function openCalendar() {
    if (disabled) return;
    const p = parseYMD(value);
    setViewYear(p.y);
    setViewMonth(p.m);
    setOpen((v) => !v);
  }

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;

    function updatePosition() {
      const el = triggerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const popWidth = 280;
      const popHeight = 328;
      const openUp =
        window.innerHeight - rect.bottom < popHeight && rect.top > popHeight;
      const maxLeft = Math.max(8, window.innerWidth - popWidth - 8);
      setCoords({
        top: openUp ? rect.top - 6 : rect.bottom + 6,
        left: Math.min(Math.max(8, rect.left), maxLeft),
        openUp,
      });
    }

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }

    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const cells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const out: (number | null)[] = [];
    for (let i = 0; i < firstWeekday; i++) out.push(null);
    for (let d = 1; d <= daysInMonth; d++) out.push(d);
    return out;
  }, [viewYear, viewMonth]);

  function prevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function pickTomorrow() {
    const t = new Date();
    t.setDate(t.getDate() + 1);
    onChange(toDateStr(t.getFullYear(), t.getMonth(), t.getDate()));
    setOpen(false);
  }

  const sizeClass =
    size === "sm"
      ? "h-10 px-3 text-xs rounded-xl"
      : "h-11 w-full px-3.5 text-sm rounded-xl";

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={openCalendar}
        className={`inline-flex items-center justify-between gap-2.5 border bg-input font-medium tabular-nums text-ink transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${sizeClass} ${
          open
            ? "border-accent ring-2 ring-accent/20"
            : "border-border-subtle hover:border-accent/50"
        } ${className}`}
      >
        <span
          className={`truncate ${!value && placeholder ? "text-ink-muted font-normal" : ""}`}
        >
          {!value && placeholder ? placeholder : formatDisplay(value)}
        </span>
        <CalendarIcon
          className={`h-4 w-4 shrink-0 ${open ? "text-accent" : "text-ink-muted"}`}
        />
      </button>

      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popRef}
            role="dialog"
            aria-label="Selecionar data"
            style={{
              position: "fixed",
              top: coords.openUp ? undefined : coords.top,
              bottom: coords.openUp
                ? window.innerHeight - coords.top
                : undefined,
              left: coords.left,
              width: 280,
              zIndex: 80,
            }}
            className="animate-trimu-pop rounded-2xl border border-border-strong/70 bg-surface-elevated/95 p-3.5 backdrop-blur-md shadow-pop"
          >
            {/* Cabeçalho do mês */}
            <div className="mb-3 flex items-center justify-between">
              <button
                type="button"
                onClick={prevMonth}
                aria-label="Mês anterior"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-sm font-bold text-ink">
                {MESES[viewMonth]} {viewYear}
              </span>
              <button
                type="button"
                onClick={nextMonth}
                aria-label="Próximo mês"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Dias da semana */}
            <div className="mb-1.5 grid grid-cols-7 text-center">
              {DIAS_CURTOS.map((d, idx) => (
                <span
                  key={idx}
                  className="text-[11px] font-semibold text-ink-muted"
                >
                  {d}
                </span>
              ))}
            </div>

            {/* Grade do mês */}
            <div className="grid grid-cols-7 gap-1">
              {cells.map((day, idx) => {
                if (day === null) {
                  return <div key={`empty-${idx}`} className="h-8" />;
                }
                const str = toDateStr(viewYear, viewMonth, day);
                const isSelected = str === value;
                const isToday = str === todayStr;

                return (
                  <button
                    key={str}
                    type="button"
                    onClick={() => {
                      onChange(str);
                      setOpen(false);
                    }}
                    className={`relative flex h-8 items-center justify-center rounded-lg text-xs font-medium tabular-nums transition cursor-pointer ${
                      isSelected
                        ? "bg-accent font-bold text-on-accent"
                        : isToday
                          ? "border border-accent/50 bg-accent-soft/60 text-accent-ink font-semibold"
                          : "text-ink hover:bg-surface-muted"
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            {/* Atalhos rápidos */}
            <div className="mt-3 flex gap-2 border-t border-border-subtle pt-2.5">
              <button
                type="button"
                onClick={() => {
                  onChange(todayStr);
                  setOpen(false);
                }}
                className="h-8 flex-1 rounded-lg border border-border-subtle bg-canvas text-xs font-medium text-ink hover:bg-surface-muted cursor-pointer"
              >
                Hoje
              </button>
              <button
                type="button"
                onClick={pickTomorrow}
                className="h-8 flex-1 rounded-lg border border-border-subtle bg-canvas text-xs font-medium text-ink hover:bg-surface-muted cursor-pointer"
              >
                Amanhã
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
