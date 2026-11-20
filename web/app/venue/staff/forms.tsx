"use client";

import { useActionState, useState } from "react";
import { ui } from "@/components/ui";
import type { VenueOption } from "@/lib/venue-scope";
import { createStaff, resetStaffPassword, removeStaff, type StaffState } from "./actions";

const initial: StaffState = { error: null };

export function AddStaffForm({
  venues,
  canAddManagers,
}: {
  venues: VenueOption[];
  canAddManagers: boolean;
}) {
  const [state, action, pending] = useActionState(createStaff, initial);
  const [role, setRole] = useState<"driver" | "venue_manager">("driver");
  const [venueId, setVenueId] = useState(venues[0]?.id ?? "");
  const venue = venues.find((v) => v.id === venueId);

  if (venues.length === 0) {
    return <p className="text-sm text-muted">No venues yet. Ask the platform admin to add one.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      <form action={action} className="flex flex-col gap-3.5">
        {canAddManagers ? (
          <fieldset>
            <legend className={ui.label}>Role</legend>
            <div className="flex gap-2">
              {(["driver", "venue_manager"] as const).map((r) => (
                <label
                  key={r}
                  className={`flex h-11 cursor-pointer items-center gap-2 rounded-[10px] border-[1.5px] px-4 text-sm font-bold ${
                    role === r ? "border-navy bg-navy text-white" : "border-line bg-white"
                  }`}
                >
                  <input
                    type="radio"
                    name="role"
                    value={r}
                    checked={role === r}
                    onChange={() => setRole(r)}
                    className="sr-only"
                  />
                  {r === "driver" ? "Valet driver" : "Venue manager"}
                </label>
              ))}
            </div>
          </fieldset>
        ) : (
          <input type="hidden" name="role" value="driver" />
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="full_name" className={ui.label}>Full name</label>
            <input id="full_name" name="full_name" required className={ui.input} />
          </div>
          <div>
            <label htmlFor="email" className={ui.label}>Email (used to sign in)</label>
            <input id="email" name="email" type="email" required className={ui.input} />
          </div>
          <div>
            <label htmlFor="phone" className={ui.label}>Mobile (optional)</label>
            <input id="phone" name="phone" type="tel" placeholder="+974" className={ui.input} />
          </div>
          <div>
            <label htmlFor="venue_id" className={ui.label}>Venue</label>
            <select
              id="venue_id"
              name="venue_id"
              value={venueId}
              onChange={(e) => setVenueId(e.target.value)}
              className={ui.input}
            >
              {venues.map((v) => (
                <option key={v.id} value={v.id}>{v.name}</option>
              ))}
            </select>
          </div>
          {role === "driver" && (
            <div>
              <label htmlFor="location_id" className={ui.label}>Entrance (drivers work at one)</label>
              <select id="location_id" name="location_id" className={ui.input} key={venueId}>
                {venue?.locations.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </div>
          )}
        </div>

        {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
        <button type="submit" disabled={pending} className={`${ui.primary} self-start`}>
          {pending ? "Creating…" : role === "driver" ? "Add driver" : "Add venue manager"}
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
            Shown only once. They&apos;ll choose their own password the first time they sign in.
          </p>
        </div>
      )}
    </div>
  );
}

export function ResetStaffButton({ userId }: { userId: string }) {
  const [state, action, pending] = useActionState(resetStaffPassword, initial);
  return (
    <div className="flex flex-col items-end gap-1">
      <form action={action}>
        <input type="hidden" name="user_id" value={userId} />
        <button type="submit" disabled={pending} className="text-[13px] font-bold text-blue disabled:opacity-60">
          {pending ? "Resetting…" : "Reset password"}
        </button>
      </form>
      {state.error && <p role="alert" className="text-xs font-semibold text-warn">{state.error}</p>}
      {state.tempPassword && (
        <p role="status" className="text-sm">
          New temporary password:{" "}
          <span className="select-all font-mono font-bold">{state.tempPassword}</span>
        </p>
      )}
    </div>
  );
}

export function RemoveStaffButton({ userId, name }: { userId: string; name: string }) {
  const [state, action, pending] = useActionState(removeStaff, initial);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!confirm(`Remove ${name}? They won't be able to sign in any more. Their past tickets stay in the history.`)) {
          e.preventDefault();
        }
      }}
      className="flex flex-col items-end gap-1"
    >
      <input type="hidden" name="user_id" value={userId} />
      <button type="submit" disabled={pending} className="text-[13px] font-bold text-warn disabled:opacity-60">
        {pending ? "Removing…" : "Remove"}
      </button>
      {state.error && <p role="alert" className="text-xs font-semibold text-warn">{state.error}</p>}
    </form>
  );
}
