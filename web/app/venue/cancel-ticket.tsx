"use client";

import { useActionState, useState } from "react";
import { ui } from "@/components/ui";
import { cancelTicket, type CancelState } from "./actions";

const initial: CancelState = { error: null };

export function CancelTicket({ ticketId, plate }: { ticketId: string; plate: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(cancelTicket, initial);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="h-11 px-2 text-[13px] font-bold text-warn"
      >
        Cancel<span className="sr-only"> ticket for {plate}</span>
      </button>
    );
  }

  return (
    <form action={action} className="flex min-w-[220px] flex-col gap-2 text-left">
      <input type="hidden" name="ticket_id" value={ticketId} />
      <label htmlFor={`reason-${ticketId}`} className="text-[13px] font-bold">
        Why cancel {plate}?
      </label>
      <input id={`reason-${ticketId}`} name="reason" required autoFocus maxLength={200} className={ui.input} />
      {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={ui.dark}>
          {pending ? "Cancelling…" : "Cancel ticket"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className={ui.secondary}>
          Keep
        </button>
      </div>
    </form>
  );
}
