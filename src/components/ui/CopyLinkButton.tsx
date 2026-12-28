"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopyLinkButton({ value, label = "Copiar link" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback silencioso caso permissão de clipboard não esteja disponível
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border-subtle bg-surface px-3.5 text-sm font-medium text-ink transition hover:bg-surface-muted cursor-pointer"
    >
      {copied ? (
        <>
          <Check className="h-4 w-4 text-emerald-700" />
          Copiado
        </>
      ) : (
        <>
          <Copy className="h-4 w-4 text-ink-muted" />
          {label}
        </>
      )}
    </button>
  );
}
