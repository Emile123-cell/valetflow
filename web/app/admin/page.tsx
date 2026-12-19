import { Suspense } from "react";
import { io } from "next/cache";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Overview · ValetFlow admin" };

export default function AdminOverviewPage() {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <Overview />
    </Suspense>
  );
}

// Start of today in Qatar (UTC+3), as an ISO timestamp.
function startOfTodayInQatar(): string {
  const now = new Date();
  const qatar = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  qatar.setUTCHours(0, 0, 0, 0);
  return new Date(qatar.getTime() - 3 * 60 * 60 * 1000).toISOString();
}

function qar(amount: number): string {
  return `QAR ${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

type CompanyRow = {
  id: string;
  name: string;
  status: string;
  venues: { count: number }[];
};

async function Overview() {
  // Tell Next.js this part is computed per request (it reads the clock),
  // so it is never prerendered.
  await io();
  const profile = await requireSuperAdmin();
  const supabase = await createClient();
  const since = startOfTodayInQatar();

  const [tickets, ledger, pendingPrices, companies] =
    await Promise.all([
      supabase
        .from("tickets")
        .select("id", { count: "exact", head: true })
        .gte("created_at", since),
      // Money posted today (cars handed over), net of refunds and waivers.
      // Gross is read from the ledger, which only the super admin can see.
      supabase
        .from("ledger_entries")
        .select("gross_qar, commission_qar")
        .neq("entry_type", "payout")
        .gte("created_at", since),
      supabase
        .from("price_plans")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending"),
      supabase
        .from("companies")
        .select("id, name, status, venues(count)")
        .order("name"),
    ]);

  const collected = (ledger.data ?? []).reduce(
    (sum, e) => sum + Number(e.gross_qar),
    0,
  );
  const commission = (ledger.data ?? []).reduce(
    (sum, e) => sum + Number(e.commission_qar),
    0,
  );
  const companyRows = (companies.data ?? []) as CompanyRow[];

  return (
    <>
      <h1 className="text-[26px] font-extrabold">
        Welcome, {profile.fullName ?? "admin"}
      </h1>
      <p className="mt-1 text-sm text-muted">Today, across all companies</p>

      <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
        <div className="rounded-[14px] bg-navy px-5 py-[18px] text-white">
          <div className="text-[13px] font-semibold text-[#B9C4DD]">Your commission</div>
          <div className="mt-1.5 text-[26px] font-extrabold">{qar(commission)}</div>
          <div className="mt-1 text-xs text-[#B9C4DD]">Only visible to you</div>
        </div>
        <Stat label="Total collected" value={qar(collected)} />
        <Stat label="Tickets" value={String(tickets.count ?? 0)} />
        <Stat
          label="Price requests to review"
          value={String(pendingPrices.count ?? 0)}
          highlight={(pendingPrices.count ?? 0) > 0}
        />
      </div>

      <section className="mt-4 overflow-x-auto rounded-2xl bg-white">
        <h2 className="px-[22px] pb-1.5 pt-[18px] text-lg font-extrabold">Companies</h2>
        {companyRows.length === 0 ? (
          <p className="px-[22px] pb-6 pt-2 text-sm text-muted">
            No companies yet. You&apos;ll onboard the first one in the next step.
          </p>
        ) : (
          <table className="w-full min-w-[480px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-muted">
                <th className="px-[22px] py-3 font-bold">Company</th>
                <th className="px-[22px] py-3 font-bold">Venues</th>
                <th className="px-[22px] py-3 font-bold">Status</th>
              </tr>
            </thead>
            <tbody>
              {companyRows.map((c) => (
                <tr key={c.id} className="border-t border-line">
                  <td className="px-[22px] py-3.5 font-bold">{c.name}</td>
                  <td className="px-[22px] py-3.5">{c.venues?.[0]?.count ?? 0}</td>
                  <td className="px-[22px] py-3.5">
                    <span
                      className={
                        c.status === "active"
                          ? "rounded-xl bg-blue-soft px-2.5 py-1 text-xs font-extrabold text-blue-ink"
                          : "rounded-xl bg-[#F1F3F8] px-2.5 py-1 text-xs font-extrabold text-[#33405E]"
                      }
                    >
                      {c.status === "active" ? "Active" : "Suspended"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

function Stat({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-[14px] bg-white px-5 py-[18px] ${
        highlight ? "shadow-[inset_0_0_0_2px_#0066FF]" : ""
      }`}
    >
      <div className="text-[13px] font-semibold text-muted">{label}</div>
      <div className="mt-1.5 text-[26px] font-extrabold">{value}</div>
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading overview">
      <div className="h-8 w-64 rounded-lg bg-line" />
      <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[104px] rounded-[14px] bg-white" />
        ))}
      </div>
      <div className="mt-4 h-48 rounded-2xl bg-white" />
    </div>
  );
}
