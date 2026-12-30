import { ImageResponse } from "next/og";
import { createAdminClient } from "@/lib/supabase/admin";

export const alt = "Agendamento online — Trimmu";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function BarbeariaOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  let nomeBarbearia = "Agende seu horário";
  let endereco = "";

  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("barbearias")
      .select("nome, endereco")
      .eq("slug", slug.toLowerCase())
      .eq("ativo", true)
      .maybeSingle<{ nome: string; endereco: string | null }>();
    if (data) {
      nomeBarbearia = data.nome;
      endereco = data.endereco ?? "";
    }
  } catch {
    // fallback limpo caso variável de ambiente ainda não exista
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background:
            "radial-gradient(circle at 86% 18%, #1e2f4f 0%, #09101d 55%, #060b14 100%)",
          color: "#f2f5fa",
          fontFamily: "sans-serif",
          position: "relative",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 6,
            background: "linear-gradient(90deg, #9f7531, #d4af6a, #f4d89b)",
          }}
        />

        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 15,
              background: "linear-gradient(145deg, #1b2a47, #0e1728)",
              border: "2px solid rgba(212, 175, 106, 0.5)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 32,
              fontWeight: 800,
              color: "#d4af6a",
            }}
          >
            T
          </div>
          <div style={{ display: "flex", fontSize: 32, fontWeight: 800 }}>
            <span>Trimmu</span>
            <span style={{ color: "#d4af6a" }}>.</span>
          </div>
          <div
            style={{
              marginLeft: "auto",
              padding: "8px 18px",
              borderRadius: 999,
              background: "rgba(212, 175, 106, 0.14)",
              border: "1px solid rgba(212, 175, 106, 0.45)",
              color: "#f2d699",
              fontSize: 18,
              fontWeight: 600,
            }}
          >
            Agendamento online
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div
            style={{
              fontSize: 66,
              fontWeight: 800,
              lineHeight: 1.06,
              letterSpacing: -1.5,
            }}
          >
            {nomeBarbearia}
          </div>
          <div style={{ fontSize: 26, color: "#9eb0cc" }}>
            Reserve seu horário em segundos, sem precisar criar conta.
          </div>
          {endereco && (
            <div style={{ fontSize: 20, color: "#d4af6a", marginTop: 4 }}>
              {endereco}
            </div>
          )}
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "1px solid rgba(255,255,255,0.12)",
            paddingTop: 24,
            fontSize: 20,
            color: "#9eb0cc",
          }}
        >
          <span>Pagamento direto no local</span>
          <span style={{ color: "#d4af6a", fontWeight: 700 }}>
            Sua Barbearia. Seu Controle.
          </span>
        </div>
      </div>
    ),
    { ...size }
  );
}
