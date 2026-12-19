"use server";

import { refresh } from "next/cache";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type PayoutState = { error: string | null; ok?: string | null };

// Records a transfer already made to a company (the bank transfer itself
// happens outside the app). The database refuses more than is owed.
export async function recordPayout(_prev: PayoutState, formData: FormData): Promise<PayoutState> {
  await requireSuperAdmin();
  const companyId = String(formData.get("company_id") ?? "");
  const amount = Number(String(formData.get("amount") ?? "").trim());
  const reference = String(formData.get("reference") ?? "").trim();

  if (!Number.isFinite(amount) || amount <= 0) return { error: "Enter an amount above zero." };
  if (!reference) return { error: "Add the bank transfer reference." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("record_payout", {
    p_company_id: companyId,
    p_amount: Math.round(amount * 100) / 100,
    p_reference: reference,
  });
  if (error) {
    return {
      error: error.message.includes("more than")
        ? "That's more than this company is owed."
        : "Could not record the payout. Try again.",
    };
  }
  refresh();
  return { error: null, ok: "Payout recorded." };
}
