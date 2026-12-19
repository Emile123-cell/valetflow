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
  companyId: string | null;
  venueId: string | null;
  locationId: string | null;
  mustChangePassword: boolean;
};

// Where each role lands after signing in.
export function homeFor(role: Role): string | null {
  if (role === "super_admin") return "/admin";
  if (role === "company_admin" || role === "venue_manager") return "/venue";
  if (role === "customer_care") return "/care";
  return null;
}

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
    .select("id, full_name, role, company_id, venue_id, location_id, must_change_password, is_active")
    .eq("id", userId)
    .single();

  if (!profile || !profile.is_active) redirect("/login");

  // False when the person's company is suspended: the database has already
  // cut their access, so end the visit here too (BRU-12).
  const { data: accessOk } = await supabase.rpc("my_access_ok");
  if (accessOk !== true) redirect("/login?error=suspended");

  return {
    id: profile.id as string,
    fullName: profile.full_name as string | null,
    role: profile.role as Role,
    companyId: profile.company_id as string | null,
    venueId: profile.venue_id as string | null,
    locationId: profile.location_id as string | null,
    mustChangePassword: Boolean(profile.must_change_password),
  };
}

// Only the platform owner may continue.
export async function requireSuperAdmin(): Promise<Profile> {
  const profile = await getCurrentProfile();
  if (profile.role !== "super_admin") redirect("/login?error=no-access");
  if (profile.mustChangePassword) redirect("/set-password");
  return profile;
}

// Customer care agents (and the platform owner) may continue.
export async function requireCare(): Promise<Profile> {
  const profile = await getCurrentProfile();
  if (profile.role !== "customer_care" && profile.role !== "super_admin") {
    redirect("/login?error=no-access");
  }
  if (profile.mustChangePassword) redirect("/set-password");
  return profile;
}

// Company admins and venue managers may continue.
export async function requireVenueStaff(): Promise<Profile> {
  const profile = await getCurrentProfile();
  if (profile.role !== "company_admin" && profile.role !== "venue_manager") {
    redirect("/login?error=no-access");
  }
  if (profile.mustChangePassword) redirect("/set-password");
  return profile;
}
