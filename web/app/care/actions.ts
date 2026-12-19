"use server";

import { refresh } from "next/cache";
import { requireCare } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type CareActionState = { error: string | null; ok?: string | null };

// Both actions are checked again by the database: role, "only once", and
// the reversing ledger entries all happen there (FR-C2, BRU-9).
export async function refundTrip(_prev: CareActionState, formData: FormData): Promise<CareActionState> {
  await requireCare();
  const paymentId = String(formData.get("payment_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!reason) return { error: "Add the reason for the refund." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("refund_payment", { p_payment_id: paymentId, p_reason: reason });
  if (error) {
    return {
      error: error.message.includes("already refunded")
        ? "This trip has already been refunded."
        : "Could not refund. Try again.",
    };
  }
  refresh();
  return {
    error: null,
    ok: "Refund recorded. For a card payment, the money goes back once card payments are connected; for cash, hand the guest their cash.",
  };
}

export async function waiveLateFee(_prev: CareActionState, formData: FormData): Promise<CareActionState> {
  await requireCare();
  const ticketId = String(formData.get("ticket_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!reason) return { error: "Add the reason for the waiver." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("waive_late_fee", { p_ticket_id: ticketId, p_reason: reason });
  if (error) {
    return {
      error: error.message.includes("already waived")
        ? "The late fee on this trip is already waived."
        : "Could not waive the late fee. Try again.",
    };
  }
  refresh();
  return { error: null, ok: "Late fee waived." };
}
