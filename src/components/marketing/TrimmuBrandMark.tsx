import { useId } from "react";

/**
 * Marca oficial Trimmu na paleta do PDF de Marca (Petróleo + Aqua Splash).
 * Monograma geométrico com a letra "T" lapidada em corte de navalha/tesoura.
 */
export function TrimmuBrandMark({
  size = 36,
  showWordmark = true,
  variant = "dark",
  provisionalLabel,
  className = "",
}: {
  size?: number;
  showWordmark?: boolean;
  variant?: "light" | "dark";
  provisionalLabel?: string;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const isLight = variant === "light";

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Trimmu"
        className={`shrink-0 ${
          isLight
            ? "drop-shadow-[0_4px_12px_rgba(20,85,90,0.16)]"
            : "drop-shadow-[0_4px_14px_rgba(133,206,209,0.22)]"
        }`}
      >
        <defs>
          <linearGradient id={`tm-bg-${uid}`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#14555A" />
            <stop offset="100%" stopColor="#092629" />
          </linearGradient>
          <linearGradient id={`tm-aqua-${uid}`} x1="12" y1="10" x2="54" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#B8EAEC" />
            <stop offset="55%" stopColor="#85CED1" />
            <stop offset="100%" stopColor="#58A8AC" />
          </linearGradient>
        </defs>
        {/* Monograma oficial "T" lapidado (mesma geometria da marca Trimmu) na paleta Petróleo + Aqua Splash */}
        <rect
          x="2"
          y="2"
          width="60"
          height="60"
          rx="16"
          fill={`url(#tm-bg-${uid})`}
          stroke={`url(#tm-aqua-${uid})`}
          strokeOpacity={isLight ? "0.45" : "0.6"}
          strokeWidth="2"
        />
        <g transform="translate(0 0) scale(1.3333)">
          {/* Barra superior lapidada em ângulo de lâmina */}
          <path
            d="M11 13.5L13.5 11H37L34.5 16H11V13.5Z"
            fill={`url(#tm-aqua-${uid})`}
          />
          {/* Haste principal em branco suave */}
          <path
            d="M21 19.2H27V33.6L21 37V19.2Z"
            fill="#FAF8F3"
          />
          {/* Friso lateral de precisão em Aqua */}
          <path
            d="M28.6 19.2H31V31.4L28.6 32.8V19.2Z"
            fill={`url(#tm-aqua-${uid})`}
            fillOpacity="0.92"
          />
          {/* Losango assinatura à esquerda */}
          <path
            d="M14.2 21.5L16.2 19.2L18.2 21.5L16.2 23.8L14.2 21.5Z"
            fill={`url(#tm-aqua-${uid})`}
            fillOpacity="0.9"
          />
        </g>
      </svg>

      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span
            className={`font-display text-[1.25rem] font-extrabold tracking-[-0.03em] ${
              isLight ? "text-[#14555A]" : "text-[#FAF8F3]"
            }`}
          >
            Trimmu<span className="text-[#85CED1]">.</span>
          </span>
          {provisionalLabel && (
            <span
              className={`mt-1 text-[9.5px] font-medium tracking-wide ${
                isLight ? "text-[#35332F]/60" : "text-[#FAF8F3]/60"
              }`}
            >
              {provisionalLabel}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
