import "server-only";
import { headers } from "next/headers";

// The public address of this website, used in emails and on printed cards.
// SITE_URL should be set wherever the site is live. Without it, the address
// the visitor is using now is the best guess.
export async function siteUrl(): Promise<{ url: string; configured: boolean }> {
  const set = process.env.SITE_URL?.replace(/\/+$/, "");
  if (set) return { url: set, configured: true };
  const h = await headers();
  const host = h.get("host") ?? "localhost:3000";
  return { url: `${h.get("x-forwarded-proto") ?? "http"}://${host}`, configured: false };
}
