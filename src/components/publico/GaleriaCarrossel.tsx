"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  deveAnimarCarrossel,
  GALERIA_CATEGORIA_LABELS,
  type GaleriaCategoria,
} from "@/lib/galeria-rules";
import { useEscapeKey } from "@/hooks/useEscapeKey";

export interface PublicGaleriaFoto {
  id: string;
  barbeiro_id: string | null;
  url: string;
  thumb_url: string;
  imagem_antes_url: string | null;
  categoria: GaleriaCategoria;
  legenda: string | null;
}

/**
 * Faixa baixa "Nossos trabalhos" (Passo 1 do link público):
 * - Escondida se vazia.
 * - Movimento lento automático (~4s/item) quando >= 4 fotos.
 * - Lightbox renderizado via createPortal(document.body) para sempre abrir
 *   centralizado na frente da tela no mobile (mesmo dentro de seções animadas).
 */
export function GaleriaCarrossel({ fotos }: { fotos: PublicGaleriaFoto[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [showAntes, setShowAntes] = useState(false);

  const animar = deveAnimarCarrossel(fotos.length);
  const displayList = animar ? [...fotos, ...fotos] : fotos;

  useEscapeKey(lightboxIdx !== null, () => setLightboxIdx(null));

  // Travar rolagem de fundo no mobile enquanto o lightbox estiver aberto
  useEffect(() => {
    if (lightboxIdx === null) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [lightboxIdx]);

  useEffect(() => {
    if (!animar) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const el = trackRef.current;
    if (!el) return;

    const interval = window.setInterval(() => {
      if (pausedRef.current || !el) return;
      const halfWidth = el.scrollWidth / 2;
      if (halfWidth <= 0) return;
      if (el.scrollLeft >= halfWidth - 4) {
        el.scrollTo({ left: 0, behavior: "auto" });
      } else {
        el.scrollBy({ left: 168, behavior: "smooth" });
      }
    }, 4000);

    return () => window.clearInterval(interval);
  }, [animar]);

  if (fotos.length === 0) return null;

  const activeFoto = lightboxIdx !== null ? fotos[lightboxIdx] : null;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
          Nossos trabalhos
        </p>
        <span className="text-[10px] text-ink-muted">Toque para ampliar</span>
      </div>

      <div
        ref={trackRef}
        onMouseEnter={() => {
          pausedRef.current = true;
        }}
        onMouseLeave={() => {
          pausedRef.current = false;
        }}
        onTouchStart={() => {
          pausedRef.current = true;
        }}
        onTouchEnd={() => {
          window.setTimeout(() => {
            pausedRef.current = false;
          }, 1500);
        }}
        className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1 scroll-smooth snap-x"
      >
        {displayList.map((f, idx) => {
          const realIdx = idx % fotos.length;
          return (
            <button
              key={`${f.id}-${idx}`}
              type="button"
              onClick={() => {
                setShowAntes(false);
                setLightboxIdx(realIdx);
              }}
              className="group relative h-24 w-28 shrink-0 snap-start overflow-hidden rounded-xl border border-border-subtle bg-surface-muted transition hover:border-accent sm:h-28 sm:w-32 cursor-pointer"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={f.thumb_url || f.url}
                alt={f.legenda || GALERIA_CATEGORIA_LABELS[f.categoria]}
                loading="lazy"
                className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
              />
              {f.imagem_antes_url && (
                <span className="absolute left-1 top-1 rounded bg-black/70 px-1.5 py-[1px] text-[8px] font-bold text-white">
                  Antes/Depois
                </span>
              )}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent px-1.5 py-1 text-left">
                <p className="truncate text-[10px] font-medium text-white">
                  {f.legenda || GALERIA_CATEGORIA_LABELS[f.categoria]}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Lightbox sempre via Portal no document.body — nunca deslocado no mobile */}
      {activeFoto &&
        lightboxIdx !== null &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            onClick={() => setLightboxIdx(null)}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/92 p-4"
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Visualizar foto"
              onClick={(e) => e.stopPropagation()}
              className="relative flex max-h-[90dvh] w-full max-w-xl flex-col items-center gap-3"
            >
              <button
                type="button"
                onClick={() => setLightboxIdx(null)}
                aria-label="Fechar"
                className="absolute right-0 top-0 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black cursor-pointer"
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
                    setLightboxIdx((lightboxIdx - 1 + fotos.length) % fotos.length);
                  }}
                  aria-label="Foto anterior"
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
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
                    setLightboxIdx((lightboxIdx + 1) % fotos.length);
                  }}
                  aria-label="Próxima foto"
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
