import { Suspense } from "react";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ui, qar } from "@/components/ui";
import { day, monthName } from "@/lib/dates";
import { GenerateForm, SettlementActions } from "./forms";

export const metadata = { title: "Settlements and invoices · ValetFlow admin" };

type Row = {
  id: string;
  period_start: string;
  paid_tickets: number;
  cash_collected_qar: number;
  cash_commission_owed_qar: number;
  subscription_qar: number;
  total_due_qar: number;
  status: "draft" | "issued" | "paid";
  due_date: string | null;
  paid_at: string | null;
  paid_reference: string | null;
  companies: { name: string } | null;
  subscription_invoices: { invoice_no: string | null } | null;
};

const BADGE = {
  draft: ui.badgeMuted,
  issued: "rounded-xl bg-warn-bg px-2.5 py-1 text-xs font-extrabold text-warn",
  paid: ui.badgeActive,
};

const LABEL = { draft: "Draft", issued: "Waiting for payment", paid: "Paid" };

export default function SettlementsPage() {
  return (
    <>
      <h1 className="text-[26px] font-extrabold">Settlements and invoices</h1>
      <p className="mt-1 text-sm text-muted">
        On the 1st, each company gets a draft for the month that ended: your commission on its paid tickets plus its
        subscription. The company sees it once you issue it.
      </p>
      <Suspense fallback={<p className="mt-5 text-sm text-muted">Loading settlements…</p>}>
        <Settlements />
      </Suspense>
    </>
  );
}

// Last finished month in Qatar, as "2026-11".
function lastMonth(): string {
  const now = new Date(Date.now() + 3 * 60 * 60 * 1000);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
}

async function Settlements() {
  await requireSuperAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("settlements")
    .select(
      "id, period_start, paid_tickets, cash_collected_qar, cash_commission_owed_qar, subscription_qar, total_due_qar, status, due_date, paid_at, paid_reference, companies(name), subscription_invoices(invoice_no)",
    )
    .order("period_start", { ascending: false })
    .order("created_at")
    .limit(500);
  const rows = (data ?? []) as unknown as Row[];
  const months = [...new Set(rows.map((r) => r.period_start))];
  const waiting = rows.filter((r) => r.status === "issued").reduce((s, r) => s + Number(r.total_due_qar), 0);

  return (
    <>
      <div className={`${ui.card} mt-5 flex flex-wrap items-end justify-between gap-4 px-[22px] py-5`}>
        <div>
          <div className="text-[13px] font-semibold text-muted">Waiting for payment</div>
          <div className="mt-1 text-[22px] font-extrabold">{qar(waiting)}</div>
        </div>
        <GenerateForm lastMonth={lastMonth()} />
      </div>

      {error && <p role="alert" className={`${ui.error} mt-4`}>Could not load the settlements. Reload the page.</p>}
      {!error && rows.length === 0 && (
        <div className={`${ui.card} mt-4 p-6 text-sm text-muted`}>No settlements yet. The first drafts appear on the 1st of next month.</div>
      )}

      {months.map((month) => (
        <section key={month} className="mt-6">
          <h2 className="text-lg font-extrabold">{monthName(month)}</h2>
          <div className="mt-2 flex flex-col gap-3">
            {rows.filter((r) => r.period_start === month).map((r) => (
              <article key={r.id} className={`${ui.card} flex flex-wrap items-end gap-5 px-[22px] py-5`}>
                <div className="min-w-0 flex-[1_1_200px]">
                  <div className="text-base font-extrabold">{r.companies?.name}</div>
                  <div className="mt-0.5 text-[13px] text-muted">
                    {r.subscription_invoices?.invoice_no ?? "No subscription invoice"}
                    {r.status === "paid" ? ` · paid ${day(r.paid_at)}, ${r.paid_reference}` : ` · due ${day(r.due_date)}`}
                  </div>
                  <div className="mt-2"><span className={BADGE[r.status]}>{LABEL[r.status]}</span></div>
                </div>
                <div className="grid flex-[2_1_420px] grid-cols-2 gap-3 sm:grid-cols-4">
                  <Cell label="Company owes" value={qar(Number(r.total_due_qar))} strong />
                  <Cell label="Commission" value={qar(Number(r.cash_commission_owed_qar))} />
                  <Cell label="Subscription" value={qar(Number(r.subscription_qar))} />
                  <Cell label={`Cash from ${r.paid_tickets} tickets`} value={qar(Number(r.cash_collected_qar))} />
                </div>
                {r.status !== "paid" && (
                  <div className="flex-[1_1_360px]">
                    <SettlementActions id={r.id} status={r.status} />
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

function Cell({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div>
      <div className="text-xs text-muted">{label}</div>
      <div className={strong ? "text-[17px] font-extrabold" : "text-[15px] font-bold"}>{value}</div>
    </div>
  );
}
