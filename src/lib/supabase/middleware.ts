import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

function hasSupabaseAuthCookie(request: NextRequest): boolean {
  return request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-") && c.name.includes("auth-token"));
}

function isProtectedPath(pathname: string): boolean {
  return pathname.startsWith("/app");
}

function isAuthEntryPath(pathname: string): boolean {
  return pathname === "/login" || pathname === "/cadastro";
}

function isPrivateApiPath(pathname: string): boolean {
  return (
    pathname.startsWith("/api/") &&
    !pathname.startsWith("/api/public/") &&
    !pathname.startsWith("/api/marketing/") &&
    !pathname.startsWith("/api/auth/")
  );
}

export async function updateSession(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Se o .env.local ainda não foi configurado, deixa o app abrir e exibe instruções amigáveis.
  if (!url || !anonKey || url.includes("SEU-PROJETO")) {
    return NextResponse.next({ request });
  }

  const pathname = request.nextUrl.pathname;
  const hasAuthCookie = hasSupabaseAuthCookie(request);

  // Fast-path: páginas públicas (Home, agendamento público, privacidade, termos, APIs públicas)
  // nunca precisam esperar roundtrip HTTP ao Supabase Auth no middleware.
  const needsAuthCheck =
    isProtectedPath(pathname) ||
    isPrivateApiPath(pathname) ||
    (isAuthEntryPath(pathname) && hasAuthCookie);

  if (!needsAuthCheck) {
    return NextResponse.next({ request });
  }

  // Sem cookie de sessão em /app/* -> redireciona imediatamente sem chamar Auth remoto
  if (isProtectedPath(pathname) && !hasAuthCookie) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  // Sem cookie em API privada -> deixa o route handler responder 401 rápido
  if (isPrivateApiPath(pathname) && !hasAuthCookie) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // IMPORTANTE: não remova getUser() — garante refresh seguro da sessão e leitura real no servidor.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (isProtectedPath(pathname) && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (isAuthEntryPath(pathname) && user) {
    const appUrl = request.nextUrl.clone();
    appUrl.pathname = "/app";
    appUrl.search = "";
    return NextResponse.redirect(appUrl);
  }

  return supabaseResponse;
}
