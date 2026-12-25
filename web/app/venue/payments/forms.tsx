"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { ui, qar } from "@/components/ui";
import { recordCash, setComplimentary, type PaymentState } from "./actions";

const initial: PaymentState = { error: null };

export type DeskTicket = {
  ticket_id: string;
  status: string;
  amount_due_qar: number;
  paid: boolean;
  complimentary_reason: string | null;
};

// Keeps the list and the amounts current while the page is open.
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 15000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}

export function PaymentActions({ ticket }: { ticket: DeskTicket }) {
  const [cash, cashAction, cashPending] = useActionState(recordCash, initial);
  const [free, freeAction, freePending] = useActionState(setComplimentary, initial);
  const id = ticket.ticket_id;
  const due = Number(ticket.amount_due_qar);

  if (ticket.paid) {
    return <p role="status" className={ui.ok}>{cash.ok ?? "Paid."} The driver can hand over the car.</p>;
  }

  if (ticket.complimentary_reason) {
    return (
      <form action={freeAction} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="ticket_id" value={id} />
        <p className="text-sm"><strong>Complimentary</strong> · {ticket.complimentary_reason}</p>
        <button type="submit" name="undo" value="1" disabled={freePending} className={ui.secondary}>Undo</button>
        {free.error && <p role="alert" className={`${ui.error} w-full`}>{free.error}</p>}
      </form>
    );
  }

  return (
    <div className="flex flex-wrap items-start gap-5">
      {ticket.status === "ready" ? (
        <form action={cashAction} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="ticket_id" value={id} />
          <div className="w-36">
            <label htmlFor={`cash-${id}`} className={ui.label}>Cash received</label>
            <input id={`cash-${id}`} name="received" type="number" min={due} step="0.01" placeholder={due.toFixed(2)} required className={ui.input} />
          </div>
          <button type="submit" disabled={cashPending} className={ui.dark}>{cashPending ? "Saving…" : "Record cash"}</button>
          {cash.error && <p role="alert" className={`${ui.error} w-full`}>{cash.error}</p>}
        </form>
      ) : (
        <p className="self-center text-sm text-muted">{qar(due)} if collected now. Cash can be recorded when the car is ready.</p>
      )}
      <details>
        <summary className="flex h-11 cursor-pointer items-center text-sm font-bold text-blue">Make complimentary</summary>
        <form action={freeAction} className="mt-2 flex flex-wrap items-end gap-2">
          <input type="hidden" name="ticket_id" value={id} />
          <div className="w-52">
            <label htmlFor={`why-${id}`} className={ui.label}>Reason</label>
            <input id={`why-${id}`} name="reason" required maxLength={200} className={ui.input} />
          </div>
          <button type="submit" disabled={freePending} className={ui.secondary}>No charge</button>
          {free.error && <p role="alert" className={`${ui.error} w-full`}>{free.error}</p>}
        </form>
      </details>
    </div>
  );
}
