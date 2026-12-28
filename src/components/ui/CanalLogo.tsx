"use client";

export function CanalLogo({
  canal,
  size = 34,
}: {
  canal: string;
  size?: number;
}) {
  const s = `${size}px`;

  if (canal === "insta" || canal === "instagram") {
    return (
      <span
        style={{ width: s, height: s }}
        className="flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-tr from-[#f58529] via-[#dd2a7b] to-[#8134af] shadow-sm"
        aria-hidden
      >
        <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none">
          <rect
            x="3"
            y="3"
            width="18"
            height="18"
            rx="5"
            stroke="#FFFFFF"
            strokeWidth="2.1"
          />
          <circle
            cx="12"
            cy="12"
            r="4.2"
            stroke="#FFFFFF"
            strokeWidth="2.1"
          />
          <circle cx="17.4" cy="6.6" r="1.3" fill="#FFFFFF" />
        </svg>
      </span>
    );
  }

  if (canal === "google") {
    return (
      <span
        style={{ width: s, height: s }}
        className="flex shrink-0 items-center justify-center rounded-xl border border-border-subtle/60 bg-white shadow-sm"
        aria-hidden
      >
        <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]">
          <path
            fill="#4285F4"
            d="M21.6 12.23c0-.68-.06-1.36-.18-2.02H12v3.83h5.39a4.61 4.61 0 0 1-2 3.02v2.5h3.23c1.89-1.74 2.98-4.3 2.98-7.33Z"
          />
          <path
            fill="#34A853"
            d="M12 22c2.7 0 4.97-.9 6.62-2.44l-3.23-2.5c-.9.6-2.05.96-3.39.96-2.6 0-4.81-1.76-5.6-4.12H3.07v2.58A10 10 0 0 0 12 22Z"
          />
          <path
            fill="#FBBC05"
            d="M6.4 13.9a6 6 0 0 1 0-3.8V7.52H3.07a10 10 0 0 0 0 8.96l3.33-2.58Z"
          />
          <path
            fill="#EA4335"
            d="M12 5.98c1.47 0 2.79.5 3.83 1.5l2.87-2.87C16.96 2.99 14.7 2 12 2a10 10 0 0 0-8.93 5.52L6.4 10.1c.79-2.36 3-4.12 5.6-4.12Z"
          />
        </svg>
      </span>
    );
  }

  if (canal === "ads") {
    return (
      <span
        style={{ width: s, height: s }}
        className="flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563eb] via-[#1d4ed8] to-[#0f172a] shadow-sm ring-1 ring-accent/40"
        aria-hidden
      >
        <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none">
          <path
            d="M4 10.5h3.2L16.8 6v12L7.2 13.5H4a1.5 1.5 0 0 1-1.5-1.5v0A1.5 1.5 0 0 1 4 10.5Z"
            stroke="#F4D392"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M7.5 13.8 8.9 18a1.2 1.2 0 0 0 1.15.84h.4a1.2 1.2 0 0 0 1.14-1.56l-.84-2.7"
            stroke="#FFFFFF"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M19.5 9.5a3.5 3.5 0 0 1 0 5"
            stroke="#F4D392"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </span>
    );
  }

  // Indicação
  return (
    <span
      style={{ width: s, height: s }}
      className="flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#d4af6a] to-[#a67c37] shadow-sm"
      aria-hidden
    >
      <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none">
        <path
          d="M16 19v-1.2a3.3 3.3 0 0 0-3.3-3.3H7.3A3.3 3.3 0 0 0 4 17.8V19"
          stroke="#0B1322"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <circle cx="10" cy="8.5" r="3" stroke="#0B1322" strokeWidth="2.1" />
        <path
          d="M18.5 8.5v4M16.5 10.5h4"
          stroke="#0B1322"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
