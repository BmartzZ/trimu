import { ImageResponse } from "next/og";

export const alt = "Trimmu — Sua Barbearia. Seu Controle.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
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
            "radial-gradient(circle at 88% 12%, #1e2f4f 0%, #09101d 55%, #060b14 100%)",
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

        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              width: 68,
              height: 68,
              borderRadius: 18,
              background: "linear-gradient(145deg, #1b2a47, #0e1728)",
              border: "2px solid rgba(212, 175, 106, 0.5)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 40,
              fontWeight: 800,
              color: "#d4af6a",
            }}
          >
            T
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 42, fontWeight: 800, letterSpacing: -1 }}>
              <span>Trimmu</span>
              <span style={{ color: "#d4af6a" }}>.</span>
            </div>
            <div
              style={{
                fontSize: 16,
                letterSpacing: 4,
                textTransform: "uppercase",
                color: "#d4af6a",
                marginTop: 2,
              }}
            >
              Sua Barbearia. Seu Controle.
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18, maxWidth: 920 }}>
          <div
            style={{
              fontSize: 60,
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: -1.5,
            }}
          >
            Agenda, extras, comissões e lucro real em um só lugar.
          </div>
          <div style={{ fontSize: 24, color: "#9eb0cc" }}>
            Agendamento sem senha, fechamento rápido no celular e painel claro para o dono e cada barbeiro.
          </div>
        </div>

        <div style={{ display: "flex", gap: 14 }}>
          {["Link de agendamento", "Comissões automáticas", "Lucro líquido real"].map(
            (chip) => (
              <div
                key={chip}
                style={{
                  padding: "10px 20px",
                  borderRadius: 999,
                  background: "rgba(212, 175, 106, 0.14)",
                  border: "1px solid rgba(212, 175, 106, 0.4)",
                  color: "#f2d699",
                  fontSize: 18,
                  fontWeight: 600,
                }}
              >
                {chip}
              </div>
            )
          )}
        </div>
      </div>
    ),
    { ...size }
  );
}
