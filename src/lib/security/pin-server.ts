import { createAdminClient } from "@/lib/supabase/admin";
import {
  computePinLockoutState,
  PIN_BLOQUEIO_PADRAO_MIN,
  PIN_MAX_TENTATIVAS,
  verifyPin,
} from "@/lib/security/pin";

export interface PinVerificationResult {
  ok: boolean;
  status: 200 | 400 | 403 | 423 | 500;
  code?:
    | "PIN_NAO_CONFIGURADO"
    | "PIN_INVALIDO"
    | "PIN_INCORRETO"
    | "PIN_BLOQUEADO"
    | "MIGRATION_PENDENTE";
  error?: string;
  tentativasRestantes?: number;
  bloqueadoAte?: string | null;
  minutosRestantes?: number;
}

export async function getPinBloqueioMin(barbeariaId: string): Promise<number> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("configuracoes_barbearia")
    .select("pin_bloqueio_min")
    .eq("barbearia_id", barbeariaId)
    .maybeSingle();

  const val = Number((data as { pin_bloqueio_min?: number } | null)?.pin_bloqueio_min);
  return Number.isFinite(val) && val >= 1 ? Math.trunc(val) : PIN_BLOQUEIO_PADRAO_MIN;
}

/**
 * Valida o PIN individual do Dono no servidor com lockout progressivo (5 erros -> 15 min)
 * e auditoria automática em audit_logs.
 */
export async function verificarPinAdmin(params: {
  perfilId: string;
  barbeariaId: string;
  pin: string;
  entidade: string;
  entidadeId: string;
}): Promise<PinVerificationResult> {
  const { perfilId, barbeariaId, pin, entidade, entidadeId } = params;
  const admin = createAdminClient();

  const { data: row, error } = await admin
    .from("admin_pins")
    .select("perfil_id, pin_hash, tentativas_erradas, bloqueado_ate")
    .eq("perfil_id", perfilId)
    .eq("barbearia_id", barbeariaId)
    .maybeSingle();

  if (error) {
    if (error.code === "42P01" || (error.message ?? "").includes("admin_pins")) {
      return {
        ok: false,
        status: 500,
        code: "MIGRATION_PENDENTE",
        error: "Execute a migration 0016_prompt5_seguranca_taxas.sql no SQL Editor do Supabase.",
      };
    }
    return { ok: false, status: 500, error: "Erro ao verificar PIN." };
  }

  if (!row) {
    return {
      ok: false,
      status: 400,
      code: "PIN_NAO_CONFIGURADO",
      error: "Configure seu PIN de 4 dígitos em Minha conta antes de reabrir ou alterar comandas fechadas.",
    };
  }

  const bloqueioMin = await getPinBloqueioMin(barbeariaId);
  const nowMs = Date.now();
  const lockMs = row.bloqueado_ate ? new Date(row.bloqueado_ate).getTime() : 0;

  if (lockMs && lockMs > nowMs) {
    const minRest = Math.max(1, Math.ceil((lockMs - nowMs) / 60_000));
    return {
      ok: false,
      status: 423,
      code: "PIN_BLOQUEADO",
      bloqueadoAte: row.bloqueado_ate,
      minutosRestantes: minRest,
      tentativasRestantes: 0,
      error: `PIN bloqueado após ${PIN_MAX_TENTATIVAS} tentativas incorretas. Tente novamente em ${minRest} min.`,
    };
  }

  const acertou = verifyPin(pin, row.pin_hash);
  const state = computePinLockoutState({
    tentativasErradas: row.tentativas_erradas ?? 0,
    bloqueadoAteIso: row.bloqueado_ate ?? null,
    nowMs,
    maxTentativas: PIN_MAX_TENTATIVAS,
    bloqueioMin,
    acertou,
  });

  await admin
    .from("admin_pins")
    .update({
      tentativas_erradas: state.tentativasErradas,
      bloqueado_ate: state.bloqueadoAteIso,
      updated_at: new Date(nowMs).toISOString(),
    })
    .eq("perfil_id", perfilId)
    .eq("barbearia_id", barbeariaId);

  if (state.permitido) {
    return { ok: true, status: 200 };
  }

  if (state.bloqueouAgora) {
    await admin.from("audit_logs").insert({
      barbearia_id: barbeariaId,
      usuario_id: perfilId,
      entidade,
      entidade_id: entidadeId,
      acao: "pin_bloqueado",
      depois: {
        tentativas_erradas: state.tentativasErradas,
        bloqueado_ate: state.bloqueadoAteIso,
        bloqueio_min: bloqueioMin,
      },
      motivo: `PIN bloqueado por ${bloqueioMin} min após ${PIN_MAX_TENTATIVAS} erros seguidos`,
    });
    return {
      ok: false,
      status: 423,
      code: "PIN_BLOQUEADO",
      bloqueadoAte: state.bloqueadoAteIso,
      minutosRestantes: state.minutosRestantes,
      tentativasRestantes: 0,
      error: `PIN bloqueado por ${bloqueioMin} minutos após ${PIN_MAX_TENTATIVAS} tentativas erradas.`,
    };
  }

  await admin.from("audit_logs").insert({
    barbearia_id: barbeariaId,
    usuario_id: perfilId,
    entidade,
    entidade_id: entidadeId,
    acao: "pin_incorreto",
    depois: { tentativas_restantes: state.tentativasRestantes },
    motivo: "Tentativa incorreta de PIN do administrador",
  });

  return {
    ok: false,
    status: 403,
    code: "PIN_INCORRETO",
    tentativasRestantes: state.tentativasRestantes,
    error: `PIN incorreto. Restam ${state.tentativasRestantes} tentativa(s) antes do bloqueio.`,
  };
}
