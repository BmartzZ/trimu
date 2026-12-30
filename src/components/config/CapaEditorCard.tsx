"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { compressImageFile, validateImageFile } from "@/lib/image-client";
import { ImageCropperModal } from "@/components/ui/ImageCropperModal";

export function CapaEditorCard({
  barbeariaNome,
  initialCapaUrl,
}: {
  barbeariaNome: string;
  initialCapaUrl: string | null;
}) {
  const router = useRouter();
  const [capaUrl, setCapaUrl] = useState<string | null>(initialCapaUrl);
  const [capaUploading, setCapaUploading] = useState(false);
  const [capaError, setCapaError] = useState<string | null>(null);
  const [capaCropFile, setCapaCropFile] = useState<File | null>(null);
  const capaInputRef = useRef<HTMLInputElement>(null);

  function handleCapaFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setCapaError(null);
    try {
      validateImageFile(file, 5 * 1024 * 1024, "5 MB");
      setCapaCropFile(file);
    } catch (err) {
      setCapaError(err instanceof Error ? err.message : "Imagem inválida.");
    }
  }

  async function handleConfirmCapaCrop(croppedFile: File) {
    setCapaCropFile(null);
    setCapaError(null);
    setCapaUploading(true);
    try {
      const optimized =
        croppedFile.size > 1.8 * 1024 * 1024
          ? await compressImageFile(croppedFile, {
              maxWidth: 1920,
              maxHeight: 480,
              quality: 0.72,
              mode: "cover",
            })
          : croppedFile;
      const fd = new FormData();
      fd.append("file", optimized);
      const res = await fetch("/api/config/capa", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        setCapaError(json.error ?? "Não foi possível enviar a foto de capa.");
        return;
      }
      setCapaUrl(json.capa_url as string);
      router.refresh();
    } catch (err) {
      setCapaError(err instanceof Error ? err.message : "Erro ao enviar imagem.");
    } finally {
      setCapaUploading(false);
    }
  }

  async function handleRemoveCapa() {
    setCapaError(null);
    setCapaUploading(true);
    try {
      const res = await fetch("/api/config/capa", { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) {
        setCapaError(json.error ?? "Não foi possível remover a foto de capa.");
        return;
      }
      setCapaUrl(null);
      router.refresh();
    } catch {
      setCapaError("Erro de conexão ao remover capa.");
    } finally {
      setCapaUploading(false);
    }
  }

  return (
    <>
      <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Foto de capa (topo da página pública)
            </p>
            <p className="mt-0.5 text-xs text-ink-muted">
              Aparece no topo do seu link de agendamento. Use uma foto horizontal do ambiente da barbearia.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={capaInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => void handleCapaFile(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={capaUploading}
              onClick={() => capaInputRef.current?.click()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-subtle bg-input px-3 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-60 cursor-pointer"
            >
              {capaUploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ImagePlus className="h-3.5 w-3.5 text-accent" />
              )}
              {capaUrl ? "Trocar capa" : "Enviar foto de capa"}
            </button>
            {capaUrl && (
              <button
                type="button"
                disabled={capaUploading}
                onClick={() => void handleRemoveCapa()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-danger-border bg-danger-bg px-3 text-xs font-semibold text-danger-ink hover:opacity-90 disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remover
              </button>
            )}
          </div>
        </div>

        {capaUrl ? (
          <div className="relative aspect-[4/1] w-full overflow-hidden rounded-xl border border-border-subtle bg-surface-muted">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={capaUrl}
              alt={`Capa da ${barbeariaNome}`}
              className="h-full w-full object-cover object-center"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />
          </div>
        ) : (
          <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-border-subtle bg-canvas/55 text-xs text-ink-muted">
            Nenhuma foto de capa enviada ainda (opcional).
          </div>
        )}

        {capaError && (
          <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
            {capaError}
          </div>
        )}
        <p className="text-[11px] text-ink-muted">
          JPG, PNG ou WebP · até <strong className="text-ink">5 MB</strong> · recorte panorâmico (1920×480 px) igual ao banner de largura total do link público.
        </p>
      </div>

      <ImageCropperModal
        open={Boolean(capaCropFile)}
        file={capaCropFile}
        title="Enquadrar foto de capa"
        description="Arraste e ajuste o zoom — a faixa horizontal abaixo reflete o banner de largura total do topo do link público."
        aspect={4}
        shape="rect"
        outputWidth={1920}
        outputHeight={480}
        quality={0.84}
        confirmLabel="Salvar capa"
        onCancel={() => setCapaCropFile(null)}
        onConfirm={(f) => void handleConfirmCapaCrop(f)}
      />
    </>
  );
}
