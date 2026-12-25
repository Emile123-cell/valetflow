"use server";

import { refresh } from "next/cache";
import { requireVenueStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type CancelState = { error: string | null };

// Cancel a ticket before the car is requested, with a reason (TCK-02).
export async function cancelTicket(_prev: CancelState, formData: FormData): Promise<CancelState> {
  const profile = await requireVenueStaff();
  if (profile.role !== "venue_manager") {
    return { error: "Only the venue manager can cancel a ticket." };
  }
  const ticketId = String(formData.get("ticket_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!reason) return { error: "Write why this ticket is cancelled." };

  // The database rules limit this to tickets at the manager's own venue
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tickets")
    .update({ status: "cancelled", cancel_reason: reason })
    .eq("id", ticketId)
    .not("status", "in", "(requested,accepted,retrieving,ready,completed,cancelled)")
    .select("id");
  if (error) {
    console.error("cancelTicket failed:", error.message);
    return { error: "Could not cancel this ticket. Try again." };
  }
  if (data.length === 0) {
    return { error: "This car has already been requested, so the ticket can't be cancelled." };
  }

  refresh();
  return { error: null };
}
