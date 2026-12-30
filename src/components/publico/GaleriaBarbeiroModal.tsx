"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  GALERIA_CATEGORIA_LABELS,
  type GaleriaCategoria,
} from "@/lib/galeria-rules";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import type { PublicGaleriaFoto } from "@/components/publico/GaleriaCarrossel";

export function GaleriaBarbeiroModal({
  open,
  barbeiroNome,
  fotos,
  onClose,
  onAgendar,
}: {
  open: boolean;
  barbeiroNome: string;
  fotos: PublicGaleriaFoto[];
  onClose: () => void;
  onAgendar: () => void;
}) {
  const [filtro, setFiltro] = useState<"todos" | GaleriaCategoria>("todos");
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [showAntes, setShowAntes] = useState(false);

  useEscapeKey(open, () => {
    if (lightboxIdx !== null) setLightboxIdx(null);
    else onClose();
  });

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const categorias = useMemo(
    () => Array.from(new Set(fotos.map((f) => f.categoria))),
    [fotos]
  );

  const filtradas = useMemo(
    () => (filtro === "todos" ? fotos : fotos.filter((f) => f.categoria === filtro)),
    [fotos, filtro]
  );

  if (!open || typeof document === "undefined") return null;

  const activeFoto = lightboxIdx !== null ? filtradas[lightboxIdx] : null;

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4 sm:backdrop-blur-[2px]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Trabalhos de ${barbeiroNome}`}
        onClick={(e) => e.stopPropagation()}
        className="animate-trimu-sheet flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-border-strong/70 bg-surface shadow-pop sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
          <div>
            <h3 className="text-base font-bold text-ink">
              Trabalhos de {barbeiroNome}
            </h3>
            <p className="text-xs text-ink-muted">
              {fotos.length} {fotos.length === 1 ? "foto" : "fotos"} publicadas
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {categorias.length > 1 && (
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto border-b border-border-subtle px-5 py-2.5">
            <button
              type="button"
              onClick={() => setFiltro("todos")}
              className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                filtro === "todos"
                  ? "border-accent bg-accent text-on-accent"
                  : "border-border-subtle bg-input text-ink-muted hover:text-ink"
              }`}
            >
              Todos
            </button>
            {categorias.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setFiltro(c)}
                className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                  filtro === c
                    ? "border-accent bg-accent text-on-accent"
                    : "border-border-subtle bg-input text-ink-muted hover:text-ink"
                }`}
              >
                {GALERIA_CATEGORIA_LABELS[c]}
              </button>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {filtradas.map((f, idx) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  setShowAntes(false);
                  setLightboxIdx(idx);
                }}
                className="group relative aspect-square overflow-hidden rounded-xl border border-border-subtle bg-canvas cursor-pointer"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={f.thumb_url || f.url}
                  alt={f.legenda || GALERIA_CATEGORIA_LABELS[f.categoria]}
                  loading="lazy"
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
                {f.imagem_antes_url && (
                  <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-bold text-white">
                    Antes/Depois
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="border-t border-border-subtle p-4">
          <button
            type="button"
            onClick={() => {
              onClose();
              onAgendar();
            }}
            className="h-12 w-full rounded-xl bg-accent text-sm font-bold text-on-accent transition hover:bg-accent-hover cursor-pointer"
          >
            Agendar com {barbeiroNome}
          </button>
        </div>
      </div>

      {/* Lightbox tela cheia */}
      {activeFoto && lightboxIdx !== null && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            setLightboxIdx(null);
          }}
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/94 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[90dvh] w-full max-w-xl flex-col items-center gap-3"
          >
            <button
              type="button"
              onClick={() => setLightboxIdx(null)}
              aria-label="Fechar foto"
              className="absolute right-0 top-0 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/70 text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={
                showAntes && activeFoto.imagem_antes_url
                  ? activeFoto.imagem_antes_url
                  : activeFoto.url
              }
              alt={activeFoto.legenda || GALERIA_CATEGORIA_LABELS[activeFoto.categoria]}
              className="max-h-[72dvh] w-auto max-w-full rounded-2xl object-contain"
            />
            <div className="flex w-full items-center justify-between gap-2 text-xs text-white">
              <button
                type="button"
                onClick={() => {
                  setShowAntes(false);
                  setLightboxIdx((lightboxIdx - 1 + filtradas.length) % filtradas.length);
                }}
                aria-label="Foto anterior"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 cursor-pointer"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <div className="text-center">
                <p className="font-semibold">
                  {activeFoto.legenda || GALERIA_CATEGORIA_LABELS[activeFoto.categoria]}
                </p>
                {activeFoto.imagem_antes_url && (
                  <button
                    type="button"
                    onClick={() => setShowAntes((v) => !v)}
                    className="mt-1 rounded-full bg-accent px-3 py-0.5 text-[10px] font-bold text-on-accent cursor-pointer"
                  >
                    {showAntes ? "Ver Depois" : "Ver Antes"}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAntes(false);
                  setLightboxIdx((lightboxIdx + 1) % filtradas.length);
                }}
                aria-label="Próxima foto"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 cursor-pointer"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
