import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireVenueStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { openCars, venueOverview } from "@/lib/venue-overview";
import { ui } from "@/components/ui";
import { AddEntranceForm, AddVenueForm, EditVenueForm, EntranceRow, VenueOpenButton, type Venue } from "./forms";

export const metadata = { title: "Venues · ValetFlow" };

type Row = {
  id: string;
  name: string;
  name_ar: string | null;
  address: string | null;
  opening_hours: string | null;
  status: "active" | "suspended";
  locations: { id: string; name: string; name_ar: string | null; status: "active" | "suspended"; created_at: string }[];
};

export default function VenuesPage() {
  return (
    <>
      <h1 className="text-[26px] font-extrabold">Venues</h1>
      <p className="mt-1 text-sm text-muted">
        Your venues and their entrances. A closed venue or entrance takes no new cars, and its history is kept.
      </p>
      <Suspense fallback={<p className="mt-5 text-sm text-muted">Loading venues…</p>}>
        <Venues />
      </Suspense>
    </>
  );
}

async function Venues() {
  const profile = await requireVenueStaff();
  if (profile.role !== "company_admin") redirect("/venue");
  const supabase = await createClient();
  const [{ data, error }, numbers] = await Promise.all([
    supabase
      .from("venues")
      .select("id, name, name_ar, address, opening_hours, status, locations(id, name, name_ar, status, created_at)")
      .order("created_at"),
    venueOverview(),
  ]);
  if (error) throw new Error(`Could not load venues: ${error.message}`);

  const cars = new Map(numbers.map((v) => [v.venue_id, openCars(v)]));
  const venues: Venue[] = (data as Row[]).map((v) => ({
    id: v.id,
    name: v.name,
    name_ar: v.name_ar,
    address: v.address,
    opening_hours: v.opening_hours,
    open: v.status === "active",
    openCars: cars.get(v.id) ?? 0,
    entrances: [...v.locations]
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((l) => ({ id: l.id, name: l.name, name_ar: l.name_ar, open: l.status === "active" })),
  }));

  return (
    <div className="mt-5 flex flex-col gap-4">
      {venues.map((v) => (
        <section key={v.id} aria-label={v.name} className={`${ui.card} p-[22px]`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold">
                {v.name} {!v.open && <span className={`${ui.badgeMuted} ml-1 align-middle`}>Closed</span>}
              </h2>
              <p className="mt-0.5 text-sm text-muted">
                {[v.address, v.opening_hours, v.openCars === 1 ? "1 open ticket" : `${v.openCars} open tickets`]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <VenueOpenButton venue={v} />
          </div>
          <div className="mt-4 flex flex-wrap gap-6">
            <div className="min-w-0 flex-[1_1_360px]">
              <EditVenueForm venue={v} />
            </div>
            <div className="min-w-0 flex-[1_1_420px]">
              <h3 className="mb-1.5 text-[13px] font-bold">Entrances</h3>
              <ul className="mb-3 flex flex-col gap-2">
                {v.entrances.map((e) => (
                  <EntranceRow key={e.id} entrance={e} />
                ))}
              </ul>
              <AddEntranceForm venueId={v.id} />
            </div>
          </div>
        </section>
      ))}
      <section className={`${ui.card} p-[22px]`}>
        <h2 className="mb-4 text-lg font-extrabold">Add a venue</h2>
        <AddVenueForm />
      </section>
    </div>
  );
}
