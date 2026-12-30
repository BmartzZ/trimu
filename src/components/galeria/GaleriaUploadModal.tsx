"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2, ShieldCheck, X } from "lucide-react";
import {
  GALERIA_CATEGORIA_LABELS,
  GALERIA_CATEGORIAS,
  type GaleriaCategoria,
} from "@/lib/galeria-rules";
import { prepareGalleryImagePair } from "@/lib/image-client";
import { useEscapeKey } from "@/hooks/useEscapeKey";

export function GaleriaUploadModal({
  open,
  onClose,
  onUploaded,
  barbeiroId,
  titulo,
  enviaComoPendente = false,
}: {
  open: boolean;
  onClose: () => void;
  onUploaded: () => void;
  barbeiroId: string | null;
  titulo: string;
  enviaComoPendente?: boolean;
}) {
  const [categoria, setCategoria] = useState<GaleriaCategoria>(
    barbeiroId ? "corte" : "ambiente"
  );
  const [legenda, setLegenda] = useState("");
  const [fotoFile, setFotoFile] = useState<File | null>(null);
  const [fotoAntesFile, setFotoAntesFile] = useState<File | null>(null);
  const [autorizacaoTrimu, setAutorizacaoTrimu] = useState(false);
  const [autorizacaoRedes, setAutorizacaoRedes] = useState(false);
  const [semMenorIdade, setSemMenorIdade] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mainInputRef = useRef<HTMLInputElement>(null);
  const antesInputRef = useRef<HTMLInputElement>(null);

  useEscapeKey(open, onClose);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!fotoFile) {
      setError("Escolha a foto principal (até 10 MB).");
      return;
    }
    if (!autorizacaoTrimu || !semMenorIdade) {
      setError(
        "Marque as duas confirmações obrigatórias de autorização de imagem para salvar."
      );
      return;
    }

    setSaving(true);
    try {
      // Remove GPS/EXIF automaticamente e gera miniatura leve (480px) + principal (1200px)
      const { main, thumb } = await prepareGalleryImagePair(fotoFile);
      const fd = new FormData();
      fd.append("file", main);
      fd.append("thumb", thumb);
      if (fotoAntesFile) {
        const antesPair = await prepareGalleryImagePair(fotoAntesFile);
        fd.append("fileAntes", antesPair.main);
      }
      if (barbeiroId) fd.append("barbeiroId", barbeiroId);
      fd.append("categoria", categoria);
      fd.append("legenda", legenda.trim());
      fd.append("autorizacaoTrimu", String(autorizacaoTrimu));
      fd.append("autorizacaoRedes", String(autorizacaoRedes));
      fd.append("semMenorIdade", String(semMenorIdade));

      const res = await fetch("/api/galeria", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível enviar a foto.");
        return;
      }

      setFotoFile(null);
      setFotoAntesFile(null);
      setLegenda("");
      setAutorizacaoTrimu(false);
      setAutorizacaoRedes(false);
      setSemMenorIdade(false);
      onUploaded();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao processar a foto.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      onClick={onClose}
      className="animate-trimu-backdrop fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4 sm:backdrop-blur-[2px]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        onClick={(e) => e.stopPropagation()}
        className="animate-trimu-sheet max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-border-strong/70 bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-ink">{titulo}</h3>
            <p className="text-xs text-ink-muted">
              Aceita fotos até 10 MB — otimizamos automaticamente e removemos localização (GPS).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
              {error}
            </div>
          )}

          {/* Foto principal */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Foto do trabalho (obrigatória)
            </label>
            <input
              ref={mainInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              className="hidden"
              onChange={(e) => setFotoFile(e.target.files?.[0] ?? null)}
            />
            <button
              type="button"
              onClick={() => mainInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong bg-canvas/60 px-4 py-4 text-sm font-medium text-ink transition hover:border-accent cursor-pointer"
            >
              <ImagePlus className="h-4 w-4 text-accent" />
              <span className="truncate">
                {fotoFile ? fotoFile.name : "Tirar ou escolher foto"}
              </span>
            </button>
          </div>

          {/* Foto Antes (opcional) */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Foto &ldquo;Antes&rdquo; <span className="font-normal">(opcional — cria card Antes/Depois)</span>
            </label>
            <input
              ref={antesInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              className="hidden"
              onChange={(e) => setFotoAntesFile(e.target.files?.[0] ?? null)}
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => antesInputRef.current?.click()}
                className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-border-subtle bg-input px-3 text-xs font-medium text-ink hover:bg-surface-muted cursor-pointer"
              >
                <span className="truncate">
                  {fotoAntesFile ? fotoAntesFile.name : "Adicionar foto do Antes"}
                </span>
              </button>
              {fotoAntesFile && (
                <button
                  type="button"
                  onClick={() => setFotoAntesFile(null)}
                  className="h-10 rounded-xl border border-border-subtle px-3 text-xs text-ink-muted hover:text-danger-ink cursor-pointer"
                >
                  Remover
                </button>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Tipo de trabalho
              </label>
              <select
                value={categoria}
                onChange={(e) => setCategoria(e.target.value as GaleriaCategoria)}
                className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm text-ink focus:border-accent focus:outline-none"
              >
                {GALERIA_CATEGORIAS.map((cat) => (
                  <option key={cat} value={cat}>
                    {GALERIA_CATEGORIA_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Legenda <span className="font-normal">(opcional)</span>
              </label>
              <input
                maxLength={120}
                value={legenda}
                onChange={(e) => setLegenda(e.target.value)}
                placeholder="Ex.: Degradê navalhado"
                className="h-10 w-full rounded-xl border border-border-subtle bg-input px-3 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          {/* LGPD — Dois usos separados */}
          <div className="space-y-2.5 rounded-xl border border-accent/35 bg-accent-soft/25 p-3.5 text-xs">
            <p className="flex items-center gap-1.5 font-bold text-ink">
              <ShieldCheck className="h-4 w-4 text-accent" />
              Autorização de imagem (LGPD)
            </p>
            <label className="flex items-start gap-2.5 text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={autorizacaoTrimu}
                onChange={(e) => setAutorizacaoTrimu(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-accent shrink-0"
              />
              <span>
                <strong>Obrigatório:</strong> confirmo que a pessoa da foto (ou ninguém identificável) autorizou exibir esta imagem na <strong>página da Trimmu</strong>.
              </span>
            </label>
            <label className="flex items-start gap-2.5 text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={semMenorIdade}
                onChange={(e) => setSemMenorIdade(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-accent shrink-0"
              />
              <span>
                <strong>Obrigatório:</strong> confirmo que esta foto <strong>não mostra criança nem adolescente</strong>.
              </span>
            </label>
            <label className="flex items-start gap-2.5 text-ink-muted cursor-pointer border-t border-border-subtle/70 pt-2">
              <input
                type="checkbox"
                checked={autorizacaoRedes}
                onChange={(e) => setAutorizacaoRedes(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-accent shrink-0"
              />
              <span>
                <strong>Opcional (uso separado):</strong> também autorizou uso no <strong>Instagram ou anúncios</strong> da barbearia.
              </span>
            </label>
          </div>

          {enviaComoPendente && (
            <p className="text-[11px] text-ink-muted">
              A foto ficará com status <strong>Aguardando aprovação</strong> até o administrador liberar na vitrine.
            </p>
          )}

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-11 flex-1 rounded-xl border border-border-subtle text-sm font-medium text-ink hover:bg-surface-muted cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-bold text-on-accent hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {saving ? "Enviando..." : "Salvar foto"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
