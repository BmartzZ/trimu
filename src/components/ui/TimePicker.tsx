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

export function TimePicker({
  value,
  onChange,
  disabled = false,
  size = "md",
  minuteStep = 5,
  variant = "default",
  className = "",
}: TimePickerProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const hourListRef = useRef<HTMLDivElement>(null);
  const minListRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    openUp: boolean;
  } | null>(null);

  const safeVal = /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : "09:00";
  const [selH, selM] = safeVal.split(":");

  const minutes = Array.from(
    { length: Math.floor(60 / minuteStep) },
    (_, i) => String(i * minuteStep).padStart(2, "0")
  );
  // Garante que um minuto exato fora do passo ainda apareça selecionado
  if (!minutes.includes(selM)) {
    minutes.push(selM);
    minutes.sort();
  }

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;

    function updatePosition() {
      const el = triggerRef.current;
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

  // Centraliza a hora/minuto atual ao abrir o popover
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

  const variantClass =
    variant === "lunch"
      ? "border-lunch-border bg-surface-elevated text-ink hover:border-lunch-ink/50"
      : variant === "dinner"
        ? "border-dinner-border bg-surface-elevated text-ink hover:border-dinner-ink/50"
        : "border-border-subtle bg-input text-ink hover:border-accent/50";

  const sizeClass =
    size === "sm"
      ? "h-8 min-w-[74px] rounded-md px-2 text-xs"
      : "h-10 min-w-[92px] rounded-lg px-2.5 text-sm";

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={`inline-flex items-center justify-between gap-1.5 border font-medium tabular-nums transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${sizeClass} ${variantClass} ${
          open ? "border-accent ring-2 ring-accent/20" : ""
        } ${className}`}
      >
        <span>{safeVal}</span>
        <Clock
          className={`shrink-0 ${size === "sm" ? "h-3 w-3" : "h-3.5 w-3.5"} ${
            open ? "text-accent" : "text-ink-muted"
          }`}
        />
      </button>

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
                      onClick={() => onChange(`${h}:${selM}`)}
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
