"use client";

import { useActionState, useState } from "react";
import { ui } from "@/components/ui";
import type { VenueOption } from "@/lib/venue-scope";
import type { LateFeeRule } from "@/lib/price-plans";
import { proposeLateFee, proposePrice, type PriceState } from "./actions";

const initial: PriceState = { error: null };

export function ProposeForm({ venues }: { venues: VenueOption[] }) {
  const [state, action, pending] = useActionState(proposePrice, initial);
  const [venueId, setVenueId] = useState(venues[0]?.id ?? "");
  const venue = venues.find((v) => v.id === venueId);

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
        <div>
          <label htmlFor="valet_fee_qar" className={ui.label}>Valet fee (QAR)</label>
          <input id="valet_fee_qar" name="valet_fee_qar" type="number" min="0" step="0.01" required className={ui.input} />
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

export function LateFeeForm({
  venues,
  rules,
}: {
  venues: { id: string; name: string }[];
  rules: Record<string, LateFeeRule>;
}) {
  const [state, action, pending] = useActionState(proposeLateFee, initial);
  const [venueId, setVenueId] = useState(venues[0]?.id ?? "");

  return (
    <form action={action} className="flex flex-col gap-3.5">
      <div>
        <label htmlFor="late_venue_id" className={ui.label}>Venue</label>
        <select
          id="late_venue_id"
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
      {/* The key starts the fields again from the chosen venue's own rule */}
      <LateFeeFields key={`${venueId}-${JSON.stringify(rules[venueId])}`} rule={rules[venueId]} />
      {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
      {state.ok && <p role="status" className={ui.ok}>{state.ok}</p>}
      <button type="submit" disabled={pending} className={`${ui.dark} self-start`}>
        {pending ? "Sending…" : "Send for approval"}
      </button>
    </form>
  );
}

function LateFeeFields({ rule }: { rule: LateFeeRule | undefined }) {
  // Controlled, so a refused form keeps what was typed
  const [charge, setCharge] = useState(rule !== undefined && rule.included_hours !== null && rule.late_fee_qar > 0);
  const [included, setIncluded] = useState(String(rule?.included_hours ?? ""));
  const [start, setStart] = useState(
    rule && rule.late_fee_start_hour !== rule.included_hours ? String(rule.late_fee_start_hour ?? "") : "",
  );
  const [fee, setFee] = useState(rule && rule.late_fee_qar > 0 ? String(rule.late_fee_qar) : "");

  return (
    <>
      <fieldset>
        <legend className={ui.label}>Late fee</legend>
        <div className="flex flex-wrap gap-2">
          {[true, false].map((on) => (
            <label
              key={String(on)}
              className={`flex h-11 cursor-pointer items-center rounded-[10px] border-[1.5px] px-4 text-sm font-bold focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue ${
                charge === on ? "border-navy bg-navy text-white" : "border-line bg-white"
              }`}
            >
              <input
                type="radio"
                name="charge"
                value={on ? "yes" : "no"}
                checked={charge === on}
                onChange={() => setCharge(on)}
                className="sr-only"
              />
              {on ? "Charge a late fee" : "No late fee"}
            </label>
          ))}
        </div>
      </fieldset>
      {charge && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="included_hours" className={ui.label}>Included hours</label>
            <input id="included_hours" name="included_hours" type="number" min="0" max="72" step="1" required value={included} onChange={(e) => setIncluded(e.target.value)} className={ui.input} />
          </div>
          <div>
            <label htmlFor="late_fee_start_hour" className={ui.label}>Starts after hour</label>
            <input id="late_fee_start_hour" name="late_fee_start_hour" type="number" min="0" max="72" step="1" placeholder={included || "Same"} aria-describedby="late-fee-help" value={start} onChange={(e) => setStart(e.target.value)} className={ui.input} />
          </div>
          <div>
            <label htmlFor="late_fee_qar" className={ui.label}>Late fee (QAR)</label>
            <input id="late_fee_qar" name="late_fee_qar" type="number" min="0.01" step="0.01" required value={fee} onChange={(e) => setFee(e.target.value)} className={ui.input} />
          </div>
          <p id="late-fee-help" className="text-xs text-muted sm:col-span-3">
            Hours count from check-in. Leave &quot;Starts after hour&quot; empty to charge as soon as the included hours are over.
          </p>
        </div>
      )}
    </>
  );
}
