import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/auth";

export type VenueOption = {
  id: string;
  name: string;
  open: boolean; // false once the company admin closes the venue
  locations: { id: string; name: string; open: boolean }[];
};

// The venues (and their entrances) this staff member may manage.
// The database rules already limit what each person can read;
// this just loads it in a convenient shape.
export async function venuesInScope(profile: Profile): Promise<VenueOption[]> {
  const supabase = await createClient();
  let query = supabase
    .from("venues")
    .select("id, name, status, created_at, locations(id, name, status, created_at)")
    .order("created_at");

  if (profile.role === "venue_manager" && profile.venueId) {
    query = query.eq("id", profile.venueId);
  } else if (profile.role === "company_admin" && profile.companyId) {
    query = query.eq("company_id", profile.companyId);
  }

  const { data } = await query;
  type Row = {
    id: string;
    name: string;
    status: string;
    locations: { id: string; name: string; status: string; created_at: string }[];
  };
  return ((data ?? []) as Row[]).map((v) => ({
    id: v.id,
    name: v.name,
    open: v.status === "active",
    locations: [...v.locations]
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((l) => ({ id: l.id, name: l.name, open: l.status === "active" })),
  }));
}
