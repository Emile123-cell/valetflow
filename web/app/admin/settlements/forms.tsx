"use client";

import { useActionState } from "react";
import { ui } from "@/components/ui";
import { generateBilling, updateSettlement, type BillingState } from "./actions";

const initial: BillingState = { error: null };

export function GenerateForm({ lastMonth }: { lastMonth: string }) {
  const [state, action, pending] = useActionState(generateBilling, initial);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <div className="w-44">
        <label htmlFor="month" className={ui.label}>Month</label>
        <input id="month" name="month" type="month" max={lastMonth} defaultValue={lastMonth} required className={ui.input} />
      </div>
      <button type="submit" disabled={pending} className={ui.secondary}>
        {pending ? "Creating…" : "Create missing drafts"}
      </button>
      {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
      {state.ok && <p role="status" className={ui.ok}>{state.ok}</p>}
    </form>
  );
}

export function SettlementActions({ id, status }: { id: string; status: "draft" | "issued" | "paid" }) {
  const [state, action, pending] = useActionState(updateSettlement, initial);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={id} />
      {status === "draft" && (
        <>
          <button type="submit" name="step" value="issue" disabled={pending} className={ui.dark}>Issue to company</button>
          <button type="submit" name="step" value="recalculate" disabled={pending} className={ui.secondary}>Recalculate</button>
        </>
      )}
      {status === "issued" && (
        <>
          {/* First in the form, so Enter in the field marks it paid */}
          <div className="w-44">
            <label htmlFor={`ref-${id}`} className={ui.label}>Transfer reference</label>
            <input id={`ref-${id}`} name="reference" className={ui.input} />
          </div>
          <button type="submit" name="step" value="paid" disabled={pending} className={ui.dark}>Mark as paid</button>
          <button type="submit" name="step" value="reopen" disabled={pending} className={ui.secondary}>Back to draft</button>
        </>
      )}
      {state.error && <p role="alert" className={`${ui.error} w-full`}>{state.error}</p>}
      {state.ok && <p role="status" className={`${ui.ok} w-full`}>{state.ok}</p>}
    </form>
  );
}
