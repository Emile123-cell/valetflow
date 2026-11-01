"use server";

import { refresh } from "next/cache";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type ReviewState = { error: string | null };

export async function reviewPrice(
  _prev: ReviewState,
  formData: FormData,
): Promise<ReviewState> {
  await requireSuperAdmin();
  const planId = String(formData.get("plan_id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const note = String(formData.get("note") ?? "").trim();

  if (decision !== "approved" && decision !== "rejected") {
    return { error: "Choose approve or reject." };
  }
  if (decision === "rejected" && !note) {
    return { error: "Add a short reason. The venue will see it." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("price_plans")
    .update({ status: decision, review_note: note || null })
    .eq("id", planId)
    .eq("status", "pending");
  if (error) return { error: "Could not save. Try again." };

  refresh();
  return { error: null };
}
