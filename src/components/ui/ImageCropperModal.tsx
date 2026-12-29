"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, Move, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";
import { useEscapeKey } from "@/hooks/useEscapeKey";

interface ImageCropperModalProps {
  open: boolean;
  file: File | null;
  title: string;
  description?: string;
  /** Proporção largura / altura (ex.: 2.5 para capa 1600×640, 1 para foto quadrada) */
  aspect: number;
  /** Formato da guia visual */
  shape?: "rect" | "circle";
  /** Dimensões finais salvas */
  outputWidth: number;
  outputHeight: number;
  quality?: number;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: (croppedFile: File) => void;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function ImageCropperModal({
  open,
  file,
  title,
  description = "Arraste para posicionar e use o zoom para enquadrar exatamente o que deseja exibir.",
  aspect,
  shape = "rect",
  outputWidth,
  outputHeight,
  quality = 0.85,
  confirmLabel = "Aplicar recorte e salvar",
  onCancel,
  onConfirm,
}: ImageCropperModalProps) {
  useEscapeKey(open, onCancel);

  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(
    null
  );
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [cropError, setCropError] = useState<string | null>(null);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [frameSize, setFrameSize] = useState<{ w: number; h: number }>({
    w: shape === "circle" ? 260 : 420,
    h: shape === "circle" ? 260 : Math.round(420 / aspect),
  });

  // Carrega objectURL seguro do arquivo selecionado e reseta enquadramento
  useEffect(() => {
    if (!open || !file) return;
    const url = URL.createObjectURL(file);
    const frameId = requestAnimationFrame(() => {
      setImgUrl(url);
      setNaturalSize(null);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setCropError(null);
    });
    return () => {
      cancelAnimationFrame(frameId);
      URL.revokeObjectURL(url);
    };
  }, [open, file]);

  // Mede o tamanho real do quadro visível para clamping exato (funciona em mobile e desktop)
  useEffect(() => {
    if (!open) return;
    const el = frameRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setFrameSize({ w: rect.width, h: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, aspect, shape]);

  // Calcula tamanho base "cover" (imagem cobre 100% do quadro quando zoom = 1)
  const baseScale = useMemo(() => {
    if (!naturalSize) return 1;
    return Math.max(frameSize.w / naturalSize.w, frameSize.h / naturalSize.h);
  }, [naturalSize, frameSize]);

  const displayedW = naturalSize ? naturalSize.w * baseScale * zoom : frameSize.w;
  const displayedH = naturalSize ? naturalSize.h * baseScale * zoom : frameSize.h;
  const maxOffsetX = Math.max(0, (displayedW - frameSize.w) / 2);
  const maxOffsetY = Math.max(0, (displayedH - frameSize.h) / 2);

  const clampedOffset = useMemo(
    () => ({
      x: clamp(offset.x, -maxOffsetX, maxOffsetX),
      y: clamp(offset.y, -maxOffsetY, maxOffsetY),
    }),
    [offset, maxOffsetX, maxOffsetY]
  );

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!naturalSize) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: clampedOffset.x,
      originY: clampedOffset.y,
    };
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    setOffset({
      x: clamp(drag.originX + dx, -maxOffsetX, maxOffsetX),
      y: clamp(drag.originY + dy, -maxOffsetY, maxOffsetY),
    });
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (dragRef.current && dragRef.current.pointerId === e.pointerId) {
      dragRef.current = null;
      setDragging(false);
    }
  }

  function handleZoomChange(nextZoomRaw: number) {
    const nextZoom = clamp(Number(nextZoomRaw.toFixed(2)), 1, 3);
    setZoom(nextZoom);
    if (naturalSize) {
      const nW = naturalSize.w * baseScale * nextZoom;
      const nH = naturalSize.h * baseScale * nextZoom;
      const nMaxX = Math.max(0, (nW - frameSize.w) / 2);
      const nMaxY = Math.max(0, (nH - frameSize.h) / 2);
      setOffset((prev) => ({
        x: clamp(prev.x, -nMaxX, nMaxX),
        y: clamp(prev.y, -nMaxY, nMaxY),
      }));
    }
  }

  function handleReset() {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  }

