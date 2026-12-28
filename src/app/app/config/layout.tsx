import { requireDono } from "@/lib/auth";
import { ConfigTabs } from "@/components/config/ConfigTabs";

export default async function ConfigLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireDono();

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Configurações da Barbearia
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Defina dados da loja, expediente, serviços e equipe com comissões individuais.
          </p>
        </div>
        <ConfigTabs />
      </div>
      {children}
    </div>
  );
}
