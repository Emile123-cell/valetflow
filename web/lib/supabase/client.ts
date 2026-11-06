import { createBrowserClient } from "@supabase/ssr";

// Supabase client for code that runs in the visitor's browser.
// Uses only the public key; the database rules decide what it can do.
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
