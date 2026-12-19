"use client";

import { useActionState, useRef } from "react";
import { ui } from "@/components/ui";
import { sendReply, type ReplyState } from "./actions";

const initial: ReplyState = { error: null };

// Short answers care sends often (FR-C1); clicking one fills the box.
const CANNED = [
  "Thanks for letting us know. We're looking into it now and will reply here shortly.",
  "Your car is on its way. Please wait at the pickup point.",
  "We've waived the late fee on this trip.",
  "We've refunded this trip. A card refund can take a few days to show.",
];

export function ReplyForm({ conversationId }: { conversationId: string }) {
  const [state, action, pending] = useActionState(sendReply, initial);
  const box = useRef<HTMLTextAreaElement>(null);

  return (
    <form
      action={async (formData) => {
        await action(formData);
        if (box.current) box.current.value = "";
      }}
      className="flex flex-col gap-2"
    >
      <input type="hidden" name="conversation_id" value={conversationId} />
      <div className="flex flex-wrap gap-1.5">
        {CANNED.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => {
              if (box.current) box.current.value = c;
            }}
            className="rounded-full border border-line bg-white px-3 py-1 text-xs font-semibold text-navy hover:border-navy"
          >
            {c.length > 42 ? `${c.slice(0, 40)}…` : c}
          </button>
        ))}
      </div>
      <label htmlFor={`reply-${conversationId}`} className="sr-only">Reply</label>
      <textarea
        id={`reply-${conversationId}`}
        ref={box}
        name="body"
        rows={3}
        required
        maxLength={2000}
        className="w-full rounded-[10px] border-[1.5px] border-line px-3 py-2 text-sm font-medium outline-none focus:border-navy"
      />
      {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
      <button type="submit" disabled={pending} className={`${ui.primary} self-end`}>
        {pending ? "Sending…" : "Send reply"}
      </button>
    </form>
  );
}
