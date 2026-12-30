"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Check, ExternalLink, Link2, Loader2 } from "lucide-react";
import { slugify } from "@/lib/dates";
import { CopyLinkButton } from "@/components/ui/CopyLinkButton";

export function SlugEditorCard({
  appUrl,
  initialSlug,
}: {
  appUrl: string;
  initialSlug: string;
}) {
  const router = useRouter();
  const [slugAtual, setSlugAtual] = useState(initialSlug);
  const [slugInput, setSlugInput] = useState(initialSlug);
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState<
    "atual" | "disponivel" | "indisponivel" | "invalido" | "idle"
  >("atual");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);

  const cleanHost = appUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const linkPublico = `${appUrl.replace(/\/$/, "")}/${slugAtual}`;
  const alterado = slugInput !== slugAtual;

  useEffect(() => {
    if (!alterado || slugInput.length < 3) return;

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setChecking(true);
      fetch(`/api/config/slug-disponivel?slug=${encodeURIComponent(slugInput)}`, {
        signal: controller.signal,
        cache: "no-store",
      })
        .then((r) => r.json())
        .then((json) => {
          if (controller.signal.aborted) return;
          if (!json.valido) {
            setStatus("invalido");
            setStatusMsg(json.error ?? "Endereço inválido.");
          } else if (!json.disponivel) {
            setStatus("indisponivel");
            setStatusMsg(
              json.error ?? "Este link já está em uso por outra barbearia."
            );
          } else {
            setStatus("disponivel");
            setStatusMsg("Endereço disponível!");
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setStatus("idle");
            setStatusMsg(null);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setChecking(false);
        });
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [slugInput, alterado]);

  async function handleSalvar(e: React.FormEvent) {
    e.preventDefault();
    if (!alterado || status !== "disponivel") return;
    setSaving(true);
    setSavedOk(false);
    try {
      const res = await fetch("/api/config/barbearia", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: slugInput }),
      });
      const json = await res.json();
      if (!res.ok) {
        setStatus("indisponivel");
        setStatusMsg(json.error ?? "Não foi possível salvar o novo endereço.");
        return;
      }
      setSlugAtual(slugInput);
      setStatus("atual");
      setStatusMsg(null);
      setSavedOk(true);
      router.refresh();
    } catch {
      setStatus("invalido");
      setStatusMsg("Erro de conexão ao salvar o endereço.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight text-ink">
            <Link2 className="h-4 w-4 text-accent" />
            Página de agendamento
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Personalize o endereço, a capa e a galeria que seus clientes veem ao abrir seu link.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CopyLinkButton value={linkPublico} label="Copiar link" />
          <a
            href={`/${slugAtual}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent transition hover:bg-accent-hover"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Abrir página pública
          </a>
        </div>
      </div>

      {/* Editor do final do link */}
      <form
        onSubmit={handleSalvar}
        className="space-y-2 border-t border-border-subtle pt-4"
      >
        <label
          htmlFor="slug-pagina"
          className="block text-xs font-semibold uppercase tracking-wider text-ink-muted"
        >
          Endereço final do link de agendamento
        </label>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex flex-1 items-center overflow-hidden rounded-xl border border-border-subtle bg-input focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
            <span className="shrink-0 border-r border-border-subtle bg-surface-muted/60 px-3 py-2.5 text-xs text-ink-muted select-none">
              {cleanHost}/
            </span>
            <input
              id="slug-pagina"
              value={slugInput}
              onChange={(e) => {
                const next = slugify(e.target.value);
                setSavedOk(false);
                setSlugInput(next);
                if (next === slugAtual) {
                  setChecking(false);
                  setStatus("atual");
                  setStatusMsg(null);
                } else if (next.length < 3) {
                  setChecking(false);
                  setStatus("invalido");
                  setStatusMsg("O endereço deve ter pelo menos 3 caracteres.");
                } else {
                  setStatus("idle");
                  setStatusMsg(null);
                }
              }}
              placeholder="minha-barbearia"
              className="h-10 min-w-0 flex-1 bg-transparent px-3 text-sm font-semibold text-ink focus:outline-none"
            />
            {checking && (
              <Loader2 className="mr-3 h-4 w-4 shrink-0 animate-spin text-accent" />
            )}
          </div>
          <button
            type="submit"
            disabled={!alterado || checking || status !== "disponivel" || saving}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-solid px-4 text-xs font-bold text-on-solid transition hover:bg-solid-hover disabled:opacity-45 cursor-pointer"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Salvar endereço
          </button>
        </div>

        {statusMsg && (
          <p
            className={`flex items-center gap-1.5 text-xs font-medium ${
              status === "disponivel"
                ? "text-success-ink"
                : "text-danger-ink"
            }`}
          >
            {status === "disponivel" ? (
              <Check className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{statusMsg}</span>
          </p>
        )}

        {savedOk && !alterado && (
          <p className="flex items-center gap-1.5 text-xs font-medium text-success-ink">
            <Check className="h-3.5 w-3.5 shrink-0" />
            <span>Endereço atualizado! Lembre-se de atualizar o link na bio do Instagram e WhatsApp.</span>
          </p>
        )}

        <p className="text-[11px] text-ink-muted">
          Use apenas letras minúsculas, números e hífen (ex.: <span className="font-mono">voss-barber</span>). Se você alterar, o link antigo deixa de funcionar imediatamente.
        </p>
      </form>
    </div>
  );
}
