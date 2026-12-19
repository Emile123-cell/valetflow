"use server";

import { refresh } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";

export type DemoPayState = { error: string | null };

// Completes a DEMO checkout. Only works while PAYMENT_GATEWAY=demo.
// A success records the payment through the same database function a real
// gateway uses, so the ledger, earnings and reports behave exactly as live.
export async function completeDemoPayment(_prev: DemoPayState, formData: FormData): Promise<DemoPayState> {
  if (process.env.PAYMENT_GATEWAY !== "demo") return { error: "Demo payments are switched off." };
  const sessionId = String(formData.get("session_id") ?? "");
  const outcome = String(formData.get("outcome") ?? "");
  const admin = createAdminClient();

  const { data: session } = await admin
    .from("payment_sessions")
    .select("id, ticket_id, amount_qar, status, expires_at")
    .eq("id", sessionId)
    .maybeSingle();
  if (!session) return { error: "This checkout doesn't exist." };
  if (session.status !== "open") return { error: "This checkout is already finished." };
  if (new Date(session.expires_at).getTime() < Date.now()) {
    await admin.from("payment_sessions").update({ status: "expired" }).eq("id", sessionId);
    refresh();
    return { error: "This checkout has expired. Go back to the app and try again." };
  }

  if (outcome === "decline") {
    await admin
      .from("payment_sessions")
      .update({ status: "declined", completed_at: new Date().toISOString() })
      .eq("id", sessionId);
    refresh();
    return { error: null };
  }

  const { error } = await admin.rpc("record_card_payment", {
    p_ticket_id: session.ticket_id,
    p_amount: Number(session.amount_qar),
    p_gateway_ref: `demo_${session.id}`,
  });
  if (error) {
    // Most often: a late fee started after the checkout opened, so the amount changed
    await admin.from("payment_sessions").update({ status: "expired" }).eq("id", sessionId);
    refresh();
    return { error: "The amount due has changed. Go back to the app and try again." };
  }
  await admin
    .from("payment_sessions")
    .update({ status: "paid", gateway_ref: `demo_${session.id}`, completed_at: new Date().toISOString() })
    .eq("id", sessionId);
  refresh();
  return { error: null };
}
