"use server";

import { refresh } from "next/cache";
import { requireVenueStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type VenueState = { error: string | null; ok?: string | null };

const NOT_ALLOWED: VenueState = { error: "Only a company admin can change venues." };
const FAILED: VenueState = { error: "Could not save. Try again." };

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function venueDetails(formData: FormData) {
  return {
    name: text(formData, "name"),
    name_ar: text(formData, "name_ar") || null,
    address: text(formData, "address") || null,
    opening_hours: text(formData, "opening_hours") || null,
  };
}

// In every action below the database rules make sure the venue or entrance
// belongs to the company admin's own company. A change that matches nothing
// means it doesn't, so that is reported as a failure.

export async function createVenue(_prev: VenueState, formData: FormData): Promise<VenueState> {
  const profile = await requireVenueStaff();
  if (profile.role !== "company_admin") return NOT_ALLOWED;
  const details = venueDetails(formData);
  if (!details.name) return { error: "Enter the venue name." };

  const supabase = await createClient();
  const { data: venue, error } = await supabase
    .from("venues")
    .insert({ ...details, company_id: profile.companyId })
    .select("id")
    .single();
  if (error || !venue) return { error: "Could not add the venue. Try again." };

  // Every venue needs at least one entrance where cars are dropped off
  const { error: entranceError } = await supabase
    .from("locations")
    .insert({ venue_id: venue.id, name: text(formData, "first_entrance") || "Main entrance" });

  refresh();
  if (entranceError) return { error: `${details.name} was added, but not its entrance. Add one below.` };
  return { error: null, ok: `${details.name} added. Next, propose its price on the Prices page.` };
}

export async function saveVenue(_prev: VenueState, formData: FormData): Promise<VenueState> {
  const profile = await requireVenueStaff();
  if (profile.role !== "company_admin") return NOT_ALLOWED;
  const details = venueDetails(formData);
  if (!details.name) return { error: "Enter the venue name." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("venues")
    .update(details)
    .eq("id", text(formData, "venue_id"))
    .select("id");
  if (error || data.length === 0) return FAILED;
  refresh();
  return { error: null, ok: "Saved." };
}

// Close or reopen a venue. Closing stops new cars; cars already there can
// still be returned. Venues are never deleted, so the history stays (TEN-03).
export async function setVenueOpen(_prev: VenueState, formData: FormData): Promise<VenueState> {
  const profile = await requireVenueStaff();
  if (profile.role !== "company_admin") return NOT_ALLOWED;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("venues")
    .update({ status: text(formData, "open") === "yes" ? "active" : "suspended" })
    .eq("id", text(formData, "venue_id"))
    .select("id");
  if (error || data.length === 0) return FAILED;
  refresh();
  return { error: null };
}

export async function addEntrance(_prev: VenueState, formData: FormData): Promise<VenueState> {
  const profile = await requireVenueStaff();
  if (profile.role !== "company_admin") return NOT_ALLOWED;
  const name = text(formData, "name");
  if (!name) return { error: "Enter the entrance name." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("locations")
    .insert({ venue_id: text(formData, "venue_id"), name, name_ar: text(formData, "name_ar") || null });
  if (error) return { error: "Could not add the entrance. Try again." };
  refresh();
  return { error: null, ok: `${name} added.` };
}

export async function saveEntrance(_prev: VenueState, formData: FormData): Promise<VenueState> {
  const profile = await requireVenueStaff();
  if (profile.role !== "company_admin") return NOT_ALLOWED;
  const name = text(formData, "name");
  if (!name) return { error: "Enter the entrance name." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("locations")
    .update({ name, name_ar: text(formData, "name_ar") || null })
    .eq("id", text(formData, "location_id"))
    .select("id");
  if (error || data.length === 0) return FAILED;
  refresh();
  return { error: null, ok: "Saved." };
}

export async function setEntranceOpen(_prev: VenueState, formData: FormData): Promise<VenueState> {
  const profile = await requireVenueStaff();
  if (profile.role !== "company_admin") return NOT_ALLOWED;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("locations")
    .update({ status: text(formData, "open") === "yes" ? "active" : "suspended" })
    .eq("id", text(formData, "location_id"))
    .select("id");
  if (error || data.length === 0) return FAILED;
  refresh();
  return { error: null };
}
