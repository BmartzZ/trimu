"use client";

import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ImagePlus,
  Loader2,
  Trash2,
  X,
} from "lucide-react";
import {
  GALERIA_CATEGORIA_LABELS,
  GALERIA_MAX_BARBEIRO,
  GALERIA_MAX_LOJA,
  type GaleriaCategoria,
} from "@/lib/galeria-rules";
import { Switch } from "@/components/ui/Switch";
import { ModalConfirmarExclusao } from "@/components/ui/ModalConfirmarExclusao";
import { GaleriaUploadModal } from "@/components/galeria/GaleriaUploadModal";

interface FotoRow {
  id: string;
  barbeiro_id: string | null;
  url: string;
  thumb_url: string;
  imagem_antes_url: string | null;
  categoria: GaleriaCategoria;
  legenda: string | null;
  ordem: number;
  status: "pendente" | "aprovada" | "recusada";
  motivo_recusa: string | null;
  autorizacao_redes: boolean;
  created_at: string;
}

interface BarbeiroResumo {
  id: string;
  nome: string;
  apelido: string | null;
  ativo: boolean;
}

export function GaleriaManager() {
  const [loading, setLoading] = useState(true);
  const [migrationPendente, setMigrationPendente] = useState(false);
  const [galeriaAtiva, setGaleriaAtiva] = useState(false);
  const [savingCfg, setSavingCfg] = useState(false);
  const [fotos, setFotos] = useState<FotoRow[]>([]);
  const [barbeiros, setBarbeiros] = useState<BarbeiroResumo[]>([]);
  const [aba, setAba] = useState<"loja" | "barbeiro" | "pendentes">("loja");
  const [selectedBarberId, setSelectedBarberId] = useState<string>("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [excluindoFoto, setExcluindoFoto] = useState<FotoRow | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    fetch("/api/galeria", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (!active) return;
        setMigrationPendente(Boolean(json.migrationPendente));
        setGaleriaAtiva(Boolean(json.galeriaAtiva));
        setFotos((json.fotos ?? []) as FotoRow[]);
        const barbs = (json.barbeiros ?? []) as BarbeiroResumo[];
        setBarbeiros(barbs);
        if (barbs.length > 0) {
          setSelectedBarberId((prev) => prev || barbs[0].id);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tick]);

  async function toggleGaleria(val: boolean) {
    setSavingCfg(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/galeria/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ galeria_ativa: val }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback(json.error ?? "Erro ao atualizar.");
        return;
      }
      setGaleriaAtiva(Boolean(json.galeria_ativa));
    } finally {
      setSavingCfg(false);
    }
  }

  async function moderar(id: string, status: "aprovada" | "recusada") {
    const motivo =
      status === "recusada"
        ? window.prompt("Motivo da recusa (ex.: falta de autorização, outra pessoa aparecendo):")
        : null;
    if (status === "recusada" && motivo === null) return;

    const res = await fetch(`/api/galeria/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, motivo_recusa: motivo || undefined }),
    });
    if (res.ok) setTick((t) => t + 1);
  }

  async function reordenar(lista: FotoRow[], idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= lista.length) return;
    const a = lista[idx];
    const b = lista[target];
    await Promise.all([
      fetch(`/api/galeria/${a.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ordem: target }),
      }),
      fetch(`/api/galeria/${b.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ordem: idx }),
      }),
    ]);
    setTick((t) => t + 1);
  }

  async function confirmarExclusao() {
    if (!excluindoFoto) return;
    await fetch(`/api/galeria/${excluindoFoto.id}`, { method: "DELETE" });
    setExcluindoFoto(null);
    setTick((t) => t + 1);
  }

  const fotosLoja = fotos
    .filter((f) => f.barbeiro_id === null && f.status !== "recusada")
    .sort((a, b) => a.ordem - b.ordem);
  const fotosPendentes = fotos.filter((f) => f.status === "pendente");
  const fotosBarbeiro = fotos
    .filter((f) => f.barbeiro_id === selectedBarberId && f.status !== "recusada")
    .sort((a, b) => a.ordem - b.ordem);

  const listaAtual =
    aba === "loja" ? fotosLoja : aba === "pendentes" ? fotosPendentes : fotosBarbeiro;

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-border-subtle bg-surface p-6 text-sm text-ink-muted">
        <Loader2 className="h-4 w-4 animate-spin text-accent" />
        Carregando galeria...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {migrationPendente && (
        <div className="rounded-xl border border-warning-border bg-warning-bg/75 px-4 py-3 text-xs text-warning-ink">
          Execute a migration <strong className="font-mono">0024_galeria_etapa1.sql</strong> no SQL Editor do Supabase para ativar a galeria.
        </div>
      )}

      {feedback && (
        <div className="rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-xs text-danger-ink">
          {feedback}
        </div>
      )}

      {/* Liga / desliga */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm">
        <div>
          <h2 className="text-base font-bold text-ink">
            Galeria de trabalhos no link de agendamento
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Quando desligada ou sem fotos aprovadas, o espaço some automaticamente sem deixar área vazia.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {savingCfg && <Loader2 className="h-4 w-4 animate-spin text-accent" />}
          <Switch
            checked={galeriaAtiva}
            disabled={savingCfg || migrationPendente}
            onChange={(v) => void toggleGaleria(v)}
            label="Ativar galeria no link de agendamento"
          />
        </div>
      </div>

      {/* Abas */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-1 rounded-xl border border-border-subtle bg-surface p-1 text-xs">
          <button
            type="button"
            onClick={() => setAba("loja")}
            className={`rounded-lg px-3 py-1.5 font-semibold transition cursor-pointer ${
              aba === "loja" ? "bg-accent text-on-accent" : "text-ink-muted hover:text-ink"
            }`}
          >
            Nossos trabalhos ({fotosLoja.length}/{GALERIA_MAX_LOJA})
          </button>
          <button
            type="button"
            onClick={() => setAba("barbeiro")}
            className={`rounded-lg px-3 py-1.5 font-semibold transition cursor-pointer ${
              aba === "barbeiro" ? "bg-accent text-on-accent" : "text-ink-muted hover:text-ink"
            }`}
          >
            Por barbeiro
          </button>
          <button
            type="button"
            onClick={() => setAba("pendentes")}
            className={`rounded-lg px-3 py-1.5 font-semibold transition cursor-pointer ${
              aba === "pendentes"
                ? "bg-warning-ink text-white"
                : fotosPendentes.length > 0
                  ? "bg-warning-bg text-warning-ink"
                  : "text-ink-muted hover:text-ink"
            }`}
          >
            Aguardando aprovação ({fotosPendentes.length})
          </button>
        </div>

        {aba !== "pendentes" && (
          <button
            type="button"
            disabled={migrationPendente || (aba === "barbeiro" && !selectedBarberId)}
            onClick={() => setUploadOpen(true)}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
          >
            <ImagePlus className="h-4 w-4" />
            Adicionar foto
          </button>
        )}
      </div>

      {aba === "barbeiro" && barbeiros.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {barbeiros.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setSelectedBarberId(b.id)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                selectedBarberId === b.id
                  ? "border-accent bg-accent-soft text-accent-ink"
                  : "border-border-subtle bg-input text-ink-muted hover:text-ink"
              }`}
            >
              {b.apelido || b.nome}{!b.ativo ? " (desativado)" : ""} (
              {fotos.filter((f) => f.barbeiro_id === b.id && f.status !== "recusada").length}/
              {GALERIA_MAX_BARBEIRO})
            </button>
          ))}
        </div>
      )}

      {/* Grade de fotos */}
      {listaAtual.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border-subtle bg-surface p-10 text-center text-sm text-ink-muted">
          {aba === "pendentes"
            ? "Nenhuma foto aguardando aprovação."
            : "Nenhuma foto adicionada ainda. Clique em \"Adicionar foto\" para começar."}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {listaAtual.map((foto, idx) => (
            <div
              key={foto.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-calm"
            >
              <div className="relative aspect-square bg-canvas">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={foto.thumb_url || foto.url}
                  alt={foto.legenda || GALERIA_CATEGORIA_LABELS[foto.categoria]}
                  className="h-full w-full object-cover"
                />
                {foto.imagem_antes_url && (
                  <span className="absolute left-2 top-2 rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-bold text-white">
                    Antes/Depois
                  </span>
                )}
                {foto.status === "pendente" && (
                  <span className="absolute right-2 top-2 rounded-md bg-warning-ink px-2 py-0.5 text-[10px] font-bold text-white">
                    Pendente
                  </span>
                )}
              </div>
              <div className="flex flex-1 flex-col justify-between gap-2 p-3 text-xs">
                <div>
                  <p className="font-semibold text-ink">
                    {GALERIA_CATEGORIA_LABELS[foto.categoria]}
                  </p>
                  {foto.legenda && (
                    <p className="truncate text-ink-muted">{foto.legenda}</p>
                  )}
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    <span className="rounded bg-success-bg px-1.5 py-0.5 text-[9px] font-semibold text-success-ink">
                      Trimmu OK
                    </span>
                    {foto.autorizacao_redes && (
                      <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[9px] font-semibold text-accent-ink">
                        Redes OK
                      </span>
                    )}
                  </div>
                </div>

                {aba === "pendentes" ? (
                  <div className="flex gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => void moderar(foto.id, "aprovada")}
                      className="flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-success-bg text-[11px] font-bold text-success-ink hover:opacity-90 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Aprovar
                    </button>
                    <button
                      type="button"
                      onClick={() => void moderar(foto.id, "recusada")}
                      className="flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-danger-border bg-danger-bg text-[11px] font-bold text-danger-ink hover:opacity-90 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                      Recusar
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-1 border-t border-border-subtle pt-2">
                    <div className="flex gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => void reordenar(listaAtual, idx, -1)}
                        aria-label="Mover para cima"
                        className="rounded p-1 text-ink-muted hover:bg-surface-muted disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === listaAtual.length - 1}
                        onClick={() => void reordenar(listaAtual, idx, 1)}
                        aria-label="Mover para baixo"
                        className="rounded p-1 text-ink-muted hover:bg-surface-muted disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setExcluindoFoto(foto)}
                      aria-label="Excluir foto"
                      className="rounded p-1 text-ink-muted hover:bg-danger-bg hover:text-danger-ink cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <GaleriaUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => setTick((t) => t + 1)}
        barbeiroId={aba === "barbeiro" ? selectedBarberId || null : null}
        titulo={
          aba === "barbeiro"
            ? "Adicionar foto ao barbeiro"
            : "Adicionar foto em Nossos trabalhos"
        }
      />

      {excluindoFoto && (
        <ModalConfirmarExclusao
          open={Boolean(excluindoFoto)}
          titulo="Remover foto da galeria"
          descricao="Esta foto será removida imediatamente do link de agendamento e do armazenamento. O registro ficará salvo na auditoria."
          itens={[excluindoFoto.legenda || GALERIA_CATEGORIA_LABELS[excluindoFoto.categoria]]}
          textoBotaoConfirmar="Remover foto"
          onClose={() => setExcluindoFoto(null)}
          onConfirm={() => void confirmarExclusao()}
        />
      )}
    </div>
  );
}
