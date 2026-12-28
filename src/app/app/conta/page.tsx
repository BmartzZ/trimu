import { requireSession } from "@/lib/auth";
import { ContaView } from "@/components/conta/ContaView";

export const metadata = {
  title: "Minha conta",
};

export default async function ContaPage() {
  const ctx = await requireSession();

  return (
    <ContaView
      nomeInicial={ctx.perfil.nome}
      email={ctx.email}
      papel={ctx.perfil.papel}
      nomeBarbearia={ctx.barbearia.nome}
      avatarUrlInicial={ctx.perfil.avatar_url ?? ctx.barbeiro?.foto_url ?? null}
      whatsappInicial={
        ctx.perfil.telefone_whatsapp ?? ctx.barbeiro?.telefone_whatsapp ?? null
      }
      temBarbeiro={Boolean(ctx.barbeiro)}
    />
  );
}
