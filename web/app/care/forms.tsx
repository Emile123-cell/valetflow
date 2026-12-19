"use client";

import { useActionState, useState } from "react";
import { ui } from "@/components/ui";
import { refundTrip, waiveLateFee, type CareActionState } from "./actions";

const initial: CareActionState = { error: null };

// One small form for both actions: a reason, then confirm.
function ReasonForm({
  label,
  confirmLabel,
  hiddenName,
  hiddenValue,
  run,
}: {
  label: string;
  confirmLabel: string;
  hiddenName: string;
  hiddenValue: string;
  run: (prev: CareActionState, formData: FormData) => Promise<CareActionState>;
}) {
  const [state, action, pending] = useActionState(run, initial);
  const [open, setOpen] = useState(false);

  if (state.ok) return <p role="status" className={ui.ok}>{state.ok}</p>;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={ui.secondary}>
        {label}
      </button>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name={hiddenName} value={hiddenValue} />
      <label htmlFor={`reason-${hiddenName}-${hiddenValue}`} className={ui.label}>
        Reason (kept in the record)
      </label>
      <input id={`reason-${hiddenName}-${hiddenValue}`} name="reason" required className={ui.input} />
      {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={() => setOpen(false)} className={ui.secondary}>
          Cancel
        </button>
        <button type="submit" disabled={pending} className={ui.dark}>
          {pending ? "Saving…" : confirmLabel}
        </button>
      </div>
    </form>
  );
}

export function RefundForm({ paymentId }: { paymentId: string }) {
  return (
    <ReasonForm
      label="Refund trip"
      confirmLabel="Confirm refund"
      hiddenName="payment_id"
      hiddenValue={paymentId}
      run={refundTrip}
    />
  );
}

export function WaiveForm({ ticketId }: { ticketId: string }) {
  return (
    <ReasonForm
      label="Waive late fee"
      confirmLabel="Confirm waiver"
      hiddenName="ticket_id"
      hiddenValue={ticketId}
      run={waiveLateFee}
    />
  );
}
