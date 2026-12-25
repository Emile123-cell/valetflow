"use client";

import { useActionState } from "react";
import { ui } from "@/components/ui";
import {
  addEntrance,
  createVenue,
  saveEntrance,
  saveVenue,
  setEntranceOpen,
  setVenueOpen,
  type VenueState,
} from "./actions";

const initial: VenueState = { error: null };

export type Entrance = { id: string; name: string; name_ar: string | null; open: boolean };
export type Venue = {
  id: string;
  name: string;
  name_ar: string | null;
  address: string | null;
  opening_hours: string | null;
  open: boolean;
  openCars: number;
  entrances: Entrance[];
};

function Result({ state }: { state: VenueState }) {
  return (
    <>
      {state.error && <p role="alert" className={ui.error}>{state.error}</p>}
      {state.ok && <p role="status" className={ui.ok}>{state.ok}</p>}
    </>
  );
}

function VenueFields({ id, venue }: { id: string; venue?: Venue }) {
  return (
    <>
      <div>
        <label htmlFor={`${id}-name`} className={ui.label}>Venue name</label>
        <input id={`${id}-name`} name="name" required defaultValue={venue?.name} className={ui.input} />
      </div>
      <div>
        <label htmlFor={`${id}-name-ar`} className={ui.label}>Arabic name (optional)</label>
        <input id={`${id}-name-ar`} name="name_ar" dir="rtl" defaultValue={venue?.name_ar ?? ""} className={ui.input} />
      </div>
      <div>
        <label htmlFor={`${id}-address`} className={ui.label}>Address (optional)</label>
        <input id={`${id}-address`} name="address" defaultValue={venue?.address ?? ""} className={ui.input} />
      </div>
      <div>
        <label htmlFor={`${id}-hours`} className={ui.label}>Opening hours (optional)</label>
        <input id={`${id}-hours`} name="opening_hours" defaultValue={venue?.opening_hours ?? ""} placeholder="Daily 10:00 to 02:00" className={ui.input} />
      </div>
    </>
  );
}

export function AddVenueForm() {
  const [state, action, pending] = useActionState(createVenue, initial);
  return (
    <form action={action} className="flex flex-col gap-3.5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <VenueFields id="new" />
        <div>
          <label htmlFor="new-entrance" className={ui.label}>First entrance</label>
          <input id="new-entrance" name="first_entrance" placeholder="Main entrance" className={ui.input} />
        </div>
      </div>
      <Result state={state} />
      <button type="submit" disabled={pending} className={`${ui.primary} self-start`}>
        {pending ? "Adding…" : "Add venue"}
      </button>
    </form>
  );
}

export function EditVenueForm({ venue }: { venue: Venue }) {
  const [state, action, pending] = useActionState(saveVenue, initial);
  return (
    <form action={action} className="flex flex-col gap-3.5">
      <input type="hidden" name="venue_id" value={venue.id} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <VenueFields id={venue.id} venue={venue} />
      </div>
      <Result state={state} />
      <button type="submit" disabled={pending} className={`${ui.dark} self-start`}>
        {pending ? "Saving…" : "Save details"}
      </button>
    </form>
  );
}

export function VenueOpenButton({ venue }: { venue: Venue }) {
  const [state, action, pending] = useActionState(setVenueOpen, initial);
  const cars = venue.openCars === 1 ? "1 car is" : `${venue.openCars} cars are`;
  return (
    <form
      action={action}
      onSubmit={(e) => {
        const question =
          `Close ${venue.name}? Drivers can't check in new cars there until you reopen it.` +
          (venue.openCars > 0 ? ` ${cars} still there and can be returned as normal.` : "");
        if (venue.open && !confirm(question)) e.preventDefault();
      }}
      className="flex flex-col items-end gap-2"
    >
      <input type="hidden" name="venue_id" value={venue.id} />
      <input type="hidden" name="open" value={venue.open ? "no" : "yes"} />
      <button type="submit" disabled={pending} className={ui.secondary}>
        {pending ? "Saving…" : venue.open ? "Close venue" : "Reopen venue"}
      </button>
      <Result state={state} />
    </form>
  );
}

export function EntranceRow({ entrance }: { entrance: Entrance }) {
  const [saveState, save, saving] = useActionState(saveEntrance, initial);
  const [openState, toggle, toggling] = useActionState(setEntranceOpen, initial);
  return (
    <li className="flex flex-wrap items-end gap-2">
      <form action={save} className="flex min-w-0 flex-[1_1_340px] flex-wrap items-end gap-2">
        <input type="hidden" name="location_id" value={entrance.id} />
        <input name="name" required aria-label="Entrance name" defaultValue={entrance.name} className={`${ui.input} flex-[1_1_140px]`} />
        <input name="name_ar" dir="rtl" aria-label={`Arabic name of ${entrance.name}`} placeholder="Arabic name" defaultValue={entrance.name_ar ?? ""} className={`${ui.input} flex-[1_1_140px]`} />
        <button type="submit" disabled={saving} className={ui.secondary}>
          {saving ? "Saving…" : "Save"}
        </button>
      </form>
      <form
        action={toggle}
        onSubmit={(e) => {
          if (entrance.open && !confirm(`Close ${entrance.name}? Its drivers can't check in new cars until you reopen it.`)) {
            e.preventDefault();
          }
        }}
      >
        <input type="hidden" name="location_id" value={entrance.id} />
        <input type="hidden" name="open" value={entrance.open ? "no" : "yes"} />
        <button type="submit" disabled={toggling} className={ui.secondary}>
          {toggling ? "Saving…" : entrance.open ? "Close" : "Reopen"}
          <span className="sr-only"> {entrance.name}</span>
        </button>
      </form>
      {!entrance.open && <span className={`${ui.badgeMuted} mb-2.5`}>Closed</span>}
      <Result state={saveState.error || saveState.ok ? saveState : openState} />
    </li>
  );
}

export function AddEntranceForm({ venueId }: { venueId: string }) {
  const [state, action, pending] = useActionState(addEntrance, initial);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="venue_id" value={venueId} />
      <input name="name" required aria-label="New entrance name" placeholder="New entrance, e.g. Ballroom" className={`${ui.input} flex-[1_1_140px]`} />
      <input name="name_ar" dir="rtl" aria-label="New entrance Arabic name" placeholder="Arabic name" className={`${ui.input} flex-[1_1_140px]`} />
      <button type="submit" disabled={pending} className={ui.primary}>
        {pending ? "Adding…" : "Add entrance"}
      </button>
      <Result state={state} />
    </form>
  );
}
