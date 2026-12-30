import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    "https://trimu-sage.vercel.app";

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/marketing", "/login", "/cadastro", "/privacidade", "/termos"],
        disallow: ["/app/", "/api/", "/*/cancelar/"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
