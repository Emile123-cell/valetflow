"use server";

import { refresh } from "next/cache";
import { requireVenueStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { qar } from "@/components/ui";

export type PaymentState = { error: string | null; ok?: string | null };

// The amount charged always comes from the database. The manager only enters
// the cash handed over, so the page can say how much change to give.
export async function recordCash(_prev: PaymentState, formData: FormData): Promise<PaymentState> {
  await requireVenueStaff();
  const received = Number(String(formData.get("received") ?? "").trim() || NaN);
  if (!Number.isFinite(received) || received < 0) return { error: "Enter the cash received." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_cash_payment", {
    p_ticket_id: String(formData.get("ticket_id") ?? ""),
    p_amount_received: received,
  });
  if (error) {
    const known = ["less than", "already paid", "complimentary", "when the car is ready"].some((m) => error.message.includes(m));
    return { error: known ? `${error.message}.` : "Could not record the payment. Try again." };
  }
  refresh();
  const change = Math.round((received - Number(data)) * 100) / 100;
  return { error: null, ok: change > 0 ? `Paid. Give ${qar(change)} change.` : "Paid." };
}

export async function setComplimentary(_prev: PaymentState, formData: FormData): Promise<PaymentState> {
  await requireVenueStaff();
  const ticketId = String(formData.get("ticket_id") ?? "");
  const supabase = await createClient();

  if (formData.get("undo")) {
    const { error } = await supabase.rpc("undo_complimentary", { p_ticket_id: ticketId });
    if (error) return { error: "Could not undo. Reload the page and try again." };
    refresh();
    return { error: null };
  }

  const reason = String(formData.get("reason") ?? "").trim();
  if (!reason) return { error: "Give a reason." };
  const { error } = await supabase.rpc("mark_complimentary", { p_ticket_id: ticketId, p_reason: reason });
  if (error) {
    return { error: error.message.includes("already") ? `${error.message}.` : "Could not save. Try again." };
  }
  refresh();
  return { error: null };
}
