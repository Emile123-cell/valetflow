"use client";

import { useActionState } from "react";
import { ui } from "@/components/ui";
import { onboardCompany, type FormState } from "./actions";

const initial: FormState = { error: null };

export function OnboardForm() {
  const [state, action, pending] = useActionState(onboardCompany, initial);

  return (
    <form action={action} className="flex flex-col gap-3.5">
      <div>
        <label htmlFor="name" className={ui.label}>Company name</label>
        <input id="name" name="name" required className={ui.input} />
      </div>
      <div>
        <label htmlFor="name_ar" className={ui.label}>Name in Arabic (optional)</label>
        <input id="name_ar" name="name_ar" dir="rtl" className={ui.input} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="contact_email" className={ui.label}>Contact email</label>
          <input id="contact_email" name="contact_email" type="email" className={ui.input} />
        </div>
        <div>
          <label htmlFor="contact_phone" className={ui.label}>Contact phone</label>
          <input id="contact_phone" name="contact_phone" type="tel" className={ui.input} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="commission_pct" className={ui.label}>Commission per ticket (%)</label>
          <input id="commission_pct" name="commission_pct" type="number" min="0" max="100" step="0.01" required className={ui.input} />
        </div>
        <div>
          <label htmlFor="min_commission_qar" className={ui.label}>Minimum commission per ticket (QAR)</label>
          <input id="min_commission_qar" name="min_commission_qar" type="number" min="0" step="0.01" defaultValue="0" className={ui.input} />
        </div>
        <div>
          <label htmlFor="subscription_fee_qar" className={ui.label}>Monthly subscription (QAR)</label>
          <input id="subscription_fee_qar" name="subscription_fee_qar" type="number" min="0" step="0.01" defaultValue="0" className={ui.input} />
        </div>
      </div>
      <p className="text-[13px] text-muted">
        The company will see its earnings after commission, never the percentage.
      </p>
      {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
      <button type="submit" disabled={pending} className={ui.primary}>
        {pending ? "Creating…" : "Create company"}
      </button>
    </form>
  );
}
