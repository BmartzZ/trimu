import { permanentRedirect } from "next/navigation";

export default async function MarketingRedirectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const qs = new URLSearchParams();

  for (const [key, value] of Object.entries(sp)) {
    if (Array.isArray(value)) {
      value.forEach((v) => qs.append(key, v));
    } else if (typeof value === "string") {
      qs.set(key, value);
    }
  }

  const query = qs.toString();
  permanentRedirect(query ? `/?${query}` : "/");
}
