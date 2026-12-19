import { Suspense } from "react";
import { requireVenueStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ui, qar } from "@/components/ui";

export const metadata = { title: "Earnings · ValetFlow" };

type Summary = {
  owed_qar: number;
  today_qar: number;
  last_7_days_qar: number;
  payouts_received_qar: number;
};

type Trip = {
  ticket_id: string;
  ticket_code: string;
  plate_number: string;
  venue_name: string;
  method: string | null;
  completed_at: string | null;
  net_share_qar: number;
  refunded: boolean;
};

type Payout = { id: string; amount_qar: number; reference: string | null; created_at: string };

function day(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Qatar",
  });
}

export default function EarningsPage() {
  return (
    <>
      <h1 className="text-[26px] font-extrabold">Earnings</h1>
      <p className="mt-1 text-sm text-muted">Your share after the platform fee, from cars handed over.</p>
      <Suspense fallback={<p className="mt-5 text-sm text-muted">Loading earnings…</p>}>
        <Earnings />
      </Suspense>
    </>
  );
}

async function Earnings() {
  const profile = await requireVenueStaff();
  if (profile.role !== "company_admin") {
    return (
      <div className={`${ui.card} mt-5 p-6 text-sm text-muted`}>
        Earnings are visible to your company admin only.
      </div>
    );
  }

  const supabase = await createClient();
  const [{ data: summaryRows }, { data: tripRows }, { data: payoutRows }] = await Promise.all([
    supabase.rpc("my_earnings"),
    supabase.rpc("my_recent_trips", { p_limit: 50 }),
    supabase.from("payouts").select("id, amount_qar, reference, created_at").order("created_at", { ascending: false }).limit(20),
  ]);
  const summary = ((summaryRows ?? []) as Summary[])[0];
  const trips = (tripRows ?? []) as Trip[];
  const payouts = (payoutRows ?? []) as Payout[];
  const owed = Number(summary?.owed_qar ?? 0);

  return (
    <>
      <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
        <Stat label={owed < 0 ? "You owe (cash fees)" : "Owed to you"} value={qar(Math.abs(owed))} />
        <Stat label="Today" value={qar(Number(summary?.today_qar ?? 0))} />
        <Stat label="Last 7 days" value={qar(Number(summary?.last_7_days_qar ?? 0))} />
        <Stat label="Payouts received" value={qar(Number(summary?.payouts_received_qar ?? 0))} />
      </div>

      <section className={`${ui.card} mt-4 overflow-x-auto`}>
        <h2 className="px-[22px] pb-1.5 pt-[18px] text-lg font-extrabold">Recent trips</h2>
        {trips.length === 0 ? (
          <p className="px-[22px] pb-6 pt-2 text-sm text-muted">No trips yet. Earnings appear when a car is handed over.</p>
        ) : (
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-muted">
                <th className="px-[22px] py-3 font-bold">Handed over</th>
                <th className="px-[22px] py-3 font-bold">Car</th>
                <th className="px-[22px] py-3 font-bold">Venue</th>
                <th className="px-[22px] py-3 font-bold">Paid by</th>
                <th className="px-[22px] py-3 text-right font-bold">Your share</th>
              </tr>
            </thead>
            <tbody>
              {trips.map((t) => (
                <tr key={t.ticket_id} className="border-t border-line">
                  <td className="px-[22px] py-3">{day(t.completed_at)}</td>
                  <td className="px-[22px] py-3 font-bold">
                    {t.plate_number} <span className="font-medium text-muted">· {t.ticket_code}</span>
                  </td>
                  <td className="px-[22px] py-3">{t.venue_name}</td>
                  <td className="px-[22px] py-3">{t.method ?? ""}</td>
                  <td className="px-[22px] py-3 text-right">
                    {qar(Number(t.net_share_qar))}
                    {t.refunded ? <span className="text-xs text-muted"> · refunded</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className={`${ui.card} mt-4 overflow-x-auto`}>
        <h2 className="px-[22px] pb-1.5 pt-[18px] text-lg font-extrabold">Payouts</h2>
        {payouts.length === 0 ? (
          <p className="px-[22px] pb-6 pt-2 text-sm text-muted">No payouts yet.</p>
        ) : (
          <table className="w-full min-w-[420px] border-collapse text-sm">
            <tbody>
              {payouts.map((p) => (
                <tr key={p.id} className="border-t border-line">
                  <td className="px-[22px] py-3">{day(p.created_at)}</td>
                  <td className="px-[22px] py-3">{p.reference ?? ""}</td>
                  <td className="px-[22px] py-3 text-right font-bold">{qar(Number(p.amount_qar))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[14px] bg-white px-5 py-[18px]">
      <div className="text-[13px] font-semibold text-muted">{label}</div>
      <div className="mt-1.5 text-[22px] font-extrabold">{value}</div>
    </div>
  );
}
