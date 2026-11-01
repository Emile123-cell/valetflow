import { Suspense } from "react";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ui, qar } from "@/components/ui";
import { ReviewForm } from "./review-form";

export const metadata = { title: "Price approvals · ValetFlow admin" };

type Plan = {
  id: string;
  venue_id: string;
  location_id: string | null;
  valet_fee_qar: number;
  grace_minutes: number;
  late_fee_qar: number;
  status: string;
  created_at: string;
  reviewed_at: string | null;
  venues: { name: string; companies: { name: string } | null } | null;
  locations: { name: string } | null;
  proposer: { full_name: string | null } | null;
};

function day(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Qatar",
  });
}

function change(next: string, prev: string | undefined): string {
  if (prev === undefined) return "new";
  return next === prev ? "no change" : `was ${prev}`;
}

export default function ApprovalsPage() {
  return (
    <>
      <h1 className="text-[26px] font-extrabold">Price approvals</h1>
      <p className="mt-1 text-sm text-muted">Nothing goes live until you approve it.</p>
      <Suspense fallback={<p className="mt-5 text-sm text-muted">Loading requests…</p>}>
        <Approvals />
      </Suspense>
    </>
  );
}

async function Approvals() {
  await requireSuperAdmin();
  const supabase = await createClient();
  const { data } = await supabase
    .from("price_plans")
    .select(
      "id, venue_id, location_id, valet_fee_qar, grace_minutes, late_fee_qar, status, created_at, reviewed_at, venues(name, companies(name)), locations(name), proposer:profiles!price_plans_proposed_by_fkey(full_name)",
    )
    .in("status", ["pending", "approved"])
    .order("created_at", { ascending: true });

  const plans = (data ?? []) as unknown as Plan[];
  const pending = plans.filter((p) => p.status === "pending");

  // The price currently live for the same venue + entrance, to compare against
  function currentFor(p: Plan): Plan | undefined {
    return plans
      .filter(
        (a) =>
          a.status === "approved" &&
          a.venue_id === p.venue_id &&
          (a.location_id ?? "") === (p.location_id ?? ""),
      )
      .sort((a, b) => (b.reviewed_at ?? "").localeCompare(a.reviewed_at ?? ""))[0];
  }

  if (pending.length === 0) {
    return (
      <div className={`${ui.card} mt-5 p-6 text-sm text-muted`}>
        No price requests waiting. When a venue proposes a price, it appears here.
      </div>
    );
  }

  return (
    <div className="mt-5 flex flex-col gap-3">
      {pending.map((p) => {
        const cur = currentFor(p);
        return (
          <article key={p.id} className={`${ui.card} flex flex-wrap items-start gap-5 px-[22px] py-5`}>
            <div className="min-w-0 flex-[1_1_220px]">
              <div className="text-base font-extrabold">
                {p.venues?.companies?.name} · {p.venues?.name}
              </div>
              <div className="mt-0.5 text-[13px] text-muted">
                {p.locations ? p.locations.name : "Whole venue"} · sent {day(p.created_at)}
                {p.proposer?.full_name ? ` by ${p.proposer.full_name}` : ""}
              </div>
            </div>
            <div className="grid flex-[2_1_320px] grid-cols-3 gap-3">
              <Cell label="Valet fee" value={qar(Number(p.valet_fee_qar))} hint={change(qar(Number(p.valet_fee_qar)), cur && qar(Number(cur.valet_fee_qar)))} />
              <Cell label="Free wait" value={`${p.grace_minutes} min`} hint={change(`${p.grace_minutes} min`, cur && `${cur.grace_minutes} min`)} />
              <Cell label="Late fee" value={qar(Number(p.late_fee_qar))} hint={change(qar(Number(p.late_fee_qar)), cur && qar(Number(cur.late_fee_qar)))} />
            </div>
            <div className="flex-[1_1_260px]">
              <ReviewForm planId={p.id} />
            </div>
          </article>
        );
      })}
    </div>
  );
}

function Cell({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div>
      <div className="text-xs text-muted">{label}</div>
      <div className="text-[15px] font-extrabold">{value}</div>
      <div className="text-xs text-muted">{hint}</div>
    </div>
  );
}
