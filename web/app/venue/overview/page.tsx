import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireVenueStaff } from "@/lib/auth";
import { openCars, since, sum, venueOverview } from "@/lib/venue-overview";
import { LiveUpdates } from "@/components/live-updates";
import { Stat } from "@/components/stat";
import { ui, qar } from "@/components/ui";

export const metadata = { title: "Overview · ValetFlow" };

export default function OverviewPage() {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[26px] font-extrabold">Overview</h1>
        <LiveUpdates />
      </div>
      <p className="mt-1 text-sm text-muted">
        All your venues today. Revenue is what guests paid for cars handed over today.
      </p>
      <Suspense fallback={<p className="mt-5 text-sm text-muted">Loading overview…</p>}>
        <Overview />
      </Suspense>
    </>
  );
}

async function Overview() {
  const profile = await requireVenueStaff();
  if (profile.role !== "company_admin") redirect("/venue");
  const venues = await venueOverview();

  return (
    <>
      <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
        <Stat label="Open tickets" value={String(sum(venues, openCars))} />
        <Stat label="Today's tickets" value={String(sum(venues, (v) => v.tickets_today))} />
        <Stat label="Handed over today" value={String(sum(venues, (v) => v.completed_today))} />
        <Stat label="Today's revenue" value={qar(sum(venues, (v) => v.revenue_today_qar))} small />
      </div>

      <section className={`${ui.card} mt-4 overflow-x-auto`}>
        <h2 className="px-[22px] pb-1.5 pt-[18px] text-lg font-extrabold">By venue</h2>
        {venues.length === 0 ? (
          <p className="px-[22px] pb-6 pt-2 text-sm text-muted">
            No venues yet. <Link href="/venue/venues" className="font-bold text-blue">Add your first venue</Link>
          </p>
        ) : (
          <table className="w-full min-w-[760px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-muted">
                <th className="px-[22px] py-3 font-bold">Venue</th>
                <th className="px-[22px] py-3 text-right font-bold">Open</th>
                <th className="px-[22px] py-3 text-right font-bold">Waiting</th>
                <th className="px-[22px] py-3 font-bold">Longest wait</th>
                <th className="px-[22px] py-3 text-right font-bold">Tickets today</th>
                <th className="px-[22px] py-3 text-right font-bold">Drivers on shift</th>
                <th className="px-[22px] py-3 text-right font-bold">Revenue today</th>
              </tr>
            </thead>
            <tbody>
              {venues.map((v) => (
                <tr key={v.venue_id} className="border-t border-line">
                  <td className="px-[22px] py-1.5">
                    <Link href={`/venue?venue=${v.venue_id}`} className="inline-flex min-h-11 items-center font-extrabold text-blue">
                      {v.venue_name}
                    </Link>
                    {v.status !== "active" && <span className={`${ui.badgeMuted} ml-2`}>Closed</span>}
                  </td>
                  <td className="px-[22px] py-1.5 text-right">{openCars(v)}</td>
                  <td className={`px-[22px] py-1.5 text-right ${v.waiting > 0 ? "font-extrabold text-warn" : ""}`}>{v.waiting}</td>
                  <td className="px-[22px] py-1.5">{v.longest_wait_since ? since(v.longest_wait_since) : "—"}</td>
                  <td className="px-[22px] py-1.5 text-right">{v.tickets_today}</td>
                  <td className="px-[22px] py-1.5 text-right">{v.drivers_on_shift} of {v.drivers_total}</td>
                  <td className="px-[22px] py-1.5 text-right font-bold">{qar(v.revenue_today_qar)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
