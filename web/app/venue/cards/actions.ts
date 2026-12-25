"use server";

import { randomBytes, randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { requireVenueStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type CardsState = { error: string | null };

export async function createCards(_prev: CardsState, formData: FormData): Promise<CardsState> {
  await requireVenueStaff();
  const venueId = String(formData.get("venue_id") ?? "");
  const count = Number(formData.get("count"));
  if (!Number.isInteger(count) || count < 1 || count > 200) return { error: "Choose between 1 and 200 cards." };

  // The code is all a visitor needs to open the ticket, so it is long and random.
  const batch = randomUUID();
  const cards = Array.from({ length: count }, () => ({
    code: randomBytes(6).toString("hex").toUpperCase(),
    venue_id: venueId,
    batch_id: batch,
  }));
  // The database refuses venues this person doesn't manage.
  const supabase = await createClient();
  const { error } = await supabase.from("ticket_cards").insert(cards);
  if (error) return { error: "Could not create the cards. Try again." };

  redirect(`/venue-cards/print?batch=${batch}`);
}
