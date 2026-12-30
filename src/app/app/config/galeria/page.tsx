import Link from "next/link";
import { ExternalLink, Scissors, Users } from "lucide-react";
import { requireDono } from "@/lib/auth";
import { getRequestAppUrl } from "@/lib/url";
import { CopyLinkButton } from "@/components/ui/CopyLinkButton";
import { CapaEditorCard } from "@/components/config/CapaEditorCard";
import { GaleriaManager } from "@/components/galeria/GaleriaManager";

export const metadata = {
  title: "Página de agendamento",
};

export default async function ConfigGaleriaPage() {
  const ctx = await requireDono();
  const appUrl = await getRequestAppUrl();
  const linkPublico = `${appUrl.replace(/\/$/, "")}/${ctx.barbearia.slug}`;

  return (
    <div className="space-y-6">
      {/* Cabeçalho com atalho para ver o resultado na hora */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border-subtle bg-surface p-5 shadow-calm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-ink">
            Página de agendamento
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Personalize tudo o que seus clientes veem ao abrir o link{" "}
            <strong className="font-mono text-ink">/{ctx.barbearia.slug}</strong>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CopyLinkButton value={linkPublico} label="Copiar link" />
          <a
            href={`/${ctx.barbearia.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-bold text-on-accent transition hover:bg-accent-hover"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Abrir página pública
          </a>
        </div>
      </div>

      {/* Capa do topo do link público */}
      <CapaEditorCard
        barbeariaNome={ctx.barbearia.nome}
        initialCapaUrl={ctx.barbearia.capa_url ?? null}
      />

      {/* Galeria ("Nossos trabalhos", barbeiros e aprovação) */}
      <GaleriaManager />

      {/* Atalhos rápidos para os demais elementos da página pública */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Link
          href="/app/config/servicos"
          className="flex items-center gap-3 rounded-2xl border border-border-subtle bg-surface p-4 text-xs transition hover:border-accent/50"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
            <Scissors className="h-4 w-4" />
          </span>
          <div>
            <p className="font-semibold text-ink">Serviços e fotos de exemplo</p>
            <p className="text-ink-muted">Edite nomes, preços e miniaturas do Passo 1</p>
          </div>
        </Link>
        <Link
          href="/app/config/barbeiros"
          className="flex items-center gap-3 rounded-2xl border border-border-subtle bg-surface p-4 text-xs transition hover:border-accent/50"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-ink">
            <Users className="h-4 w-4" />
          </span>
          <div>
            <p className="font-semibold text-ink">Barbeiros e fotos de perfil</p>
            <p className="text-ink-muted">Gerencie a foto e os serviços de cada profissional</p>
          </div>
        </Link>
      </div>
    </div>
  );
}
