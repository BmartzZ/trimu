"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Clock } from "lucide-react";

interface TimePickerProps {
  /** Valor em formato HH:MM */
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Tamanho compacto p/ pausas de almoço/janta */
  size?: "sm" | "md";
  /** Intervalo dos minutos no seletor rápido (padrão 5 min) */
  minuteStep?: 5 | 10 | 15 | 30;
  /** Estilo visual sutil para combinar com cards de almoço/janta */
  variant?: "default" | "lunch" | "dinner";
  className?: string;
}

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function maskTimeInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

/**
 * Seletor híbrido (F4): permite digitar HH:MM diretamente com máscara e validação
 * OU clicar no ícone de relógio para escolher nos dropdowns/atalhos.
 */
export function TimePicker({
  value,
  onChange,
  disabled = false,
  size = "md",
  minuteStep = 5,
  variant = "default",
  className = "",
}: TimePickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const hourListRef = useRef<HTMLDivElement>(null);
  const minListRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    openUp: boolean;
  } | null>(null);

  const safeVal = TIME_RE.test(value) ? value : "09:00";
  const [selH, selM] = safeVal.split(":");
  const displayVal = draft !== null ? draft : safeVal;

  const minutes = Array.from(
    { length: Math.floor(60 / minuteStep) },
    (_, i) => String(i * minuteStep).padStart(2, "0")
  );
  if (!minutes.includes(selM)) {
    minutes.push(selM);
    minutes.sort();
  }

  useLayoutEffect(() => {
    if (!open || !containerRef.current) return;

    function updatePosition() {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const popWidth = 178;
      const popHeight = 256;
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
    const raf = requestAnimationFrame(() => {
      hourListRef.current
        ?.querySelector('[data-active="true"]')
        ?.scrollIntoView({ block: "center" });
      minListRef.current
        ?.querySelector('[data-active="true"]')
        ?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        containerRef.current?.contains(target) ||
        popRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }

    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        inputRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  function handleTypedChange(raw: string) {
    const masked = maskTimeInput(raw);
    setDraft(masked);
    if (TIME_RE.test(masked)) {
      setInvalid(false);
      onChange(masked);
    } else if (masked.length === 5) {
      setInvalid(true);
    } else {
      setInvalid(false);
    }
  }

  function commitTyped() {
    if (draft === null) return;
    const digits = draft.replace(/\D/g, "");
    if (TIME_RE.test(draft)) {
      onChange(draft);
      setInvalid(false);
      setDraft(null);
      return;
    }
    // Completa formatos curtos tipo "9" -> "09:00", "14" -> "14:00", "930" -> "09:30"
    if (digits.length === 1 || digits.length === 2) {
      const hh = digits.padStart(2, "0");
      const candidate = `${hh}:00`;
      if (TIME_RE.test(candidate)) {
        onChange(candidate);
        setInvalid(false);
        setDraft(null);
        return;
      }
    } else if (digits.length === 3) {
      const candidate = `0${digits[0]}:${digits.slice(1)}`;
      if (TIME_RE.test(candidate)) {
        onChange(candidate);
        setInvalid(false);
        setDraft(null);
        return;
      }
    }
    setInvalid(false);
    setDraft(null);
  }

  const variantClass =
    variant === "lunch"
      ? "border-lunch-border bg-surface-elevated text-ink focus-within:border-lunch-ink/70"
      : variant === "dinner"
        ? "border-dinner-border bg-surface-elevated text-ink focus-within:border-dinner-ink/70"
        : "border-border-subtle bg-input text-ink focus-within:border-accent";

  const sizeClass =
    size === "sm"
      ? "h-8 min-w-[78px] rounded-md px-2 text-xs"
      : "h-10 min-w-[96px] rounded-lg px-2.5 text-sm";

  return (
    <>
      <div
        ref={containerRef}
        className={`inline-flex items-center justify-between gap-1 border font-medium tabular-nums transition focus-within:ring-2 focus-within:ring-accent/20 ${sizeClass} ${
          invalid ? "border-danger-ink" : variantClass
        } ${open ? "border-accent ring-2 ring-accent/20" : ""} ${
          disabled ? "cursor-not-allowed opacity-60" : ""
        } ${className}`}
      >
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          disabled={disabled}
          value={displayVal}
          maxLength={5}
          placeholder="HH:MM"
          aria-label="Horário (digite HH:MM)"
          onChange={(e) => handleTypedChange(e.target.value)}
          onBlur={commitTyped}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              commitTyped();
            } else if (e.key === "ArrowDown" && !open) {
              setOpen(true);
            }
          }}
          className="w-full min-w-0 bg-transparent text-left font-medium tabular-nums text-ink focus:outline-none disabled:cursor-not-allowed"
        />
        <button
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label="Abrir seletor de horários"
          onClick={() => !disabled && setOpen((v) => !v)}
          className="flex shrink-0 items-center justify-center rounded p-0.5 text-ink-muted hover:text-accent cursor-pointer disabled:cursor-not-allowed"
        >
          <Clock
            className={`${size === "sm" ? "h-3 w-3" : "h-3.5 w-3.5"} ${
              open ? "text-accent" : ""
            }`}
          />
        </button>
      </div>

      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popRef}
            role="dialog"
            aria-label="Selecionar horário"
            style={{
              position: "fixed",
              top: coords.openUp ? undefined : coords.top,
              bottom: coords.openUp
                ? window.innerHeight - coords.top
                : undefined,
              left: coords.left,
              width: 178,
              zIndex: 80,
            }}
            className="animate-trimu-pop overflow-hidden rounded-2xl border border-border-strong/70 bg-surface-elevated/95 backdrop-blur-md shadow-pop"
          >
            <div className="grid grid-cols-2 border-b border-border-subtle bg-canvas/60 text-center text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
              <span className="py-1.5 border-r border-border-subtle">Hora</span>
              <span className="py-1.5">Min</span>
            </div>

            <div className="grid grid-cols-2">
              <div
                ref={hourListRef}
                className="max-h-48 overflow-y-auto border-r border-border-subtle p-1.5 space-y-0.5"
              >
                {HOURS.map((h) => {
                  const active = h === selH;
                  return (
                    <button
                      key={h}
                      type="button"
                      data-active={active}
                      onClick={() => {
                        setDraft(null);
                        setInvalid(false);
                        onChange(`${h}:${selM}`);
                      }}
                      className={`flex h-8 w-full items-center justify-center rounded-lg text-xs tabular-nums transition cursor-pointer ${
                        active
                          ? "bg-accent font-bold text-on-accent"
                          : "text-ink hover:bg-surface-muted"
                      }`}
                    >
                      {h}
                    </button>
                  );
                })}
              </div>

              <div
                ref={minListRef}
                className="max-h-48 overflow-y-auto p-1.5 space-y-0.5"
              >
                {minutes.map((m) => {
                  const active = m === selM;
                  return (
                    <button
                      key={m}
                      type="button"
                      data-active={active}
                      onClick={() => {
                        setDraft(null);
                        setInvalid(false);
                        onChange(`${selH}:${m}`);
                        setOpen(false);
                      }}
                      className={`flex h-8 w-full items-center justify-center rounded-lg text-xs tabular-nums transition cursor-pointer ${
                        active
                          ? "bg-accent font-bold text-on-accent"
                          : "text-ink hover:bg-surface-muted"
                      }`}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
