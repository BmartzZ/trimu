import { createClient } from "@supabase/supabase-js";

/**
 * Cliente administrativo (Service Role) — SOMENTE para uso em código server-side
 * (API Routes / Server Actions protegidas). Nunca importe em Client Components!
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey || serviceKey.includes("sua_chave_service_role")) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY não configurada no arquivo .env.local."
    );
  }

  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
