import "server-only";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export type Role =
  | "super_admin"
  | "company_admin"
  | "venue_manager"
  | "driver"
  | "customer_care"
  | "customer";

export type Profile = {
  id: string;
  fullName: string | null;
  role: Role;
};

// Returns the signed-in user's profile, or sends them to the login page.
export async function getCurrentProfile(): Promise<Profile> {
  // Checking the login reads the clock (token expiry), so it runs per request.
  await io();
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, full_name, role")
    .eq("id", userId)
    .single();

  if (!profile) redirect("/login");

  return {
    id: profile.id as string,
    fullName: profile.full_name as string | null,
    role: profile.role as Role,
  };
}

// Only the platform owner may continue.
export async function requireSuperAdmin(): Promise<Profile> {
  const profile = await getCurrentProfile();
  if (profile.role !== "super_admin") redirect("/login?error=no-access");
  return profile;
}
