"use client";

import { useActionState, useState } from "react";
import { ui } from "@/components/ui";
import type { VenueOption } from "@/lib/venue-scope";
import { proposePrice, type PriceState } from "./actions";

const initial: PriceState = { error: null };

export function ProposeForm({ venues }: { venues: VenueOption[] }) {
  const [state, action, pending] = useActionState(proposePrice, initial);
  const [venueId, setVenueId] = useState(venues[0]?.id ?? "");
  const venue = venues.find((v) => v.id === venueId);

  if (venues.length === 0) {
    return <p className="text-sm text-muted">No venues yet. Ask the platform admin to add one.</p>;
  }

  return (
    <form action={action} className="flex flex-col gap-3.5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
        <div>
          <label htmlFor="location_id" className={ui.label}>Applies to</label>
          <select id="location_id" name="location_id" className={ui.input} key={venueId}>
            <option value="">Whole venue</option>
            {venue?.locations.map((l) => (
              <option key={l.id} value={l.id}>{l.name} only</option>
            ))}
          </select>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div>
          <label htmlFor="valet_fee_qar" className={ui.label}>Valet fee (QAR)</label>
          <input id="valet_fee_qar" name="valet_fee_qar" type="number" min="0" step="0.01" required className={ui.input} />
        </div>
        <div>
          <label htmlFor="grace_minutes" className={ui.label}>Free wait (min)</label>
          <input id="grace_minutes" name="grace_minutes" type="number" min="0" max="240" step="1" required className={ui.input} />
        </div>
        <div>
          <label htmlFor="late_fee_qar" className={ui.label}>Late fee (QAR)</label>
          <input id="late_fee_qar" name="late_fee_qar" type="number" min="0" step="0.01" defaultValue="0" required className={ui.input} />
        </div>
      </div>
      {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
      {state.ok && <p role="status" className={ui.ok}>{state.ok}</p>}
      <button type="submit" disabled={pending} className={`${ui.dark} self-start`}>
        {pending ? "Sending…" : "Send for approval"}
      </button>
    </form>
  );
}
