"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

const KEY = "trimmu_consent_ads";

export function CookieConsentBanner({
  onChange,
}: {
  onChange?: (accepted: boolean) => void;
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const cur = window.localStorage.getItem(KEY);
        if (!cur) setVisible(true);
        else onChange?.(cur === "granted");
      } catch {
        setVisible(false);
      }
    }, 600);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!visible) return null;

  function decide(val: "granted" | "denied") {
    try {
      window.localStorage.setItem(KEY, val);
    } catch {
      // ignora
    }
    setVisible(false);
    onChange?.(val === "granted");
  }

  return (
    <div className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-xl rounded-2xl border border-[#D4C9B6] bg-[#FAF8F3] p-4 text-xs text-[#35332F] shadow-2xl sm:right-auto">
      <p className="leading-relaxed">
        Usamos cookies simples para medir o que funciona nos anúncios e melhorar
        a Trimmu — sem vender seus dados. Saiba mais em{" "}
        <Link
          href="/privacidade"
          className="font-semibold text-[#14555A] underline"
        >
          Privacidade
        </Link>
        .
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => decide("granted")}
          className="h-9 rounded-lg bg-[#14555A] px-4 font-bold text-[#FAF8F3] hover:bg-[#0E3C40] cursor-pointer"
        >
          Aceitar
        </button>
        <button
          type="button"
          onClick={() => decide("denied")}
          className="h-9 rounded-lg border border-[#D4C9B6] bg-white px-4 font-semibold text-[#35332F] hover:bg-[#E5DCCB]/40 cursor-pointer"
        >
          Recusar medição
        </button>
      </div>
    </div>
  );
}
