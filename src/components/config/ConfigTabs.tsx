"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Clock,
  Crown,
  Image as ImageIcon,
  Package,
  Receipt,
  Scissors,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";

const TABS = [
  { href: "/app/config/barbearia", label: "Barbearia", icon: Settings },
  { href: "/app/config/horarios", label: "Horários", icon: Clock },
  { href: "/app/config/servicos", label: "Serviços", icon: Scissors },
  { href: "/app/config/galeria", label: "Página de agendamento", icon: ImageIcon },
  { href: "/app/estoque", label: "Estoque", icon: Package },
  { href: "/app/clube", label: "Clube", icon: Crown },
  { href: "/app/config/barbeiros", label: "Barbeiros", icon: Users },
  { href: "/app/config/custos", label: "Custos fixos", icon: Receipt },
  { href: "/app/config/privacidade", label: "Privacidade", icon: ShieldCheck },
];

export function ConfigTabs() {
  const pathname = usePathname();
  return (
    <div className="inline-flex max-w-full gap-1 overflow-x-auto rounded-2xl border border-border-subtle bg-surface p-1.5 shadow-calm">
      {TABS.map((tab) => {
        const Icon = tab.icon;
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-xl px-3.5 text-[13px] font-medium transition-all duration-150 ${
              active
                ? "border border-accent/35 bg-accent-soft font-semibold text-accent-ink"
                : "border border-transparent text-ink-muted hover:bg-surface-muted/60 hover:text-ink"
            }`}
          >
            <Icon className={`h-3.5 w-3.5 ${active ? "text-accent" : ""}`} />
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
