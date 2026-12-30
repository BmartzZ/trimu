"use client";

import { useEffect, useState } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import {
  GALERIA_CATEGORIA_LABELS,
  GALERIA_MAX_BARBEIRO,
  type GaleriaCategoria,
} from "@/lib/galeria-rules";
import { GaleriaUploadModal } from "@/components/galeria/GaleriaUploadModal";

interface MinhaFoto {
  id: string;
  thumb_url: string;
  url: string;
  categoria: GaleriaCategoria;
  legenda: string | null;
  status: "pendente" | "aprovada" | "recusada";
  motivo_recusa: string | null;
}

export function MinhasFotosCard() {
  const [loading, setLoading] = useState(true);
  const [fotos, setFotos] = useState<MinhaFoto[]>([]);
  const [meuBarbeiroId, setMeuBarbeiroId] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    fetch("/api/galeria?scope=minhas", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!active || !json) return;
        setFotos((json.fotos ?? []) as MinhaFoto[]);
        setMeuBarbeiroId((json.meuBarbeiroId as string | null) ?? null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tick]);

  if (loading || !meuBarbeiroId) return null;

  async function remover(id: string) {
    if (!window.confirm("Remover esta foto da sua galeria?")) return;
    const res = await fetch(`/api/galeria/${id}`, { method: "DELETE" });
    if (res.ok) setTick((t) => t + 1);
  }

  return (
    <section className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-ink">
            Minhas fotos de trabalho ({fotos.filter((f) => f.status !== "recusada").length}/{GALERIA_MAX_BARBEIRO})
          </h2>
          <p className="text-xs text-ink-muted">
            Envie seus melhores cortes direto do celular. Após aprovação do administrador, aparecem no link de agendamento.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setUploadOpen(true)}
          className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent hover:bg-accent-hover cursor-pointer"
        >
          <ImagePlus className="h-4 w-4" />
          Adicionar foto
        </button>
      </div>

      {fotos.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border-subtle bg-canvas/50 py-6 text-center text-xs text-ink-muted">
          Você ainda não enviou fotos de trabalhos.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {fotos.map((f) => (
            <div key={f.id} className="overflow-hidden rounded-xl border border-border-subtle bg-canvas">
              <div className="relative aspect-square">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={f.thumb_url || f.url}
                  alt={f.legenda || GALERIA_CATEGORIA_LABELS[f.categoria]}
                  className="h-full w-full object-cover"
                />
                <span
                  className={`absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 text-[9px] font-bold text-white ${
                    f.status === "aprovada"
                      ? "bg-emerald-700"
                      : f.status === "pendente"
                        ? "bg-amber-600"
                        : "bg-red-700"
                  }`}
                >
                  {f.status === "aprovada"
                    ? "No ar"
                    : f.status === "pendente"
                      ? "Aguardando"
                      : "Recusada"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-1 px-2 py-1.5 text-[11px]">
                <span className="truncate font-medium text-ink">
                  {f.legenda || GALERIA_CATEGORIA_LABELS[f.categoria]}
                </span>
                <button
                  type="button"
                  onClick={() => void remover(f.id)}
                  aria-label="Excluir foto"
                  className="p-1 text-ink-muted hover:text-danger-ink cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {loading && (
        <div className="flex items-center gap-2 text-xs text-ink-muted">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        </div>
      )}

      <GaleriaUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => setTick((t) => t + 1)}
        barbeiroId={meuBarbeiroId}
        titulo="Enviar foto de trabalho"
        enviaComoPendente
      />
    </section>
  );
}
