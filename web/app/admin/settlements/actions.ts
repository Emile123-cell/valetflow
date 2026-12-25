"use server";

import { refresh } from "next/cache";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type BillingState = { error: string | null; ok?: string | null };

// Creates the drafts that are missing for a finished month. This also runs by
// itself on the 1st; the button is for a month that was missed.
export async function generateBilling(_prev: BillingState, formData: FormData): Promise<BillingState> {
  await requireSuperAdmin();
  const month = String(formData.get("month") ?? "");
  if (!/^\d{4}-\d{2}$/.test(month)) return { error: "Choose a month." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("generate_billing", { p_month: `${month}-01` });
  if (error) {
    return {
      error: error.message.includes("not finished")
        ? "This month isn't finished yet."
        : "Could not create the settlements. Try again.",
    };
  }
  refresh();
  const n = Number(data ?? 0);
  return { error: null, ok: n === 0 ? "Nothing to add for this month." : `${n} ${n === 1 ? "draft" : "drafts"} created.` };
}

const STEPS = {
  recalculate: { fn: "recalculate_settlement", ok: "Recalculated." },
  issue: { fn: "issue_settlement", ok: "Issued. The company can see it now." },
  reopen: { fn: "reopen_settlement", ok: "Back to draft. The company no longer sees it." },
} as const;

export async function updateSettlement(_prev: BillingState, formData: FormData): Promise<BillingState> {
  await requireSuperAdmin();
  const id = String(formData.get("id") ?? "");
  const step = String(formData.get("step") ?? "");
  const supabase = await createClient();

  if (step === "paid") {
    const reference = String(formData.get("reference") ?? "").trim();
    if (!reference) return { error: "Add the bank transfer reference." };
    const { error } = await supabase.rpc("mark_settlement_paid", { p_id: id, p_reference: reference });
    if (error) return { error: "Could not mark it paid. Reload the page and try again." };
    refresh();
    return { error: null, ok: "Marked as paid." };
  }

  if (!(step in STEPS)) return { error: "Unknown action." };
  const { fn, ok } = STEPS[step as keyof typeof STEPS];
  const { error } = await supabase.rpc(fn, { p_id: id });
  if (error) return { error: "Could not save. Reload the page and try again." };
  refresh();
  return { error: null, ok };
}
