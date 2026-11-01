"use server";

import { refresh } from "next/cache";
import { requireVenueStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type PriceState = { error: string | null; ok?: string | null };

function money(raw: string): number | null {
  const n = Number(raw);
  return raw !== "" && Number.isFinite(n) && n >= 0 ? n : null;
}

export async function proposePrice(
  _prev: PriceState,
  formData: FormData,
): Promise<PriceState> {
  await requireVenueStaff();

  const venueId = String(formData.get("venue_id") ?? "");
  const locationRaw = String(formData.get("location_id") ?? "");
  const fee = money(String(formData.get("valet_fee_qar") ?? "").trim());
  const graceRaw = String(formData.get("grace_minutes") ?? "").trim();
  const grace = Number(graceRaw);
  const late = money(String(formData.get("late_fee_qar") ?? "").trim());

  if (!venueId) return { error: "Choose a venue." };
  if (fee === null) return { error: "Enter the valet fee." };
  if (graceRaw === "" || !Number.isInteger(grace) || grace < 0 || grace > 240) {
    return { error: "Free waiting time must be a whole number of minutes (0–240)." };
  }
  if (late === null) return { error: "Enter the late fee (0 for none)." };

  // The database rules check that this venue belongs to the user
  // and that a venue can only propose (never approve) a price.
  const supabase = await createClient();
  const { error } = await supabase.from("price_plans").insert({
    venue_id: venueId,
    location_id: locationRaw || null,
    valet_fee_qar: fee,
    grace_minutes: grace,
    late_fee_qar: late,
    status: "pending",
  });
  if (error) return { error: "Could not send the request. Try again." };

  refresh();
  return { error: null, ok: "Sent for approval." };
}
