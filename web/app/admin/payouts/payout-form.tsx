"use client";

import { useActionState } from "react";
import { ui } from "@/components/ui";
import { recordPayout, type PayoutState } from "./actions";

const initial: PayoutState = { error: null };

export function PayoutForm({ companyId, owed }: { companyId: string; owed: number }) {
  const [state, action, pending] = useActionState(recordPayout, initial);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="company_id" value={companyId} />
      <div className="w-32">
        <label htmlFor={`amount-${companyId}`} className={ui.label}>Amount (QAR)</label>
        <input
          id={`amount-${companyId}`}
          name="amount"
          type="number"
          min="0.01"
          max={owed > 0 ? owed.toFixed(2) : undefined}
          step="0.01"
          required
          className={ui.input}
        />
      </div>
      <div className="w-44">
        <label htmlFor={`ref-${companyId}`} className={ui.label}>Transfer reference</label>
        <input id={`ref-${companyId}`} name="reference" required className={ui.input} />
      </div>
      <button type="submit" disabled={pending || owed <= 0} className={ui.dark}>
        {pending ? "Saving…" : "Record payout"}
      </button>
      {state.error && <p role="alert" className={`${ui.error} w-full`}>{state.error}</p>}
      {state.ok && <p role="status" className={`${ui.ok} w-full`}>{state.ok}</p>}
    </form>
  );
}
