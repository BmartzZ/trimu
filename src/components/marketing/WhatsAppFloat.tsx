"use client";

import { useEffect, useState } from "react";
import { MessageCircle, X } from "lucide-react";
import { estaNoHorarioAtendimento } from "@/lib/marketing-config";

export function WhatsAppFloat({
  whatsapp,
  horarioTexto,
  inicioHora,
  fimHora,
  hideMobileBar,
  onClickTeste,
  onTrackWhatsApp,
}: {
  whatsapp: string;
  horarioTexto: string;
  inicioHora: number;
  fimHora: number;
  hideMobileBar: boolean;
  onClickTeste: () => void;
  onTrackWhatsApp: (motivo: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [noHorario, setNoHorario] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setNoHorario(estaNoHorarioAtendimento(new Date(), inicioHora, fimHora));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [inicioHora, fimHora]);

  const digits = whatsapp.replace(/\D/g, "");
  const buildHref = (msg: string) =>
    digits
      ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`
      : null;

  const vendasHref = buildHref("Oi! Quero conhecer a Trimmu.");
  const suporteHref = buildHref("Olá! Preciso de suporte na Trimmu.");

  function handleEscolha(tipo: "vendas" | "suporte") {
    onTrackWhatsApp(tipo);
    setOpen(false);
    const href = tipo === "vendas" ? vendasHref : suporteHref;
    if (!href) {
      onClickTeste();
    }
  }

  return (
    <>
      {/* Botão flutuante desktop (e mobile quando barra inferior está oculta) */}
      <div className="fixed bottom-20 right-4 z-40 sm:bottom-6 sm:right-6">
        {open && (
          <div className="mb-3 w-72 rounded-2xl border border-[#E5DCCB] bg-[#FAF8F3] p-4 text-[#35332F] shadow-2xl">
            <div className="flex items-start justify-between gap-2 pb-2">
              <div>
                <p className="text-sm font-bold text-[#0E3C40]">Fale no WhatsApp</p>
                <p className="text-[11px] text-[#35332F]/75">{horarioTexto}</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fechar WhatsApp"
                className="rounded-lg p-1 text-[#35332F]/60 hover:bg-[#E5DCCB]/70 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!noHorario && (
              <p className="mb-3 rounded-lg bg-[#E5DCCB]/70 px-2.5 py-1.5 text-[11px] text-[#35332F]">
                Estamos fora do horário agora — deixe sua mensagem que respondemos logo no próximo expediente.
              </p>
            )}

            <div className="space-y-2">
              {vendasHref ? (
                <a
                  href={vendasHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => handleEscolha("vendas")}
                  className="block rounded-xl bg-[#1FA855] px-3.5 py-2.5 text-center text-xs font-bold text-white hover:bg-[#198e47] transition"
                >
                  Oi! Quero conhecer a Trimmu.
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => handleEscolha("vendas")}
                  className="w-full rounded-xl bg-[#1FA855] px-3.5 py-2.5 text-xs font-bold text-white hover:bg-[#198e47] cursor-pointer"
                >
                  Oi! Quero conhecer a Trimmu.
                </button>
              )}
              {suporteHref ? (
                <a
                  href={suporteHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => handleEscolha("suporte")}
                  className="block rounded-xl border border-[#D4C9B6] bg-white px-3.5 py-2 text-center text-xs font-semibold text-[#35332F] hover:bg-[#E5DCCB]/40 transition"
                >
                  Preciso de suporte
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => handleEscolha("suporte")}
                  className="w-full rounded-xl border border-[#D4C9B6] bg-white px-3.5 py-2 text-xs font-semibold text-[#35332F] hover:bg-[#E5DCCB]/40 cursor-pointer"
                >
                  Preciso de suporte
                </button>
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Abrir WhatsApp da Trimmu"
          className="hidden h-14 w-14 items-center justify-center rounded-full bg-[#1FA855] text-white shadow-xl transition hover:scale-105 hover:bg-[#198e47] sm:flex cursor-pointer"
        >
          <MessageCircle className="h-6 w-6" />
        </button>
      </div>

      {/* Barra fixa mobile (some automaticamente quando outro CTA principal está visível) */}
      <div
        className={`fixed inset-x-0 bottom-0 z-30 border-t border-[#E5DCCB] bg-[#FAF8F3]/95 px-3 py-2.5 backdrop-blur-md transition-transform duration-300 sm:hidden ${
          hideMobileBar ? "translate-y-full pointer-events-none" : "translate-y-0"
        }`}
      >
        <div className="mx-auto flex max-w-md items-center gap-2">
          <button
            type="button"
            onClick={onClickTeste}
            className="h-11 flex-1 rounded-xl bg-[#14555A] text-xs font-bold text-[#FAF8F3] active:scale-[0.99] cursor-pointer"
          >
            Começar teste grátis
          </button>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label="WhatsApp"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#1FA855] text-white cursor-pointer"
          >
            <MessageCircle className="h-5 w-5" />
          </button>
        </div>
      </div>
    </>
  );
}
