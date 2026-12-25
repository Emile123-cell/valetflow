import { Suspense } from "react";
import { requireVenueStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { venuesInScope } from "@/lib/venue-scope";
import { ui, qar } from "@/components/ui";
import { PLAN_COLUMNS, currentPlan, describeLateFee, lateFeeRule, latestPlan, type Plan } from "@/lib/price-plans";
import { LateFeeForm, ProposeForm } from "./propose-form";

export const metadata = { title: "Prices · ValetFlow" };

type ReviewedPlan = Plan & { review_note: string | null };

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

// "no late fee" or "late fee QAR 15.00 after 4 hours"
function lateFeeText(plan: Plan): string {
  const rule = describeLateFee(lateFeeRule(plan), qar);
  return rule === "No late fee" ? "no late fee" : `late fee ${rule}`;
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
  if (!venues.some((v) => v.open)) {
    return <p className="mt-5 text-sm text-muted">No open venues yet. Your company admin adds them on the Venues page.</p>;
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("price_plans")
    .select(`${PLAN_COLUMNS}, review_note`)
    .in("venue_id", venues.map((v) => v.id))
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not load prices: ${error.message}`);

  const plans = data as unknown as ReviewedPlan[];
  const venueName = new Map(venues.map((v) => [v.id, v.name]));
  const locationName = new Map(venues.flatMap((v) => v.locations.map((l) => [l.id, l.name] as const)));

  const openVenues = venues.filter((v) => v.open);
  const rules = Object.fromEntries(
    venues.map((v) => [v.id, lateFeeRule(latestPlan(plans, v.id, null))]),
  );

  return (
    <>
      <div className="mt-5 flex flex-wrap items-start gap-4">
        <section className={`${ui.card} min-w-0 flex-[1_1_340px] p-[22px]`}>
          <h2 className="text-[13px] font-bold uppercase tracking-wider text-muted">Current approved prices</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {venues.map((venue) => {
              const plan = currentPlan(plans, venue.id, null);
              const overrides = venue.locations.flatMap((l) => {
                const own = currentPlan(plans, venue.id, l.id);
                return own ? [{ location: l, plan: own }] : [];
              });
              return (
                <li key={venue.id} className="rounded-xl bg-ground px-4 py-3">
                  <div className="text-[15px] font-extrabold">{venue.name}</div>
                  {plan ? (
                    <div className="mt-1 text-sm">
                      {qar(Number(plan.valet_fee_qar))} · {lateFeeText(plan)}
                    </div>
                  ) : (
                    <div className="mt-1 text-sm font-semibold text-warn">
                      {overrides.length > 0
                        ? "No approved price for the whole venue. Only the entrances below can check in cars."
                        : "No approved price yet. Drivers can't check in cars here until one is approved."}
                    </div>
                  )}
                  {overrides.map(({ location, plan: own }) => (
                    <div key={location.id} className="mt-1 text-sm">
                      <span className="font-bold">{location.name} only:</span> {qar(Number(own.valet_fee_qar))} ·{" "}
                      {lateFeeText(own)}
                    </div>
                  ))}
                </li>
              );
            })}
          </ul>
        </section>

        <section className={`${ui.card} min-w-0 flex-[1_1_380px] p-[22px]`}>
          <h2 className="mb-4 text-lg font-extrabold">Propose a new price</h2>
          <ProposeForm venues={openVenues} />
        </section>

        <section className={`${ui.card} min-w-0 flex-[1_1_380px] p-[22px]`}>
          <h2 className="mb-1 text-lg font-extrabold">Late-fee rule</h2>
          <p className="mb-4 text-sm text-muted">
            One rule for the whole venue. It is worked out when the car is handed over, and staff can&apos;t change it on a ticket.
          </p>
          <LateFeeForm venues={openVenues} rules={rules} />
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
                <th className="px-[22px] py-3 font-bold">Valet fee · Late fee</th>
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
                    {qar(Number(p.valet_fee_qar))} · {describeLateFee(lateFeeRule(p), qar)}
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