  async function handleExport() {
    const imgEl = imgRef.current;
    if (!file || !imgEl || !naturalSize) return;
    setExporting(true);
    setCropError(null);
    try {
      const effScale = baseScale * zoom;
      const leftDisplayed = (frameSize.w - displayedW) / 2 + clampedOffset.x;
      const topDisplayed = (frameSize.h - displayedH) / 2 + clampedOffset.y;

      // Coordenadas exatas na imagem original
      const sx = Math.max(0, -leftDisplayed / effScale);
      const sy = Math.max(0, -topDisplayed / effScale);
      const sw = Math.min(naturalSize.w - sx, frameSize.w / effScale);
      const sh = Math.min(naturalSize.h - sy, frameSize.h / effScale);

      const canvas = document.createElement("canvas");
      canvas.width = outputWidth;
      canvas.height = outputHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Não foi possível preparar a imagem.");

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(imgEl, sx, sy, sw, sh, 0, 0, outputWidth, outputHeight);

      let blob: Blob | null = await new Promise((resolve) =>
        canvas.toBlob(resolve, "image/webp", quality)
      );
      let mime = "image/webp";
      let ext = "webp";

      if (!blob) {
        blob = await new Promise((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", quality)
        );
        mime = "image/jpeg";
        ext = "jpg";
      }

      if (!blob) {
        throw new Error("Falha ao comprimir a imagem recortada.");
      }

      const baseName = file.name.replace(/\.[^.]+$/, "") || "imagem";
      const resultFile = new File([blob], `${baseName}.${ext}`, { type: mime });
      onConfirm(resultFile);
    } catch (err) {
      setCropError(
        err instanceof Error ? err.message : "Erro ao recortar a imagem."
      );
    } finally {
      setExporting(false);
    }
  }

  if (!open || !file) return null;

  return (
    <div
      onClick={onCancel}
      className="animate-trimu-backdrop fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4 sm:backdrop-blur-[2px]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`animate-trimu-sheet w-full overflow-hidden rounded-t-2xl border border-border-strong/70 bg-surface shadow-pop sm:rounded-2xl ${
          shape === "circle" ? "max-w-md" : "max-w-xl"
        }`}
      >
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-3 border-b border-border-subtle px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-ink">{title}</h3>
            <p className="mt-0.5 text-xs text-ink-muted">{description}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Fechar"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {cropError && (
            <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
              {cropError}
            </div>
          )}

          {/* Área interativa de recorte */}
          <div className="flex justify-center">
            <div
              ref={frameRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{
                aspectRatio: `${aspect}`,
                maxWidth: shape === "circle" ? 280 : "100%",
              }}
              className={`relative w-full select-none overflow-hidden rounded-2xl border border-border-strong bg-black/90 touch-none ${
                dragging ? "cursor-grabbing" : "cursor-grab"
              }`}
            >
              {imgUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  ref={imgRef}
                  src={imgUrl}
                  alt="Prévia para recorte"
                  draggable={false}
                  onLoad={(e) => {
                    const img = e.currentTarget;
                    setNaturalSize({
                      w: img.naturalWidth,
                      h: img.naturalHeight,
                    });
                  }}
                  style={{
                    position: "absolute",
                    left: "50%",
                    top: "50%",
                    width: displayedW,
                    height: displayedH,
                    maxWidth: "none",
                    maxHeight: "none",
                    transform: `translate(-50%, -50%) translate(${clampedOffset.x}px, ${clampedOffset.y}px)`,
                  }}
                  className="pointer-events-none"
                />
              )}

              {/* Guia visual */}
              {shape === "circle" ? (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div
                    className="h-full w-full rounded-full border-2 border-white/85"
                    style={{
                      boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.48)",
                    }}
                  />
                </div>
              ) : (
                <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3 border-2 border-white/40 rounded-2xl">
                  <div className="border-b border-r border-white/25" />
                  <div className="border-b border-r border-white/25" />
                  <div className="border-b border-white/25" />
                  <div className="border-b border-r border-white/25" />
                  <div className="border-b border-r border-white/25" />
                  <div className="border-b border-white/25" />
                  <div className="border-r border-white/25" />
                  <div className="border-r border-white/25" />
                  <div />
                </div>
              )}

              {!naturalSize && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/60">
                  <Loader2 className="h-6 w-6 animate-spin text-accent" />
                </div>
              )}
            </div>
          </div>

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-ink-muted">
            <Move className="h-3.5 w-3.5 text-accent" />
            Arraste a imagem para enquadrar · saída otimizada{" "}
            <strong className="text-ink tabular-nums">
              {outputWidth}×{outputHeight} px
            </strong>
          </p>

          {/* Controle de Zoom */}
          <div className="flex items-center gap-2.5 rounded-xl border border-border-subtle bg-canvas/60 px-3 py-2.5">
            <button
              type="button"
              onClick={() => handleZoomChange(zoom - 0.15)}
              aria-label="Diminuir zoom"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface text-ink hover:bg-surface-muted cursor-pointer"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <input
              type="range"
              min={1}
              max={3}
              step={0.01}
              value={zoom}
              onChange={(e) => handleZoomChange(Number(e.target.value))}
              aria-label="Zoom"
              className="flex-1 accent-accent cursor-pointer"
            />
            <button
              type="button"
              onClick={() => handleZoomChange(zoom + 0.15)}
              aria-label="Aumentar zoom"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface text-ink hover:bg-surface-muted cursor-pointer"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <span className="w-11 text-right text-xs font-bold tabular-nums text-ink">
              {zoom.toFixed(1)}×
            </span>
            <button
              type="button"
              onClick={handleReset}
              title="Centralizar"
              aria-label="Centralizar imagem"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Ações */}
          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              disabled={exporting}
              onClick={onCancel}
              className="h-11 flex-1 rounded-xl border border-border-subtle text-sm font-medium text-ink hover:bg-surface-muted disabled:opacity-60 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={exporting || !naturalSize}
              onClick={() => void handleExport()}
              className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-bold text-on-accent hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
            >
              {exporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              {exporting ? "Otimizando..." : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
