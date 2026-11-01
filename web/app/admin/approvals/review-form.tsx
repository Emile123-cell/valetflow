"use client";

import { useActionState, useState } from "react";
import { ui } from "@/components/ui";
import { reviewPrice, type ReviewState } from "./actions";

const initial: ReviewState = { error: null };

export function ReviewForm({ planId }: { planId: string }) {
  const [state, action, pending] = useActionState(reviewPrice, initial);
  const [rejecting, setRejecting] = useState(false);

  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="plan_id" value={planId} />
      {rejecting && (
        <div>
          <label htmlFor={`note-${planId}`} className={ui.label}>
            Reason for rejecting (shown to the venue)
          </label>
          <textarea
            id={`note-${planId}`}
            name="note"
            rows={2}
            required
            className="w-full rounded-[10px] border-[1.5px] border-line px-3 py-2 text-sm font-medium outline-none focus:border-navy"
          />
        </div>
      )}
      {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
      <div className="flex justify-end gap-2">
        {rejecting ? (
          <>
            <button type="button" onClick={() => setRejecting(false)} className={ui.secondary}>
              Cancel
            </button>
            <button type="submit" name="decision" value="rejected" disabled={pending} className={ui.dark}>
              {pending ? "Saving…" : "Confirm rejection"}
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => setRejecting(true)} className={ui.secondary}>
              Reject
            </button>
            <button type="submit" name="decision" value="approved" disabled={pending} className={ui.primary}>
              {pending ? "Saving…" : "Approve"}
            </button>
          </>
        )}
      </div>
    </form>
  );
}
