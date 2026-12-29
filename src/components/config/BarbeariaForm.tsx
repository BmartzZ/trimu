"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, ExternalLink, ImagePlus, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { formatPhoneBR } from "@/lib/phone";
import { slugify } from "@/lib/dates";
import { compressImageFile, validateImageFile } from "@/lib/image-client";
import { ImageCropperModal } from "@/components/ui/ImageCropperModal";
import { CANAIS_LINKS_RASTREIO } from "@/lib/constants";
import { clearDraft, loadDraft, saveDraft } from "@/lib/form-draft";
import { buildPartialPatch } from "@/lib/patch-diff";
import { emitSessionExpired } from "@/components/layout/SessionGuard";
import { CopyLinkButton } from "@/components/ui/CopyLinkButton";
import { GuiaTransicaoAgenda } from "@/components/clientes/GuiaTransicaoAgenda";
import { CanalLogo } from "@/components/ui/CanalLogo";
import { Select } from "@/components/ui/Select";
import { TrimuLogo } from "@/components/ui/TrimuLogo";
import type { Barbearia, CicloPagamento } from "@/types/database";

export function BarbeariaForm({
  barbearia,
  appUrl,
}: {
  barbearia: Barbearia;
  appUrl: string;
}) {
  const router = useRouter();
  const [nome, setNome] = useState(barbearia.nome);
  const [slug, setSlug] = useState(barbearia.slug);
  const [telefone, setTelefone] = useState(formatPhoneBR(barbearia.telefone_whatsapp));
  const [endereco, setEndereco] = useState(barbearia.endereco ?? "");
  const [intervaloGrade, setIntervaloGrade] = useState(
    String(barbearia.intervalo_grade_min)
  );
  const [antecedenciaMin, setAntecedenciaMin] = useState(
    String(barbearia.antecedencia_minima_min)
  );
  const [antecedenciaMax, setAntecedenciaMax] = useState(
    String(barbearia.antecedencia_maxima_dias)
  );
  const [diasSumido, setDiasSumido] = useState(String(barbearia.dias_cliente_sumido));
  const [cicloPagamento, setCicloPagamento] = useState<CicloPagamento>(
    barbearia.ciclo_pagamento === "mensal" ? "mensal" : "semanal"
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflito, setConflito] = useState<string | null>(null);
  const [expectedUpdatedAt, setExpectedUpdatedAt] = useState(barbearia.updated_at);
  const [baseline, setBaseline] = useState(() => ({
    nome: barbearia.nome,
    slug: barbearia.slug,
    telefone_whatsapp: formatPhoneBR(barbearia.telefone_whatsapp) || null,
    endereco: barbearia.endereco ?? null,
    intervalo_grade_min: barbearia.intervalo_grade_min,
    antecedencia_minima_min: barbearia.antecedencia_minima_min,
    antecedencia_maxima_dias: barbearia.antecedencia_maxima_dias,
    dias_cliente_sumido: barbearia.dias_cliente_sumido,
    ciclo_pagamento: (barbearia.ciclo_pagamento === "mensal"
      ? "mensal"
      : "semanal") as CicloPagamento,
  }));
  const [saved, setSaved] = useState(false);
  const [confirmSlugChange, setConfirmSlugChange] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const draftLoadedRef = useRef(false);
  const draftKey = `config-barbearia:${barbearia.id}`;
  const slugChanged = slug.trim() !== barbearia.slug;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const savedDraft = loadDraft<{
        nome: string;
        slug: string;
        telefone: string;
        endereco: string;
        intervaloGrade: string;
        antecedenciaMin: string;
        antecedenciaMax: string;
        diasSumido: string;
        cicloPagamento: CicloPagamento;
      }>(draftKey);
      draftLoadedRef.current = true;
      if (savedDraft) {
        const diff =
          savedDraft.nome !== barbearia.nome ||
          savedDraft.slug !== barbearia.slug ||
          savedDraft.telefone !== formatPhoneBR(barbearia.telefone_whatsapp) ||
          savedDraft.endereco !== (barbearia.endereco ?? "") ||
          savedDraft.intervaloGrade !== String(barbearia.intervalo_grade_min) ||
          savedDraft.antecedenciaMin !== String(barbearia.antecedencia_minima_min) ||
          savedDraft.antecedenciaMax !== String(barbearia.antecedencia_maxima_dias) ||
          savedDraft.diasSumido !== String(barbearia.dias_cliente_sumido) ||
          savedDraft.cicloPagamento !==
            (barbearia.ciclo_pagamento === "mensal" ? "mensal" : "semanal");
        if (diff) {
          setNome(savedDraft.nome);
          setSlug(savedDraft.slug);
          setTelefone(savedDraft.telefone);
          setEndereco(savedDraft.endereco);
          setIntervaloGrade(savedDraft.intervaloGrade);
          setAntecedenciaMin(savedDraft.antecedenciaMin);
          setAntecedenciaMax(savedDraft.antecedenciaMax);
          setDiasSumido(savedDraft.diasSumido);
          setCicloPagamento(savedDraft.cicloPagamento);
          setDraftRestored(true);
        } else {
          clearDraft(draftKey);
        }
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    draftKey,
    barbearia.nome,
    barbearia.slug,
    barbearia.telefone_whatsapp,
    barbearia.endereco,
    barbearia.intervalo_grade_min,
    barbearia.antecedencia_minima_min,
    barbearia.antecedencia_maxima_dias,
    barbearia.dias_cliente_sumido,
    barbearia.ciclo_pagamento,
  ]);

  useEffect(() => {
    if (!draftLoadedRef.current) return;
    const timer = window.setTimeout(() => {
      const diff =
        nome !== barbearia.nome ||
        slug !== barbearia.slug ||
        telefone !== formatPhoneBR(barbearia.telefone_whatsapp) ||
        endereco !== (barbearia.endereco ?? "") ||
        intervaloGrade !== String(barbearia.intervalo_grade_min) ||
        antecedenciaMin !== String(barbearia.antecedencia_minima_min) ||
        antecedenciaMax !== String(barbearia.antecedencia_maxima_dias) ||
        diasSumido !== String(barbearia.dias_cliente_sumido) ||
        cicloPagamento !==
          (barbearia.ciclo_pagamento === "mensal" ? "mensal" : "semanal");
      if (diff) {
        saveDraft(draftKey, {
          nome,
          slug,
          telefone,
          endereco,
          intervaloGrade,
          antecedenciaMin,
          antecedenciaMax,
          diasSumido,
          cicloPagamento,
        });
      } else {
        clearDraft(draftKey);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    draftKey,
    nome,
    slug,
    telefone,
    endereco,
    intervaloGrade,
    antecedenciaMin,
    antecedenciaMax,
    diasSumido,
    cicloPagamento,
    barbearia.nome,
    barbearia.slug,
    barbearia.telefone_whatsapp,
    barbearia.endereco,
    barbearia.intervalo_grade_min,
    barbearia.antecedencia_minima_min,
    barbearia.antecedencia_maxima_dias,
    barbearia.dias_cliente_sumido,
    barbearia.ciclo_pagamento,
  ]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(barbearia.logo_url);
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [capaUrl, setCapaUrl] = useState<string | null>(barbearia.capa_url ?? null);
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

  const linkPublico = `${appUrl.replace(/\/$/, "")}/${slug}`;

  async function optimizeLogoImage(file: File): Promise<File> {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      throw new Error("Use apenas imagens PNG, JPG ou WebP.");
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error("Escolha uma imagem original menor que 5 MB.");
    }

    const bitmap = await createImageBitmap(file);
    try {
      const size = 256;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Não foi possível processar a imagem.");

      // Corte central quadrado (cover) em 256×256 para manter proporção limpa
      const minSide = Math.min(bitmap.width, bitmap.height);
      const sx = (bitmap.width - minSide) / 2;
      const sy = (bitmap.height - minSide) / 2;
      ctx.drawImage(bitmap, sx, sy, minSide, minSide, 0, 0, size, size);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/webp", 0.85)
      );
      if (!blob) throw new Error("Falha ao compactar imagem.");
      return new File([blob], "logo.webp", { type: "image/webp" });
    } finally {
      bitmap.close();
    }
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const rawFile = e.target.files?.[0];
    e.target.value = "";
    if (!rawFile) return;

    setLogoError(null);
    setLogoBusy(true);
    try {
      const optimized = await optimizeLogoImage(rawFile);
      const fd = new FormData();
      fd.append("file", optimized);
      const res = await fetch("/api/config/logo", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        setLogoError(json.error ?? "Não foi possível enviar a logo.");
        return;
      }
      setLogoUrl(json.logo_url as string);
      router.refresh();
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : "Erro ao enviar.");
    } finally {
      setLogoBusy(false);
    }
  }

  async function handleLogoRemove() {
    setLogoError(null);
    setLogoBusy(true);
    try {
      const res = await fetch("/api/config/logo", { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) {
        setLogoError(json.error ?? "Não foi possível remover a logo.");
        return;
      }
      setLogoUrl(null);
      router.refresh();
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : "Erro ao remover.");
    } finally {
      setLogoBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (slugChanged && !confirmSlugChange) {
      setError(
        "Confirme que entendeu o impacto de alterar o endereço (slug) antes de salvar."
      );
      return;
    }
    setSaving(true);
    setError(null);
    setConflito(null);
    setSaved(false);

    const current = {
      nome,
      slug,
      telefone_whatsapp: telefone || null,
      endereco: endereco || null,
      intervalo_grade_min: Number(intervaloGrade),
      antecedencia_minima_min: Number(antecedenciaMin),
      antecedencia_maxima_dias: Number(antecedenciaMax),
      dias_cliente_sumido: Number(diasSumido),
      ciclo_pagamento: cicloPagamento,
    };

    const { patch, hasChanges } = buildPartialPatch(
      baseline as unknown as Record<string, unknown>,
      current as unknown as Record<string, unknown>
    );

    if (!hasChanges) {
      setSaving(false);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      return;
    }

    try {
      const res = await fetch("/api/config/barbearia", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...patch,
          expected_updated_at: expectedUpdatedAt,
        }),
      });

      if (res.status === 401) {
        emitSessionExpired();
        setError("Sua sessão expirou. Seu rascunho foi salvo — entre novamente.");
        return;
      }

      const payload = await res.json();
      if (res.status === 409 && payload.code === "CONFLITO_VERSAO") {
        setConflito(payload.error);
        return;
      }
      if (!res.ok) {
        setError(payload.error ?? "Não foi possível salvar.");
        return;
      }

      clearDraft(draftKey);
      setDraftRestored(false);
      setBaseline(current);
      if (payload.barbearia?.updated_at) {
        setExpectedUpdatedAt(payload.barbearia.updated_at);
      }
      setSaved(true);
      setConfirmSlugChange(false);
      router.refresh();
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Logo da barbearia */}
      <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-ink">
              Logo da barbearia
            </h2>
            <p className="text-xs text-ink-muted">
              Substitui apenas o ícone do topo para você, seus barbeiros e o link de agendamento.
            </p>
          </div>
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              logoUrl
                ? "border-success-border bg-success-bg text-success-ink"
                : "border-border-subtle bg-surface-muted text-ink-muted"
            }`}
          >
            {logoUrl ? "Logo própria ativa" : "Usando logo Trimu"}
          </span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleLogoUpload}
          className="hidden"
        />

        <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
          {/* Área principal de envio */}
          <div className="flex flex-col gap-4 rounded-xl border border-dashed border-border-subtle bg-canvas/60 p-4 sm:flex-row sm:items-center">
            <button
              type="button"
              disabled={logoBusy}
              onClick={() => fileInputRef.current?.click()}
              title="Clique para enviar uma imagem"
              className="group relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl transition hover:opacity-90 disabled:opacity-60 cursor-pointer"
            >
              <TrimuLogo
                size={64}
                subtitle={nome || barbearia.nome}
                logoUrl={logoUrl}
              />
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 transition group-hover:opacity-100">
                <ImagePlus className="h-5 w-5 text-white" />
              </span>
            </button>

            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={logoBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent transition hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
                >
                  {logoBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ImagePlus className="h-4 w-4" />
                  )}
                  {logoUrl ? "Trocar imagem" : "Escolher imagem"}
                </button>
                {logoUrl && (
                  <button
                    type="button"
                    disabled={logoBusy}
                    onClick={handleLogoRemove}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3.5 text-xs font-medium text-ink-muted transition hover:border-danger-border hover:bg-danger-bg hover:text-danger-ink disabled:opacity-60 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Voltar p/ Trimu
                  </button>
                )}
              </div>
              <p className="text-[11px] text-ink-muted">
                PNG, JPG ou WebP · ajustada automaticamente para{" "}
                <strong className="font-medium text-ink">256×256 px (até 500 KB)</strong>.
              </p>
            </div>
          </div>

          {/* Prévia real de como fica no menu */}
          <div className="flex flex-col justify-center rounded-xl border border-border-subtle bg-input px-4 py-3.5 space-y-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
              Prévia no topo do menu
            </span>
            <TrimuLogo
              size={36}
              showWordmark
              subtitle={nome || barbearia.nome}
              logoUrl={logoUrl}
            />
          </div>
        </div>

        {logoError && (
          <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-xs text-danger-ink">
            {logoError}
          </div>
        )}
      </div>

      {/* F7: Foto de capa exibida no topo do link público (/slug) */}
      <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Foto de capa (página pública)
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
              alt={`Capa da ${nome || barbearia.nome}`}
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

      <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm space-y-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Link de agendamento
          </p>
          <div className="mt-2.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex-1 truncate rounded-xl bg-canvas px-3.5 py-2.5 font-mono text-sm text-ink">
              {linkPublico}
            </p>
            <div className="flex items-center gap-2">
              <a
                href={`/${slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border-subtle bg-surface px-3.5 text-sm font-medium text-ink transition hover:bg-surface-muted"
              >
                <ExternalLink className="h-4 w-4 text-accent" />
                Abrir
              </a>
              <CopyLinkButton value={linkPublico} />
            </div>
          </div>
        </div>

        <div className="border-t border-border-subtle/80 pt-4 space-y-3">
          <div>
            <p className="text-xs font-semibold text-ink">
              Links com rastreio automático de origem
            </p>
            <p className="mt-0.5 text-xs text-ink-muted">
              Cole{" "}
              <code className="rounded bg-surface-muted px-1 py-0.5 font-mono text-[11px] text-ink">
                ?origem=insta
              </code>{" "}
              na bio do Instagram e{" "}
              <code className="rounded bg-surface-muted px-1 py-0.5 font-mono text-[11px] text-ink">
                ?origem=ads
              </code>{" "}
              nos anúncios pagos. Quem agendar por esses links já entra classificado no{" "}
              <strong>Painel de Controle</strong> automaticamente.
            </p>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {CANAIS_LINKS_RASTREIO.map((canal) => {
              const canalUrl = `${linkPublico}?origem=${canal.param}`;
              return (
                <div
                  key={canal.param}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-canvas/65 p-3 transition hover:border-border-strong"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <CanalLogo canal={canal.param} size={38} />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-ink">
                          {canal.label}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full border px-1.5 py-[1px] font-mono text-[10px] font-medium ${canal.badgeClass}`}
                        >
                          ?origem={canal.param}
                        </span>
                      </div>
                      <p className="truncate text-[11px] text-ink-muted">
                        {canal.ondeUsar}
                      </p>
                    </div>
                  </div>
                  <CopyLinkButton value={canalUrl} label="Copiar" />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <GuiaTransicaoAgenda showClientesLink compact />

      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:p-6"
      >
        {draftRestored && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-info-border bg-info-bg px-3.5 py-2.5 text-xs text-info-ink">
            <span>Rascunho não salvo restaurado automaticamente.</span>
            <button
              type="button"
              onClick={() => {
                clearDraft(draftKey);
                setDraftRestored(false);
                setNome(barbearia.nome);
                setSlug(barbearia.slug);
                setTelefone(formatPhoneBR(barbearia.telefone_whatsapp));
                setEndereco(barbearia.endereco ?? "");
                setIntervaloGrade(String(barbearia.intervalo_grade_min));
                setAntecedenciaMin(String(barbearia.antecedencia_minima_min));
                setAntecedenciaMax(String(barbearia.antecedencia_maxima_dias));
                setDiasSumido(String(barbearia.dias_cliente_sumido));
                setCicloPagamento(
                  barbearia.ciclo_pagamento === "mensal" ? "mensal" : "semanal"
                );
              }}
              className="font-semibold underline cursor-pointer"
            >
              Descartar rascunho
            </button>
          </div>
        )}
        {conflito && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning-border bg-warning-bg px-3.5 py-2.5 text-xs text-warning-ink">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {conflito}
            </span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-warning-border bg-surface px-2.5 font-semibold text-ink hover:bg-surface-muted cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Recarregar dados atuais
            </button>
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-sm text-danger-ink">
            {error}
          </div>
        )}
        {saved && (
          <div className="flex items-center gap-2 rounded-xl border border-success-border bg-success-bg px-3.5 py-2.5 text-sm text-success-ink">
            <Check className="h-4 w-4" />
            Dados da barbearia salvos com sucesso.
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="nome" className="block text-sm font-medium text-ink">
              Nome da barbearia
            </label>
            <input
              id="nome"
              required
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="slug" className="block text-sm font-medium text-ink">
              Endereço (slug)
            </label>
            <input
              id="slug"
              required
              value={slug}
              onChange={(e) => {
                setSlug(slugify(e.target.value));
                setConfirmSlugChange(false);
              }}
              className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 font-mono text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
            />
            {slugChanged && (
              <div className="mt-2 rounded-xl border border-warning-border bg-warning-bg/75 p-3 text-xs text-warning-ink space-y-2">
                <p className="flex items-start gap-2 leading-relaxed">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    Atenção: trocar de{" "}
                    <strong className="font-mono">/{barbearia.slug}</strong> para{" "}
                    <strong className="font-mono">/{slug || "..."}</strong> vai
                    quebrar todos os links já divulgados no Instagram, Google e
                    anúncios.
                  </span>
                </p>
                <label className="flex items-center gap-2 cursor-pointer font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={confirmSlugChange}
                    onChange={(e) => setConfirmSlugChange(e.target.checked)}
                    className="h-4 w-4 rounded accent-accent"
                  />
                  Entendi, vou atualizar os links divulgados depois.
                </label>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="telefone" className="block text-sm font-medium text-ink">
              WhatsApp da loja
            </label>
            <input
              id="telefone"
              type="tel"
              value={telefone}
              onChange={(e) => setTelefone(formatPhoneBR(e.target.value))}
              placeholder="(11) 99999-9999"
              className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="endereco" className="block text-sm font-medium text-ink">
              Endereço físico
            </label>
            <input
              id="endereco"
              value={endereco}
              onChange={(e) => setEndereco(e.target.value)}
              placeholder="Rua, número e bairro"
              className="h-11 w-full rounded-xl border border-border-subtle bg-input px-3.5 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15"
            />
          </div>
        </div>

        <hr className="border-border-subtle" />

        <div className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-ink">
              Regras da agenda e de retorno
            </h2>
            <p className="text-xs text-ink-muted">
              Esses 4 ajustes definem como os horários aparecem no link do cliente e quando alguém entra como &ldquo;sumido&rdquo; no painel.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas/70 p-4">
              <label htmlFor="intervalo" className="block text-sm font-medium text-ink">
                De quanto em quanto tempo mostrar horários
              </label>
              <Select
                id="intervalo"
                value={intervaloGrade}
                onChange={setIntervaloGrade}
                options={[
                  { value: "15", label: "A cada 15 minutos", subtitle: "Grade bem detalhada" },
                  { value: "20", label: "A cada 20 minutos" },
                  { value: "30", label: "A cada 30 minutos", subtitle: "Recomendado" },
                  { value: "45", label: "A cada 45 minutos" },
                  { value: "60", label: "A cada 1 hora" },
                ]}
              />
              <p className="text-xs leading-relaxed text-ink-muted">
                {(() => {
                  const step = Number(intervaloGrade) || 30;
                  const fmt = (m: number) =>
                    `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
                  return `No link do cliente, os horários aparecem como ${fmt(540)}, ${fmt(540 + step)}, ${fmt(540 + step * 2)}…`;
                })()}
              </p>
            </div>

            <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas/70 p-4">
              <label htmlFor="antMin" className="block text-sm font-medium text-ink">
                Antecedência mínima para agendar
              </label>
              <div className="flex h-11 items-center overflow-hidden rounded-xl border border-border-subtle bg-surface focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
                <input
                  id="antMin"
                  type="number"
                  min={0}
                  max={1440}
                  value={antecedenciaMin}
                  onChange={(e) => setAntecedenciaMin(e.target.value)}
                  className="h-full w-full bg-transparent px-3.5 text-sm tabular-nums text-ink focus:outline-none"
                />
                <span className="border-l border-border-subtle bg-surface-muted px-3 text-xs font-medium text-ink-muted select-none">
                  minutos
                </span>
              </div>
              <p className="text-xs leading-relaxed text-ink-muted">
                {(() => {
                  const min = Math.max(0, Number(antecedenciaMin) || 0);
                  if (min === 0) {
                    return "Sem trava: o cliente pode agendar para o próximo horário livre imediato.";
                  }
                  const total = 14 * 60 + min;
                  const h = Math.floor(total / 60) % 24;
                  const m = total % 60;
                  const proxDia = total >= 24 * 60 ? " do dia seguinte" : "";
                  return `Evita agendamento em cima da hora. Ex.: se agora são 14:00, o cliente só vê vagas a partir de ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}${proxDia}.`;
                })()}
              </p>
            </div>

            <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas/70 p-4">
              <label htmlFor="antMax" className="block text-sm font-medium text-ink">
                Até quantos dias à frente o cliente pode marcar
              </label>
              <div className="flex h-11 items-center overflow-hidden rounded-xl border border-border-subtle bg-surface focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
                <input
                  id="antMax"
                  type="number"
                  min={1}
                  max={180}
                  value={antecedenciaMax}
                  onChange={(e) => setAntecedenciaMax(e.target.value)}
                  className="h-full w-full bg-transparent px-3.5 text-sm tabular-nums text-ink focus:outline-none"
                />
                <span className="border-l border-border-subtle bg-surface-muted px-3 text-xs font-medium text-ink-muted select-none">
                  dias
                </span>
              </div>
              <p className="text-xs leading-relaxed text-ink-muted">
                Controla quantos dias aparecem no calendário do link. Ex.:{" "}
                <strong className="font-medium text-ink">
                  {Math.max(1, Number(antecedenciaMax) || 30)} dias
                </strong>{" "}
                evita que marquem muito longe e esqueçam.
              </p>
            </div>

            <div className="space-y-2 rounded-xl border border-border-subtle bg-canvas/70 p-4">
              <label htmlFor="sumido" className="block text-sm font-medium text-ink">
                Considerar cliente &ldquo;sumido&rdquo; após
              </label>
              <div className="flex h-11 items-center overflow-hidden rounded-xl border border-border-subtle bg-surface focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
                <input
                  id="sumido"
                  type="number"
                  min={7}
                  max={365}
                  value={diasSumido}
                  onChange={(e) => setDiasSumido(e.target.value)}
                  className="h-full w-full bg-transparent px-3.5 text-sm tabular-nums text-ink focus:outline-none"
                />
                <span className="border-l border-border-subtle bg-surface-muted px-3 text-xs font-medium text-ink-muted select-none">
                  dias
                </span>
              </div>
              <p className="text-xs leading-relaxed text-ink-muted">
                Se o cliente não voltar há mais de{" "}
                <strong className="font-medium text-ink">
                  {Math.max(7, Number(diasSumido) || 30)} dias
                </strong>
                , ele aparece na lista de resgate do <strong>Painel de Controle</strong>.
              </p>
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-border-subtle bg-canvas/70 p-4">
            <div>
              <p className="text-sm font-medium text-ink">
                Ciclo de fechamento de pagamentos (comissões)
              </p>
              <p className="mt-0.5 text-xs text-ink-muted">
                O Trimu avisa automaticamente no sino e no menu lateral{" "}
                <strong>1 dia antes</strong> do fechamento para lembrar de conferir e pagar a equipe.
              </p>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setCicloPagamento("semanal")}
                className={`rounded-xl border p-3.5 text-left transition active:scale-[0.99] cursor-pointer ${
                  cicloPagamento === "semanal"
                    ? "border-accent bg-accent-soft/75"
                    : "border-border-subtle bg-surface hover:border-border-strong"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-ink">Por semana</span>
                  {cicloPagamento === "semanal" && (
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-accent text-on-accent">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  Fecha todo domingo · lembrete automático no{" "}
                  <strong className="text-ink">sábado</strong>.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setCicloPagamento("mensal")}
                className={`rounded-xl border p-3.5 text-left transition active:scale-[0.99] cursor-pointer ${
                  cicloPagamento === "mensal"
                    ? "border-accent bg-accent-soft/75"
                    : "border-border-subtle bg-surface hover:border-border-strong"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-ink">Por mês</span>
                  {cicloPagamento === "mensal" && (
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-accent text-on-accent">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  Fecha no último dia do mês · lembrete automático na{" "}
                  <strong className="text-ink">véspera</strong>.
                </p>
              </button>
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-on-accent transition hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Salvar alterações
          </button>
        </div>
      </form>
    </div>
  );
}
