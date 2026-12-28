"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
  subtitle?: string;
  dotColor?: string;
  disabled?: boolean;
}

interface SelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

export function Select({
  id,
  value,
  onChange,
  options,
  placeholder = "Selecionar...",
  disabled = false,
  className = "",
}: SelectProps) {
  const autoId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUp: boolean;
  } | null>(null);

  const selected = options.find((o) => o.value === value);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;

    function updatePosition() {
      const el = triggerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUp = spaceBelow < 260 && rect.top > 260;
      const width = Math.max(rect.width, 180);
      const maxLeft = Math.max(8, window.innerWidth - width - 8);
      setCoords({
        top: openUp ? rect.top - 6 : rect.bottom + 6,
        left: Math.min(Math.max(8, rect.left), maxLeft),
        width,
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
        menuRef.current?.contains(target)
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

  return (
    <>
      <button
        ref={triggerRef}
        id={id ?? autoId}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={`flex h-11 w-full items-center justify-between gap-2.5 rounded-xl border bg-input px-3.5 text-left text-sm transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
          open
            ? "border-accent ring-2 ring-accent/20"
            : "border-border-subtle hover:border-accent/50"
        } ${className}`}
      >
        <span className="flex min-w-0 items-center gap-2">
          {selected?.dotColor && (
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: selected.dotColor }}
            />
          )}
          <span
            className={`truncate ${
              selected ? "font-medium text-ink" : "text-ink-muted"
            }`}
          >
            {selected ? selected.label : placeholder}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-ink-muted transition-transform duration-150 ${
            open ? "rotate-180 text-accent" : ""
          }`}
        />
      </button>

      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={{
              position: "fixed",
              top: coords.openUp ? undefined : coords.top,
              bottom: coords.openUp
                ? window.innerHeight - coords.top
                : undefined,
              left: coords.left,
              width: coords.width,
              zIndex: 80,
            }}
            className="animate-trimu-pop max-h-64 overflow-y-auto rounded-xl border border-border-strong/70 bg-surface-elevated/95 p-1.5 backdrop-blur-md shadow-pop"
          >
            {options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  disabled={opt.disabled}
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                    isSelected
                      ? "bg-accent-soft text-accent-ink font-semibold"
                      : "text-ink hover:bg-surface-muted"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {opt.dotColor && (
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: opt.dotColor }}
                      />
                    )}
                    <div className="min-w-0">
                      <p className="truncate">{opt.label}</p>
                      {opt.subtitle && (
                        <p className="truncate text-[11px] font-normal text-ink-muted">
                          {opt.subtitle}
                        </p>
                      )}
                    </div>
                  </div>
                  {isSelected && (
                    <Check className="h-4 w-4 shrink-0 text-accent" />
                  )}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}
