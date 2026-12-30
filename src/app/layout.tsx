import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const metadataBaseUrl =
  process.env.NEXT_PUBLIC_APP_URL?.trim() ||
  (process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : "http://127.0.0.1:3000");

export const metadata: Metadata = {
  metadataBase: new URL(metadataBaseUrl),
  title: {
    default: "Trimmu — Sua Barbearia. Seu Controle.",
    template: "%s | Trimmu",
  },
  description:
    "Sua Barbearia. Seu Controle. Agenda própria enxuta, fechamento rápido no celular, comissões automáticas e lucro líquido real.",
  openGraph: {
    title: "Trimmu — Sua Barbearia. Seu Controle.",
    description:
      "Agenda própria enxuta, fechamento rápido no celular, comissões automáticas e lucro líquido real.",
    type: "website",
    locale: "pt_BR",
  },
  twitter: {
    card: "summary_large_image",
    title: "Trimmu — Sua Barbearia. Seu Controle.",
    description:
      "Agenda própria enxuta, fechamento rápido no celular, comissões automáticas e lucro líquido real.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#09101d",
};

// Script síncrono mínimo para evitar flash de tema claro antes da hidratação.
// Padrão: sempre "dark" quando não há preferência salva.
const themeInitScript = `
(function() {
  try {
    var saved = localStorage.getItem('trimu-theme');
    var theme = saved === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', theme);
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      data-theme="dark"
      suppressHydrationWarning
      className={plusJakarta.variable}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="font-sans antialiased bg-canvas text-ink min-h-dvh">
        {children}
      </body>
    </html>
  );
}
