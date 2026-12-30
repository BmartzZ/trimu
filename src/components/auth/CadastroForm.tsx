"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatPhoneBR } from "@/lib/phone";
import { slugify } from "@/lib/dates";

const noopSubscribe = () => () => {};
const getClientHostPrefix = () => `${window.location.host}/`;
const getServerHostPrefix = () => "/";

export function CadastroForm({ disabled }: { disabled?: boolean }) {
  const router = useRouter();

  const [nomeDono, setNomeDono] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [nomeBarbearia, setNomeBarbearia] = useState("");
  const [slug, setSlug] = useState("");
  const [slugManual, setSlugManual] = useState(false);
  const [telefoneWhatsapp, setTelefoneWhatsapp] = useState("");
  const [compartilharFaturamento, setCompartilharFaturamento] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hostPrefix = useSyncExternalStore(
    noopSubscribe,
    getClientHostPrefix,
    getServerHostPrefix
  );

  function handleNomeBarbeariaChange(val: string) {
    setNomeBarbearia(val);
    if (!slugManual) {
      setSlug(slugify(val));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/cadastro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nomeDono,
          email,
          password,
          nomeBarbearia,
          slug,
          telefoneWhatsapp,
          compartilharFaturamento,
        }),
      });

      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error ?? "Não foi possível concluir o cadastro.");
        return;
      }

      // Autentica automaticamente após criar a barbearia e o perfil dono
      const supabase = createClient();
      const { error: loginError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (loginError) {
        router.push("/login");
        return;
      }

      router.push("/app/config/barbearia");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao cadastrar.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-sm text-danger-ink">
          {error}
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="nomeDono" className="block text-sm font-medium text-ink">
          Seu nome (conta de gestão / dono)
        </label>
        <input
          id="nomeDono"
          type="text"
          required
          disabled={disabled || loading}
          value={nomeDono}
          onChange={(e) => setNomeDono(e.target.value)}
          placeholder="Ex.: Carlos Alberto"
          className="h-12 w-full rounded-xl border border-border-subtle bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:opacity-60"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="email" className="block text-sm font-medium text-ink">
            E-mail
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            disabled={disabled || loading}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="dono@barbearia.com"
            className="h-12 w-full rounded-xl border border-border-subtle bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:opacity-60"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="password" className="block text-sm font-medium text-ink">
            Senha
          </label>
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={6}
            disabled={disabled || loading}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mínimo 8 caracteres"
            className="h-12 w-full rounded-xl border border-border-subtle bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:opacity-60"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="nomeBarbearia" className="block text-sm font-medium text-ink">
          Nome da barbearia
        </label>
        <input
          id="nomeBarbearia"
          type="text"
          required
          disabled={disabled || loading}
          value={nomeBarbearia}
          onChange={(e) => handleNomeBarbeariaChange(e.target.value)}
          placeholder="Ex.: Barbearia Navalha de Ouro"
          className="h-12 w-full rounded-xl border border-border-subtle bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:opacity-60"
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="slug" className="block text-sm font-medium text-ink">
          Endereço do link de agendamento
        </label>
        <div className="flex h-12 items-center overflow-hidden rounded-xl border border-border-subtle bg-surface focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
          <span className="max-w-[55%] truncate border-r border-border-subtle bg-surface-muted px-3 text-sm text-ink-muted select-none">
            {hostPrefix}
          </span>
          <input
            id="slug"
            type="text"
            required
            disabled={disabled || loading}
            value={slug}
            onChange={(e) => {
              setSlugManual(true);
              setSlug(slugify(e.target.value));
            }}
            placeholder="navalha-de-ouro"
            className="h-full w-full bg-transparent px-3 text-sm text-ink placeholder:text-ink-muted/70 focus:outline-none"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="telefone" className="block text-sm font-medium text-ink">
          WhatsApp da barbearia <span className="font-normal text-ink-muted">(opcional)</span>
        </label>
        <input
          id="telefone"
          type="tel"
          disabled={disabled || loading}
          value={telefoneWhatsapp}
          onChange={(e) => setTelefoneWhatsapp(formatPhoneBR(e.target.value))}
          placeholder="(11) 99999-9999"
          className="h-12 w-full rounded-xl border border-border-subtle bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:opacity-60"
        />
      </div>

      <label className="flex items-start gap-3 rounded-xl border border-border-subtle bg-canvas/60 p-3.5 cursor-pointer">
        <input
          type="checkbox"
          checked={compartilharFaturamento}
          disabled={disabled || loading}
          onChange={(e) => setCompartilharFaturamento(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 rounded accent-accent cursor-pointer"
        />
        <span className="space-y-0.5 text-xs leading-relaxed text-ink-muted">
          <span className="block font-semibold text-ink">
            Ativar comparativos e acompanhamento financeiro{" "}
            <span className="font-normal text-ink-muted">(opcional)</span>
          </span>
          Permite que a Trimmu use de forma confidencial apenas os totais de
          faturamento (R$) para gerar comparativos do setor, alertas e
          recomendações para a sua barbearia. Você pode desligar quando quiser.{" "}
          <strong className="font-medium text-ink">
            Dados de clientes nunca são compartilhados.
          </strong>
        </span>
      </label>

      <button
        type="submit"
        disabled={disabled || loading}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent transition hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin" />}
        Criar barbearia e entrar
      </button>
    </form>
  );
}
