import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

/**
 * Roteamento opcional por host:
 * Quando NEXT_PUBLIC_MARKETING_HOST estiver configurado (ex.: trimmu.com.br),
 * acessos à raiz desse domínio são servidos diretamente pelo site de vendas (/marketing),
 * mantendo app.trimmu.com.br exclusivamente para o sistema e links das barbearias.
 */
export async function proxy(request: NextRequest) {
  const marketingHost = process.env.NEXT_PUBLIC_MARKETING_HOST?.trim().toLowerCase();
  const host = (request.headers.get("host") || "").split(":")[0].toLowerCase();
  const pathname = request.nextUrl.pathname;

  if (
    marketingHost &&
    (host === marketingHost || host === `www.${marketingHost}`) &&
    pathname === "/"
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/marketing";
    return NextResponse.rewrite(url);
  }

  return await updateSession(request);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
