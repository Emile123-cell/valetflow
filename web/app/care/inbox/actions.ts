"use server";

import { refresh } from "next/cache";
import { requireCare } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type ReplyState = { error: string | null };

export async function sendReply(_prev: ReplyState, formData: FormData): Promise<ReplyState> {
  await requireCare();
  const conversationId = String(formData.get("conversation_id") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  if (!body) return { error: "Write a reply." };
  if (body.length > 2000) return { error: "Keep the reply under 2,000 characters." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("messages")
    .insert({ conversation_id: conversationId, sender_type: "agent", body });
  if (error) return { error: "Could not send. Try again." };
  refresh();
  return { error: null };
}

export async function resolveConversation(formData: FormData) {
  await requireCare();
  const conversationId = String(formData.get("conversation_id") ?? "");
  const supabase = await createClient();
  await supabase.rpc("resolve_conversation", { p_conversation_id: conversationId });
  refresh();
}
