"use server";

import { refresh } from "next/cache";
import { requireVenueStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { NO_LATE_FEE, PLAN_COLUMNS, lateFeeRule, latestPlan, type Plan } from "@/lib/price-plans";

export type PriceState = { error: string | null; ok?: string | null };

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function money(raw: string): number | null {
  const n = Number(raw);
  return raw !== "" && Number.isFinite(n) && n >= 0 ? n : null;
}

function wholeHours(raw: string): number | null {
  const n = Number(raw);
  return raw !== "" && Number.isInteger(n) && n >= 0 && n <= 72 ? n : null;
}

async function venuePlans(venueId: string): Promise<Plan[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("price_plans")
    .select(PLAN_COLUMNS)
    .eq("venue_id", venueId)
    .in("status", ["pending", "approved"]);
  return error ? null : (data as Plan[]);
}

// A new valet fee for a venue or one entrance. The venue's late-fee rule
// stays as it is (VEN-03, CMP-04).
export async function proposePrice(_prev: PriceState, formData: FormData): Promise<PriceState> {
  await requireVenueStaff();
  const venueId = text(formData, "venue_id");
  const locationId = text(formData, "location_id") || null;
  const fee = money(text(formData, "valet_fee_qar"));
  if (!venueId) return { error: "Choose a venue." };
  if (fee === null) return { error: "Enter the valet fee." };

  const plans = await venuePlans(venueId);
  if (!plans) return { error: "Could not send the request. Try again." };

  // The database rules check that this venue belongs to the user
  // and that a venue can only propose (never approve) a price.
  const supabase = await createClient();
  const { error } = await supabase.from("price_plans").insert({
    venue_id: venueId,
    location_id: locationId,
    valet_fee_qar: fee,
    ...lateFeeRule(latestPlan(plans, venueId, null)),
  });
  if (error) {
    console.error("proposePrice failed:", error.message);
    return { error: "Could not send the request. Try again." };
  }

  refresh();
  return { error: null, ok: "Sent for approval." };
}

// The venue's late-fee rule: after how many hours, and how much (VEN-04,
// BR-10). It is part of the price, so it also waits for approval (BR-02).
// One rule covers the whole venue: entrances with their own valet fee get a
// request too, so they don't keep the old rule.
export async function proposeLateFee(_prev: PriceState, formData: FormData): Promise<PriceState> {
  await requireVenueStaff();
  const venueId = text(formData, "venue_id");
  if (!venueId) return { error: "Choose a venue." };

  let rule = NO_LATE_FEE;
  if (text(formData, "charge") === "yes") {
    const included = wholeHours(text(formData, "included_hours"));
    const startRaw = text(formData, "late_fee_start_hour");
    const start = startRaw === "" ? included : wholeHours(startRaw);
    const fee = money(text(formData, "late_fee_qar"));
    if (included === null) return { error: "Included hours must be a whole number from 0 to 72." };
    if (start === null) return { error: "The hour the late fee starts must be a whole number from 0 to 72." };
    if (start < included) return { error: "The late fee can't start before the included hours are over." };
    if (fee === null || fee === 0) return { error: "Enter the late fee, or choose No late fee." };
    rule = { included_hours: included, late_fee_start_hour: start, late_fee_qar: fee };
  }

  const plans = await venuePlans(venueId);
  if (!plans) return { error: "Could not send the request. Try again." };
  const places = [null, ...new Set(plans.map((p) => p.location_id).filter((id) => id !== null))];
  const rows = places.flatMap((locationId) => {
    const plan = latestPlan(plans, venueId, locationId);
    return plan
      ? [{ venue_id: venueId, location_id: locationId, valet_fee_qar: Number(plan.valet_fee_qar), ...rule }]
      : [];
  });
  if (rows.length === 0) return { error: "Propose a valet fee for this venue first." };

  const supabase = await createClient();
  const { error } = await supabase.from("price_plans").insert(rows);
  if (error) {
    console.error("proposeLateFee failed:", error.message);
    return { error: "Could not send the request. Try again." };
  }

  refresh();
  return {
    error: null,
    ok: rows.length === 1
      ? "Sent for approval."
      : `Sent for approval as ${rows.length} requests, because some entrances have their own valet fee.`,
  };
}
