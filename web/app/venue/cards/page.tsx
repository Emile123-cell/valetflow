import { Suspense } from "react";
import Link from "next/link";
import { requireVenueStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { venuesInScope } from "@/lib/venue-scope";
import { ui } from "@/components/ui";
import { CreateCardsForm } from "./create-form";

export const metadata = { title: "Ticket cards · ValetFlow" };

export default function CardsPage() {
  return (
    <>
      <h1 className="text-[26px] font-extrabold">Ticket cards</h1>
      <p className="mt-1 text-sm text-muted">
        For customers without the app. They scan the card to see their car and ask for it. Cards are reused, and work at one venue only.
      </p>
      <Suspense fallback={<p className="mt-5 text-sm text-muted">Loading cards…</p>}>
        <Cards />
      </Suspense>
    </>
  );
}

async function Cards() {
  const venues = await venuesInScope(await requireVenueStaff());
  const supabase = await createClient();
  const { data } = await supabase
    .from("ticket_cards")
    .select("batch_id, venue_id, created_at")
    .not("batch_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(1000);

  const venueName = new Map(venues.map((v) => [v.id, v.name]));
  const batches = new Map<string, { venue: string; createdAt: string; count: number }>();
  for (const c of data ?? []) {
    const b = batches.get(c.batch_id);
    if (b) b.count += 1;
    else batches.set(c.batch_id, { venue: venueName.get(c.venue_id) ?? "", createdAt: c.created_at, count: 1 });
  }

  return (
    <div className="mt-5 flex flex-wrap items-start gap-4">
      <section className={`${ui.card} min-w-0 flex-[2_1_420px] overflow-x-auto`}>
        {batches.size === 0 ? (
          <p className="p-6 text-sm text-muted">No cards printed yet. Create the first sheet here.</p>
        ) : (
          <table className="w-full min-w-[420px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-muted">
                <th className="px-5 py-3.5 font-bold">Created</th>
                <th className="px-5 py-3.5 font-bold">Venue</th>
                <th className="px-5 py-3.5 font-bold">Cards</th>
                <th className="px-5 py-3.5"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {[...batches].map(([id, b]) => (
                <tr key={id} className="border-t border-line">
                  <td className="px-5 py-3.5 font-bold">
                    {new Date(b.createdAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Qatar" })}
                  </td>
                  <td className="px-5 py-3.5">{b.venue}</td>
                  <td className="px-5 py-3.5">{b.count}</td>
                  <td className="px-5 py-3.5 text-right">
                    <Link href={`/venue-cards/print?batch=${id}`} className="font-bold text-blue">Print again</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className={`${ui.card} min-w-0 flex-[1_1_300px] p-[22px]`}>
        <h2 className="mb-4 text-lg font-extrabold">New sheet</h2>
        {venues.length === 0 ? (
          <p className="text-sm text-muted">No venues yet.</p>
        ) : (
          <CreateCardsForm venues={venues} />
        )}
      </section>
    </div>
  );
}
