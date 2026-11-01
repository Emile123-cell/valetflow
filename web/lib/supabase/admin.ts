import "server-only";
import { createClient } from "@supabase/supabase-js";

// Supabase client with the SECRET key. It bypasses the security rules,
// so it is used only on the server, only after checking the caller is the
// super admin, and only for things the normal client can't do
// (creating login accounts for other people).
export function createAdminClient() {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) {
    throw new Error(
      "SUPABASE_SECRET_KEY is missing from web/.env.local. See the setup steps.",
    );
  }
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
