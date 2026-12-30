"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Check, Loader2, X } from "lucide-react";
import { formatPhoneBR } from "@/lib/phone";
import { useEscapeKey } from "@/hooks/useEscapeKey";

export interface UtmData {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  referrer?: string;
}

export function LeadModal({
  open,
  tipo,
  qtdInicial,
  varianteAb,
  origemUtm,
  onClose,
  onSuccess,
}: {
  open: boolean;
  tipo: "teste_gratis" | "personalizado";
  qtdInicial: number;
  varianteAb: "A" | "B";
  origemUtm: UtmData;
  onClose: () => void;
  onSuccess: (tipo: "teste_gratis" | "personalizado") => void;
}) {
  const [nome, setNome] = useState("");
  const [barbearia, setBarbearia] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [email, setEmail] = useState("");
  const [qtd, setQtd] = useState(String(Math.max(1, qtdInicial)));
  const [autorizado, setAutorizado] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEscapeKey(open, onClose);

  if (!open || typeof document === "undefined") return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!autorizado) {
      setError("Confirme que podemos falar com você para liberar seu acesso.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/marketing/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome,
          barbearia,
          whatsapp,
          email,
          qtd_barbeiros: Number(qtd) || 1,
          tipo_contato: tipo,
          autorizado_contato: true,
          variante_ab: varianteAb,
          origem_utm: origemUtm,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Não foi possível enviar agora.");
        return;
      }
      setDone(true);
      onSuccess(tipo);
    } catch {
      setError("Erro de conexão. Tente novamente em instantes.");
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-end justify-center bg-[#092629]/75 p-0 sm:items-center sm:p-4 backdrop-blur-[2px]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tipo === "personalizado" ? "Falar com nosso time" : "Começar teste grátis"}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl bg-[#FAF8F3] p-6 text-[#35332F] shadow-2xl sm:rounded-3xl"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#14555A]">
              {tipo === "personalizado" ? "Plano personalizado" : "Teste guiado · Etapa 1"}
            </p>
            <h3 className="font-display mt-1 text-2xl font-bold tracking-[-0.02em] text-[#0E3C40]">
              {tipo === "personalizado"
                ? "Falar com o nosso time"
                : "Começar teste grátis"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#35332F]/70 hover:bg-[#E5DCCB]/70 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {done ? (
          <div className="space-y-4 py-4 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#85CED1]/30 text-[#14555A]">
              <Check className="h-7 w-7" />
            </span>
            <h4 className="text-lg font-bold text-[#0E3C40]">Recebemos seu pedido!</h4>
            <p className="text-sm leading-relaxed text-[#35332F]/85">
              Nosso time vai chamar você no WhatsApp para liberar o acesso e
              ajudar nos primeiros passos da sua barbearia.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="h-11 w-full rounded-xl bg-[#14555A] text-sm font-bold text-[#FAF8F3] hover:bg-[#0E3C40] cursor-pointer"
            >
              Voltar para a página
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                {error}
              </div>
            )}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#35332F]">Seu nome</label>
              <input
                required
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex.: Rafael Souza"
                className="h-11 w-full rounded-xl border border-[#D4C9B6] bg-white px-3.5 text-sm text-[#35332F] focus:border-[#14555A] focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#35332F]">Nome da barbearia</label>
              <input
                required
                value={barbearia}
                onChange={(e) => setBarbearia(e.target.value)}
                placeholder="Ex.: Barbearia Central"
                className="h-11 w-full rounded-xl border border-[#D4C9B6] bg-white px-3.5 text-sm text-[#35332F] focus:border-[#14555A] focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#35332F]">WhatsApp</label>
                <input
                  required
                  type="tel"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(formatPhoneBR(e.target.value))}
                  placeholder="(11) 99999-9999"
                  className="h-11 w-full rounded-xl border border-[#D4C9B6] bg-white px-3 text-sm tabular-nums text-[#35332F] focus:border-[#14555A] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#35332F]">Profissionais</label>
                <input
                  required
                  type="number"
                  min={1}
                  max={500}
                  value={qtd}
                  onChange={(e) => setQtd(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[#D4C9B6] bg-white px-3 text-sm tabular-nums text-[#35332F] focus:border-[#14555A] focus:outline-none"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#35332F]">E-mail</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@barbearia.com"
                className="h-11 w-full rounded-xl border border-[#D4C9B6] bg-white px-3.5 text-sm text-[#35332F] focus:border-[#14555A] focus:outline-none"
              />
            </div>
            <label className="flex items-start gap-2.5 pt-1 text-xs leading-snug text-[#35332F]/85 cursor-pointer">
              <input
                type="checkbox"
                checked={autorizado}
                onChange={(e) => setAutorizado(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-[#14555A] shrink-0"
              />
              <span>
                Autorizo o time da Trimmu a entrar em contato pelo WhatsApp ou
                e-mail sobre este pedido. Consulte nossa{" "}
                <a
                  href="/privacidade"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#14555A] underline"
                >
                  Privacidade
                </a>
                .
              </span>
            </label>
            <button
              type="submit"
              disabled={saving}
              className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#14555A] text-sm font-bold text-[#FAF8F3] transition hover:bg-[#0E3C40] disabled:opacity-60 cursor-pointer"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {tipo === "personalizado" ? "Enviar pedido" : "Quero testar a Trimmu"}
            </button>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
}
