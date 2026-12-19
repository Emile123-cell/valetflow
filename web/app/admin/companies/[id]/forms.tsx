"use client";

import { useActionState } from "react";
import { ui } from "@/components/ui";
import {
  saveTerms,
  addVenue,
  addLocation,
  createCompanyAdmin,
  resetCompanyAdminPassword,
  type FormState,
  type AdminState,
  type ResetState,
} from "../actions";

const initial: FormState = { error: null };

export function TermsForm({
  companyId,
  commission,
  minCommission,
  subscription,
}: {
  companyId: string;
  commission: number | null;
  minCommission: number | null;
  subscription: number | null;
}) {
  const [state, action, pending] = useActionState(saveTerms, initial);
  return (
    <form action={action} className="flex flex-col gap-3.5">
      <input type="hidden" name="company_id" value={companyId} />
      <div>
        <label htmlFor="commission_pct" className={ui.label}>Commission per ticket (%)</label>
        <input id="commission_pct" name="commission_pct" type="number" min="0" max="100" step="0.01" required defaultValue={commission ?? ""} className={ui.input} />
      </div>
      <div>
        <label htmlFor="min_commission_qar" className={ui.label}>Minimum commission per ticket (QAR)</label>
        <input id="min_commission_qar" name="min_commission_qar" type="number" min="0" step="0.01" defaultValue={minCommission ?? 0} className={ui.input} />
      </div>
      <div>
        <label htmlFor="subscription_fee_qar" className={ui.label}>Monthly subscription (QAR)</label>
        <input id="subscription_fee_qar" name="subscription_fee_qar" type="number" min="0" step="0.01" defaultValue={subscription ?? 0} className={ui.input} />
      </div>
      {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
      {state.ok && <p role="status" className={ui.ok}>{state.ok}</p>}
      <button type="submit" disabled={pending} className={`${ui.dark} self-start`}>
        {pending ? "Saving…" : "Save"}
      </button>
    </form>
  );
}

export function AddVenueForm({ companyId }: { companyId: string }) {
  const [state, action, pending] = useActionState(addVenue, initial);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="company_id" value={companyId} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="venue_name" className={ui.label}>Venue name</label>
          <input id="venue_name" name="name" required className={ui.input} />
        </div>
        <div>
          <label htmlFor="venue_name_ar" className={ui.label}>Arabic name (optional)</label>
          <input id="venue_name_ar" name="name_ar" dir="rtl" className={ui.input} />
        </div>
        <div>
          <label htmlFor="first_entrance" className={ui.label}>First entrance</label>
          <input id="first_entrance" name="first_entrance" placeholder="Main entrance" className={ui.input} />
        </div>
      </div>
      {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
      {state.ok && <p role="status" className={ui.ok}>{state.ok}</p>}
      <button type="submit" disabled={pending} className={`${ui.primary} self-start`}>
        {pending ? "Adding…" : "Add venue"}
      </button>
    </form>
  );
}

export function AddLocationForm({ venueId }: { venueId: string }) {
  const [state, action, pending] = useActionState(addLocation, initial);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="venue_id" value={venueId} />
      <div className="min-w-0 flex-[1_1_200px]">
        <label htmlFor={`loc-${venueId}`} className="sr-only">New entrance name</label>
        <input id={`loc-${venueId}`} name="name" placeholder="New entrance, e.g. Ballroom entrance" required className={ui.input} />
      </div>
      <button type="submit" disabled={pending} className={ui.secondary}>
        {pending ? "Adding…" : "Add entrance"}
      </button>
      {state.error && <p role="alert" className={`${ui.error} basis-full`}>{state.error}</p>}
    </form>
  );
}

const adminInitial: AdminState = { error: null };

export function AddAdminForm({ companyId }: { companyId: string }) {
  const [state, action, pending] = useActionState(createCompanyAdmin, adminInitial);
  return (
    <div className="flex flex-col gap-3">
      <form action={action} className="flex flex-col gap-3">
        <input type="hidden" name="company_id" value={companyId} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="admin_name" className={ui.label}>Full name</label>
            <input id="admin_name" name="full_name" required className={ui.input} />
          </div>
          <div>
            <label htmlFor="admin_email" className={ui.label}>Email</label>
            <input id="admin_email" name="email" type="email" required className={ui.input} />
          </div>
        </div>
        {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
        <button type="submit" disabled={pending} className={`${ui.primary} self-start`}>
          {pending ? "Creating…" : "Create company admin login"}
        </button>
      </form>

      {state.tempPassword && (
        <div role="status" className="rounded-xl border-2 border-blue bg-blue-soft p-4">
          <p className="text-sm font-extrabold">Login created. Share these details privately:</p>
          <p className="mt-2 text-sm">Email: <span className="font-bold">{state.email}</span></p>
          <p className="text-sm">
            Temporary password:{" "}
            <span className="select-all rounded bg-white px-2 py-0.5 font-mono text-base font-bold">
              {state.tempPassword}
            </span>
          </p>
          <p className="mt-2 text-xs text-muted">
            This password is shown only once. They&apos;ll be able to change it after signing in.
          </p>
        </div>
      )}
    </div>
  );
}

const resetInitial: ResetState = { error: null };

export function ResetPasswordButton({ userId }: { userId: string }) {
  const [state, action, pending] = useActionState(resetCompanyAdminPassword, resetInitial);
  return (
    <div className="flex flex-col items-end gap-2">
      <form action={action}>
        <input type="hidden" name="user_id" value={userId} />
        <button type="submit" disabled={pending} className="text-[13px] font-bold text-blue disabled:opacity-60">
          {pending ? "Resetting…" : "Reset password"}
        </button>
      </form>
      {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
      {state.tempPassword && (
        <p role="status" className="rounded-lg bg-white px-3 py-2 text-sm">
          New temporary password:{" "}
          <span className="select-all font-mono font-bold">{state.tempPassword}</span>
        </p>
      )}
    </div>
  );
}
