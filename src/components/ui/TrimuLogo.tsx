"use client";

import { useId, useState } from "react";

interface TrimuLogoProps {
  /** Tamanho do ícone quadrado em pixels */
  size?: number;
  /** Mostra a palavra "Trimmu." ao lado do ícone (mantida sempre para todos) */
  showWordmark?: boolean;
  /** Subtítulo opcional abaixo do wordmark (ex.: nome da barbearia) */
  subtitle?: string;
  /** URL opcional da logo customizada da barbearia (substitui apenas o ícone) */
  logoUrl?: string | null;
}

/**
 * Marca oficial Trimmu: monograma geométrico com a letra "T" lapidada.
 * Quando logoUrl está definido, substitui apenas o ícone — mantendo sempre a escrita "Trimmu.".
 */
export function TrimuLogo({
  size = 36,
  showWordmark = false,
  subtitle,
  logoUrl,
}: TrimuLogoProps) {
  const gradId = useId().replace(/:/g, "");
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const showCustom = Boolean(logoUrl && failedUrl !== logoUrl);

  const mark = showCustom ? (
    <span
      style={{ width: size, height: size }}
      className="relative flex shrink-0 overflow-hidden rounded-xl border border-accent/45 bg-surface-elevated shadow-xs"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={logoUrl!}
        alt={subtitle ? `Logo de ${subtitle}` : "Logo da barbearia"}
        className="h-full w-full object-cover"
        onError={() => setFailedUrl(logoUrl ?? null)}
      />
    </span>
  ) : (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Trimmu"
      className="shrink-0"
    >
      <defs>
        <linearGradient
          id={`trimu-bg-${gradId}`}
          x1="4"
          y1="4"
          x2="44"
          y2="44"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#1B2A4A" />
          <stop offset="100%" stopColor="#0D1629" />
        </linearGradient>
        <linearGradient
          id={`trimu-gold-${gradId}`}
          x1="10"
          y1="12"
          x2="38"
          y2="38"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#F0D8A3" />
          <stop offset="50%" stopColor="#D4AF6A" />
          <stop offset="100%" stopColor="#A9803B" />
        </linearGradient>
      </defs>

      <rect
        x="1.5"
        y="1.5"
        width="45"
        height="45"
        rx="12"
        fill={`url(#trimu-bg-${gradId})`}
        stroke={`url(#trimu-gold-${gradId})`}
        strokeOpacity="0.48"
        strokeWidth="1.5"
      />
      <path
        d="M11 13.5L13.5 11H37L34.5 16H11V13.5Z"
        fill={`url(#trimu-gold-${gradId})`}
      />
      <path d="M21 19.2H27V33.6L21 37V19.2Z" fill="#F4F6FA" />
      <path
        d="M28.6 19.2H31V31.4L28.6 32.8V19.2Z"
        fill={`url(#trimu-gold-${gradId})`}
        fillOpacity="0.92"
      />
      <path
        d="M14.2 21.5L16.2 19.2L18.2 21.5L16.2 23.8L14.2 21.5Z"
        fill={`url(#trimu-gold-${gradId})`}
        fillOpacity="0.85"
      />
    </svg>
  );

  if (!showWordmark) {
    return mark;
  }

  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {mark}
      <div className="min-w-0 leading-tight">
        <p className="truncate text-sm font-bold tracking-tight text-ink">
          Trimmu<span className="text-accent">.</span>
        </p>
        {subtitle && (
          <p className="truncate text-xs text-ink-muted">{subtitle}</p>
        )}
      </div>
    </div>
  );
}
