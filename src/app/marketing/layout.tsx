import { Bricolage_Grotesque } from "next/font/google";
import "./marketing.css";

const displayFont = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-display",
  display: "swap",
});

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className={displayFont.variable}>{children}</div>;
}
