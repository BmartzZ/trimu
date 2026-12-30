"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { compressImageFile } from "@/lib/image-client";

export function ServicoFotoField({
  servicoId,
  fotoUrl,
  onChange,
}: {
  servicoId: string;
  fotoUrl: string | null;
  onChange: (novaUrl: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const raw = e.target.files?.[0];
    e.target.value = "";
    if (!raw) return;
    setBusy(true);
    setErr(null);
    try {
      const opt = await compressImageFile(raw, {
        maxWidth: 640,
        maxHeight: 640,
        quality: 0.82,
        mode: "cover",
        maxInputBytes: 10 * 1024 * 1024,
        maxInputLabel: "10 MB",
        allowHeic: true,
      });
      const fd = new FormData();
      fd.append("file", opt);
      const res = await fetch(`/api/config/servicos/${servicoId}/foto`, {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setErr(json.error ?? "Erro ao enviar foto.");
        return;
      }
      onChange(json.foto_url as string);
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Erro ao processar foto.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/config/servicos/${servicoId}/foto`, {
        method: "DELETE",
      });
      if (res.ok) onChange(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1.5 rounded-xl border border-border-subtle bg-canvas/50 p-3">
      <p className="text-xs font-semibold text-ink">
        Foto de exemplo <span className="font-normal text-ink-muted">(opcional — ex.: visagismo, luzes, nevou)</span>
      </p>
      <div className="flex items-center gap-3">
        {fotoUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={fotoUrl}
            alt="Exemplo do serviço"
            className="h-12 w-12 rounded-lg border border-border-subtle object-cover"
          />
        ) : null}
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          className="hidden"
          onChange={(e) => void handleFile(e)}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-50 cursor-pointer"
        >
          {busy ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <ImagePlus className="h-3.5 w-3.5 text-accent" />
          )}
          {fotoUrl ? "Trocar foto" : "Adicionar foto"}
        </button>
        {fotoUrl && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRemove()}
            className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs text-ink-muted hover:bg-danger-bg hover:text-danger-ink cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remover
          </button>
        )}
      </div>
      {err && <p className="text-[11px] text-danger-ink">{err}</p>}
    </div>
  );
}
