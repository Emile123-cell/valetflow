"use client";

import { useActionState } from "react";
import { ui } from "@/components/ui";
import type { VenueOption } from "@/lib/venue-scope";
import { createCards, type CardsState } from "./actions";

const initial: CardsState = { error: null };

export function CreateCardsForm({ venues }: { venues: VenueOption[] }) {
  const [state, action, pending] = useActionState(createCards, initial);
  return (
    <form action={action} className="flex flex-col gap-3.5">
      <div>
        <label htmlFor="venue_id" className={ui.label}>Venue</label>
        <select id="venue_id" name="venue_id" required className={ui.input}>
          {venues.map((v) => (
            <option key={v.id} value={v.id}>{v.name}</option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="count" className={ui.label}>Number of cards</label>
        <input id="count" name="count" type="number" min={1} max={200} defaultValue={20} required className={ui.input} />
        <p className="mt-1 text-xs text-muted">10 cards fit on one A4 page.</p>
      </div>
      {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
      <button type="submit" disabled={pending} className={`${ui.primary} self-start`}>
        {pending ? "Creating…" : "Create and print"}
      </button>
    </form>
  );
}
