import { Suspense } from "react";
import { requireVenueStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { venuesInScope } from "@/lib/venue-scope";
import { ui } from "@/components/ui";
import { AddStaffForm, ResetStaffButton, RemoveStaffButton } from "./forms";

export const metadata = { title: "Staff · ValetFlow" };

type StaffRow = {
  id: string;
  full_name: string | null;
  role: "driver" | "venue_manager";
  venue_id: string | null;
  location_id: string | null;
  is_active: boolean;
};

const STATE_LABEL: Record<string, string> = {
  off_shift: "Off shift",
  available: "Available",
  busy: "On a job",
};

export default function StaffPage({ searchParams }: PageProps<"/venue/staff">) {
  return (
    <>
      <h1 className="text-[26px] font-extrabold">Staff</h1>
      <p className="mt-1 text-sm text-muted">
        Drivers sign in to the driver app. Each driver works at one entrance.
      </p>
      <Suspense fallback={<p className="mt-5 text-sm text-muted">Loading staff…</p>}>
        <Staff searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Staff({ searchParams }: Pick<PageProps<"/venue/staff">, "searchParams">) {
  const profile = await requireVenueStaff();
  const venues = await venuesInScope(profile);
  const params = await searchParams;
  const venueId = venues.find((v) => v.id === params.venue)?.id ?? "";
  const supabase = await createClient();

  const [{ data: people }, { data: states }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, role, venue_id, location_id, is_active")
      .in("role", ["driver", "venue_manager"])
      .eq("is_active", true)
      .order("full_name"),
    supabase.from("driver_status").select("driver_id, state"),
  ]);

  const rows = ((people ?? []) as StaffRow[]).filter((p) => !venueId || p.venue_id === venueId);
  // New staff can only be placed at venues and entrances that are open
  const openVenues = venues
    .filter((v) => v.open)
    .map((v) => ({ ...v, locations: v.locations.filter((l) => l.open) }));
  const stateOf = new Map((states ?? []).map((s) => [s.driver_id as string, s.state as string]));
  const venueName = new Map(venues.map((v) => [v.id, v.name]));
  const locationName = new Map(venues.flatMap((v) => v.locations.map((l) => [l.id, l.name] as const)));
  const isCompanyAdmin = profile.role === "company_admin";

  return (
    <div className="mt-5 flex flex-wrap items-start gap-4">
      <section className={`${ui.card} min-w-0 flex-[2_1_460px] overflow-x-auto`}>
        {venues.length > 1 && (
          <form method="get" className="flex flex-wrap items-end gap-3 border-b border-line p-4">
            <div className="flex-[1_1_200px]">
              <label htmlFor="venue" className={ui.label}>Venue</label>
              <select id="venue" name="venue" key={venueId} defaultValue={venueId} className={ui.input}>
                <option value="">All venues</option>
                {venues.map((v) => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </select>
            </div>
            <button type="submit" className={ui.secondary}>Show</button>
          </form>
        )}
        {rows.length === 0 ? (
          <p className="p-6 text-sm text-muted">{venueId ? "No staff at this venue yet." : "No staff yet. Add your first driver with the form."}</p>
        ) : (
          <table className="w-full min-w-[600px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-muted">
                <th className="px-5 py-3.5 font-bold">Name</th>
                <th className="px-5 py-3.5 font-bold">Role</th>
                <th className="px-5 py-3.5 font-bold">Works at</th>
                <th className="px-5 py-3.5 font-bold">Now</th>
                <th className="px-5 py-3.5 font-bold"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="border-t border-line align-top">
                  <td className="px-5 py-3.5 font-bold">{p.full_name ?? "Unnamed"}</td>
                  <td className="px-5 py-3.5">{p.role === "driver" ? "Driver" : "Venue manager"}</td>
                  <td className="px-5 py-3.5">
                    {venueName.get(p.venue_id ?? "") ?? "—"}
                    {p.location_id ? ` · ${locationName.get(p.location_id) ?? ""}` : ""}
                  </td>
                  <td className="px-5 py-3.5">
                    {p.role === "driver" ? (
                      <span className={stateOf.get(p.id) && stateOf.get(p.id) !== "off_shift" ? ui.badgeActive : ui.badgeMuted}>
                        {STATE_LABEL[stateOf.get(p.id) ?? "off_shift"]}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    {(isCompanyAdmin || p.role === "driver") && p.id !== profile.id && (
                      <div className="flex flex-col items-end gap-2">
                        <ResetStaffButton userId={p.id} />
                        <RemoveStaffButton userId={p.id} name={p.full_name ?? "this person"} />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className={`${ui.card} min-w-0 flex-[1_1_340px] p-[22px]`}>
        <h2 className="mb-4 text-lg font-extrabold">
          {isCompanyAdmin ? "Add a driver or venue manager" : "Add a driver"}
        </h2>
        <AddStaffForm venues={openVenues} canAddManagers={isCompanyAdmin} />
      </section>
    </div>
  );
}
