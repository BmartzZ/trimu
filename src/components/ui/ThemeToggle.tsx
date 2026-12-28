"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

type Theme = "dark" | "light";

const STORAGE_KEY = "trimu-theme";
const listeners = new Set<() => void>();

function getSnapshot(): Theme {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.getAttribute("data-theme") === "light"
    ? "light"
    : "dark";
}

function getServerSnapshot(): Theme {
  return "dark";
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  const handleStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
      const next: Theme = e.newValue === "light" ? "light" : "dark";
      applyDomTheme(next);
      callback();
    }
  };
  window.addEventListener("storage", handleStorage);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", handleStorage);
  };
}

function applyDomTheme(theme: Theme) {
  document.documentElement.setAttribute("data-theme", theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", theme === "light" ? "#eef2f7" : "#09101d");
  }
}

/**
 * Seletor de tema no estilo toggle iOS (pílula deslizante com ícone no botão circular).
 * Padrão inicial: sempre "dark" (Midnight Navy & Brushed Gold).
 */
export function ThemeToggle({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const isDark = theme === "dark";

  function toggleTheme() {
    const next: Theme = isDark ? "light" : "dark";
    applyDomTheme(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignora erro caso localStorage esteja bloqueado
    }
    listeners.forEach((listener) => listener());
  }

  const label = isDark ? "Modo escuro" : "Modo claro";
  const nextLabel = isDark ? "Ativar modo claro" : "Ativar modo escuro";

  const pillSwitch = (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={nextLabel}
      title={nextLabel}
      onClick={toggleTheme}
      className={`group relative inline-flex h-[30px] w-[54px] shrink-0 items-center rounded-full border p-[2px] transition-colors duration-300 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
        isDark
          ? "border-border-subtle bg-input shadow-[inset_0_1px_3px_rgba(0,0,0,0.45)]"
          : "border-accent/35 bg-accent-soft shadow-[inset_0_1px_2px_rgba(16,28,50,0.08)]"
      } ${compact ? className : ""}`}
    >
      {/* Ícones sutis no fundo da trilha (estilo iOS) */}
      <span className="pointer-events-none flex w-full items-center justify-between px-1.5">
        <Sun
          className={`h-3 w-3 transition-opacity duration-300 ${
            isDark ? "text-ink-muted/45 opacity-100" : "opacity-0"
          }`}
        />
        <Moon
          className={`h-3 w-3 transition-opacity duration-300 ${
            isDark ? "opacity-0" : "text-accent-ink/45 opacity-100"
          }`}
        />
      </span>

      {/* Botão circular deslizante */}
      <span
        suppressHydrationWarning
        className={`pointer-events-none absolute left-[2px] top-[2px] flex h-[24px] w-[24px] items-center justify-center rounded-full shadow-[0_1px_3px_rgba(0,0,0,0.28)] transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] group-active:scale-95 ${
          isDark
            ? "translate-x-[24px] bg-surface-elevated ring-1 ring-accent/35 text-accent"
            : "translate-x-0 bg-surface ring-1 ring-border-subtle text-accent"
        }`}
      >
        {isDark ? (
          <Moon className="h-3.5 w-3.5" />
        ) : (
          <Sun className="h-3.5 w-3.5" />
        )}
      </span>
    </button>
  );

  if (compact) {
    return pillSwitch;
  }

  return (
    <div
      className={`flex h-10 w-full items-center justify-between rounded-xl border border-border-subtle bg-canvas/70 px-3 text-xs font-medium ${className}`}
    >
      <span className="text-ink" suppressHydrationWarning>
        {label}
      </span>
      {pillSwitch}
    </div>
  );
}
