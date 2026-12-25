import { Suspense } from "react";
import Link from "next/link";
import { requireVenueStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { openCars, since, sum, venueOverview } from "@/lib/venue-overview";
import { LiveUpdates } from "@/components/live-updates";
import { Stat } from "@/components/stat";
import { ui, qar } from "@/components/ui";
import { CancelTicket } from "./cancel-ticket";

export const metadata = { title: "Live board · ValetFlow" };

// The board's sections, most urgent first
const SECTIONS = [
  { title: "Waiting for a driver", statuses: ["requested"] },
  { title: "On the way", statuses: ["accepted", "retrieving"] },
  { title: "Ready at the entrance", statuses: ["ready"] },
  { title: "Checked in, not parked yet", statuses: ["checked_in"] },
  { title: "Parked", statuses: ["parked"] },
];

const MAX_ROWS = 500;

type TicketRow = {
  id: string;
  plate_number: string;
  car_make: string | null;
  car_model: string | null;
  car_color: string | null;
  parking_spot: string | null;
  key_number: string | null;
  status: string;
  created_at: string;
  requested_at: string | null;
  accepted_at: string | null;
  ready_at: string | null;
  venues: { name: string } | null;
  locations: { name: string } | null;
  driver: { full_name: string | null } | null;
};

// When the car reached its current step
function stepStart(t: TicketRow): string {
  if (t.status === "ready") return t.ready_at ?? t.created_at;
  if (t.status === "accepted" || t.status === "retrieving") return t.accepted_at ?? t.created_at;
  if (t.status === "requested") return t.requested_at ?? t.created_at;
  return t.created_at;
}

export default function LiveBoardPage({ searchParams }: PageProps<"/venue">) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[26px] font-extrabold">Live board</h1>
        <LiveUpdates />
      </div>
      <Suspense fallback={<p className="mt-5 text-sm text-muted">Loading live board…</p>}>
        <LiveBoard searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function LiveBoard({ searchParams }: Pick<PageProps<"/venue">, "searchParams">) {
  const profile = await requireVenueStaff();
  const params = await searchParams;
  const supabase = await createClient();

  const venues = await venueOverview();
  const venueId = venues.find((v) => v.venue_id === params.venue)?.venue_id ?? "";
  const plate = typeof params.plate === "string" ? params.plate.trim() : "";
  const shown = venueId ? venues.filter((v) => v.venue_id === venueId) : venues;

  let query = supabase
    .from("tickets")
    .select(
      "id, plate_number, car_make, car_model, car_color, parking_spot, key_number, status, created_at, requested_at, accepted_at, ready_at, venues(name), locations(name), driver:profiles!tickets_assigned_driver_id_fkey(full_name)",
    )
    .not("status", "in", "(completed,cancelled)");
  if (venueId) query = query.eq("venue_id", venueId);
  if (plate) query = query.ilike("plate_number", `%${plate.replace(/[%_\\]/g, "")}%`);
  // Requested cars first, so the limit can only ever hide parked ones
  const { data: tickets, error } = await query
    .order("requested_at", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(MAX_ROWS);

  const rows = (tickets ?? []) as unknown as TicketRow[];
  const waiting = sum(shown, (v) => v.waiting);
  const total = sum(shown, openCars);
  const canAct = profile.role === "venue_manager";
  const sections = SECTIONS.map((s) => ({
    ...s,
    rows: rows
      .filter((t) => s.statuses.includes(t.status))
      .sort((a, b) => stepStart(a).localeCompare(stepStart(b))),
  })).filter((s) => s.rows.length > 0);

  return (
    <>
      <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
        <Stat label="Waiting for a driver" value={String(waiting)} highlight={waiting > 0} />
        <Stat label="On the way" value={String(sum(shown, (v) => v.on_the_way))} />
        <Stat label="Ready" value={String(sum(shown, (v) => v.ready))} />
        <Stat label="Parked" value={String(sum(shown, (v) => v.parked + v.checked_in))} />
        <Stat
          label="Drivers on shift"
          value={`${sum(shown, (v) => v.drivers_on_shift)} of ${sum(shown, (v) => v.drivers_total)}`}
        />
        <Stat label="Today's revenue" value={qar(sum(shown, (v) => v.revenue_today_qar))} small />
      </div>

      <form method="get" className={`${ui.card} mt-4 flex flex-wrap items-end gap-3 p-4`}>
        {venues.length > 1 && (
          <div className="flex-[1_1_200px]">
            <label htmlFor="venue" className={ui.label}>Venue</label>
            <select id="venue" name="venue" key={venueId} defaultValue={venueId} className={ui.input}>
              <option value="">All venues</option>
              {venues.map((v) => (
                <option key={v.venue_id} value={v.venue_id}>{v.venue_name}</option>
              ))}
            </select>
          </div>
        )}
        <div className="flex-[1_1_200px]">
          <label htmlFor="plate" className={ui.label}>Plate</label>
          <input id="plate" name="plate" key={plate} defaultValue={plate} placeholder="Any part of the plate" className={ui.input} />
        </div>
        <button type="submit" className={ui.secondary}>Show</button>
      </form>

      <div className={`${ui.card} relative mt-4 overflow-x-auto`}>
        {error ? (
          <p role="alert" className="p-6 text-sm font-semibold text-warn">
            Could not load the cars. The board tries again by itself in a few seconds.
          </p>
        ) : sections.length === 0 ? (
          <p className="p-6 text-sm text-muted">
            {plate
              ? `No open ticket with a plate like "${plate}".`
              : "No cars right now. Cars appear here as soon as a driver checks one in."}
          </p>
        ) : (
          <table className="w-full min-w-[520px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-muted">
                <th className="px-3 py-3.5 font-bold">Car</th>
                <th className="px-3 py-3.5 font-bold">{shown.length > 1 ? "Venue · Entrance" : "Entrance"}</th>
                <th className="px-3 py-3.5 font-bold">Spot · Key</th>
                <th className="px-3 py-3.5 font-bold">Driver</th>
                <th className="px-3 py-3.5 font-bold">Time</th>
                {canAct && (
                  <th className="px-3 py-3.5 font-bold"><span className="sr-only">Actions</span></th>
                )}
              </tr>
            </thead>
            {sections.map((s) => (
              <tbody key={s.title}>
                <tr className="border-t border-line bg-ground">
                  <th scope="rowgroup" colSpan={canAct ? 6 : 5} className="px-3 py-2.5 text-left text-[13px] font-extrabold">
                    {s.title} · {s.rows.length}
                  </th>
                </tr>
                {s.rows.map((t) => (
                  <tr key={t.id} className="border-t border-line">
                    <td className="px-3 py-2.5">
                      <div className="whitespace-nowrap font-extrabold">{t.plate_number}</div>
                      <div className="text-[13px] text-muted">
                        {[t.car_color, t.car_make, t.car_model].filter(Boolean).join(" ")}
                      </div>
                    </td>
                    <td className="px-3 py-3.5">
                      {shown.length > 1 ? `${t.venues?.name} · ` : ""}
                      {t.locations?.name}
                    </td>
                    <td className="px-3 py-3.5">
                      {t.parking_spot ?? "—"} · {t.key_number ? `#${t.key_number}` : "—"}
                    </td>
                    <td className="px-3 py-3.5 text-muted">{t.driver?.full_name ?? "—"}</td>
                    <td className="px-3 py-3.5 text-muted">{since(stepStart(t))}</td>
                    {canAct && (
                      <td className="px-3 py-1 text-right">
                        {(t.status === "parked" || t.status === "checked_in") && (
                          <CancelTicket ticketId={t.id} plate={t.plate_number} />
                        )}
                        {t.status === "ready" && (
                          <Link href="/venue/payments" className="inline-flex h-11 items-center px-2 text-[13px] font-bold text-blue">
                            Payment<span className="sr-only"> for {t.plate_number}</span>
                          </Link>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        )}
      </div>
      {!plate && total > rows.length && !error && (
        <p className="mt-3 text-sm font-semibold">
          Showing {rows.length} of {total} cars. Search by plate to find a parked car that isn&apos;t listed.
        </p>
      )}
      <p className="mt-3 text-xs text-muted">
        Customer names and phone numbers are not shown to venue staff.
      </p>
    </>
  );
}
