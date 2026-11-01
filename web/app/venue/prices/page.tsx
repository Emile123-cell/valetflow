import { Suspense } from "react";
import { requireVenueStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { venuesInScope } from "@/lib/venue-scope";
import { ui, qar } from "@/components/ui";
import { ProposeForm } from "./propose-form";

export const metadata = { title: "Prices · ValetFlow" };

type Plan = {
  id: string;
  venue_id: string;
  location_id: string | null;
  valet_fee_qar: number;
  grace_minutes: number;
  late_fee_qar: number;
  status: "pending" | "approved" | "rejected";
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
};

const BADGE = {
  pending: "rounded-xl bg-warn-bg px-2.5 py-1 text-xs font-extrabold text-warn",
  approved: ui.badgeActive,
  rejected: ui.badgeMuted,
};

function day(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Qatar",
  });
}

export default function PricesPage() {
  return (
    <>
      <h1 className="text-[26px] font-extrabold">Prices</h1>
      <p className="mt-1 text-sm text-muted">
        New prices start after the platform approves them. Cars already parked keep their original price.
      </p>
      <Suspense fallback={<p className="mt-5 text-sm text-muted">Loading prices…</p>}>
        <Prices />
      </Suspense>
    </>
  );
}

async function Prices() {
  const profile = await requireVenueStaff();
  const venues = await venuesInScope(profile);
  const supabase = await createClient();
  const { data } = await supabase
    .from("price_plans")
    .select("id, venue_id, location_id, valet_fee_qar, grace_minutes, late_fee_qar, status, review_note, created_at, reviewed_at")
    .in("venue_id", venues.map((v) => v.id).length ? venues.map((v) => v.id) : ["00000000-0000-0000-0000-000000000000"])
    .order("created_at", { ascending: false });

  const plans = (data ?? []) as Plan[];
  const venueName = new Map(venues.map((v) => [v.id, v.name]));
  const locationName = new Map(venues.flatMap((v) => v.locations.map((l) => [l.id, l.name] as const)));

  // Current approved price per venue (whole-venue plan, newest approval)
  const current = venues.map((v) => {
    const plan = plans
      .filter((p) => p.venue_id === v.id && p.status === "approved" && !p.location_id)
      .sort((a, b) => (b.reviewed_at ?? "").localeCompare(a.reviewed_at ?? ""))[0];
    return { venue: v, plan };
  });

  return (
    <>
      <div className="mt-5 flex flex-wrap items-start gap-4">
        <section className={`${ui.card} min-w-0 flex-[1_1_340px] p-[22px]`}>
          <h2 className="text-[13px] font-bold uppercase tracking-wider text-muted">Current approved prices</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {current.map(({ venue, plan }) => (
              <li key={venue.id} className="rounded-xl bg-ground px-4 py-3">
                <div className="text-[15px] font-extrabold">{venue.name}</div>
                {plan ? (
                  <div className="mt-1 text-sm">
                    {qar(Number(plan.valet_fee_qar))} · {plan.grace_minutes} min free · late fee{" "}
                    {qar(Number(plan.late_fee_qar))}
                  </div>
                ) : (
                  <div className="mt-1 text-sm font-semibold text-warn">
                    No approved price yet. Drivers can&apos;t check in cars here until one is approved.
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className={`${ui.card} min-w-0 flex-[1_1_380px] p-[22px]`}>
          <h2 className="mb-4 text-lg font-extrabold">Propose a new price</h2>
          <ProposeForm venues={venues} />
        </section>
      </div>

      <section className={`${ui.card} mt-4 overflow-x-auto`}>
        <h2 className="px-[22px] pb-1.5 pt-[18px] text-lg font-extrabold">Price requests</h2>
        {plans.length === 0 ? (
          <p className="px-[22px] pb-6 pt-2 text-sm text-muted">No requests yet.</p>
        ) : (
          <table className="w-full min-w-[700px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-muted">
                <th className="px-[22px] py-3 font-bold">Sent</th>
                <th className="px-[22px] py-3 font-bold">Applies to</th>
                <th className="px-[22px] py-3 font-bold">Fee · Free wait · Late fee</th>
                <th className="px-[22px] py-3 font-bold">Status</th>
                <th className="px-[22px] py-3 font-bold">Note</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((p) => (
                <tr key={p.id} className="border-t border-line">
                  <td className="px-[22px] py-3.5">{day(p.created_at)}</td>
                  <td className="px-[22px] py-3.5">
                    {venueName.get(p.venue_id)}
                    {p.location_id ? ` · ${locationName.get(p.location_id)}` : " · whole venue"}
                  </td>
                  <td className="px-[22px] py-3.5">
                    {qar(Number(p.valet_fee_qar))} · {p.grace_minutes} min · {qar(Number(p.late_fee_qar))}
                  </td>
                  <td className="px-[22px] py-3.5">
                    <span className={BADGE[p.status]}>
                      {p.status[0].toUpperCase() + p.status.slice(1)}
                    </span>
                  </td>
                  <td className="px-[22px] py-3.5 text-[#33405E]">{p.review_note ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
