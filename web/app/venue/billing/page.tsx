import { Suspense } from "react";
import { requireVenueStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ui, qar } from "@/components/ui";
import { day, monthName } from "@/lib/dates";

export const metadata = { title: "Billing · ValetFlow" };

type Settlement = {
  id: string;
  period_start: string;
  paid_tickets: number;
  platform_fees_qar: number;
  invoice_no: string | null;
  subscription_qar: number;
  total_due_qar: number;
  status: "issued" | "paid";
  issued_at: string;
  due_date: string | null;
  paid_at: string | null;
};

export default function BillingPage() {
  return (
    <>
      <h1 className="text-[26px] font-extrabold">Billing</h1>
      <p className="mt-1 text-sm text-muted">
        You keep the cash you collect. Each month you pay ValetFlow the platform fees on paid tickets plus your subscription.
      </p>
      <Suspense fallback={<p className="mt-5 text-sm text-muted">Loading billing…</p>}>
        <Billing />
      </Suspense>
    </>
  );
}

async function Billing() {
  const profile = await requireVenueStaff();
  if (profile.role !== "company_admin") {
    return <div className={`${ui.card} mt-5 p-6 text-sm text-muted`}>Billing is visible to your company admin only.</div>;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_settlements");
  if (error) return <p role="alert" className={`${ui.error} mt-5`}>Could not load your billing. Reload the page.</p>;
  const rows = (data ?? []) as Settlement[];
  const toPay = rows.filter((r) => r.status === "issued").reduce((s, r) => s + Number(r.total_due_qar), 0);

  return (
    <>
      <div className="mt-5 max-w-[280px] rounded-[14px] bg-white px-5 py-[18px]">
        <div className="text-[13px] font-semibold text-muted">To pay now</div>
        <div className="mt-1.5 text-[22px] font-extrabold">{qar(toPay)}</div>
      </div>
      <section className={`${ui.card} mt-4 overflow-x-auto`}>
        <h2 className="px-[22px] pb-1.5 pt-[18px] text-lg font-extrabold">Monthly settlements</h2>
        {rows.length === 0 ? (
          <p className="px-[22px] pb-6 pt-2 text-sm text-muted">Nothing yet. Your first settlement appears after the month ends.</p>
        ) : (
          <table className="w-full min-w-[820px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-muted">
                <th className="px-[22px] py-3 font-bold">Month</th>
                <th className="px-[22px] py-3 text-right font-bold">Paid tickets</th>
                <th className="px-[22px] py-3 text-right font-bold">Platform fees</th>
                <th className="px-[22px] py-3 text-right font-bold">Subscription</th>
                <th className="px-[22px] py-3 text-right font-bold">Total</th>
                <th className="px-[22px] py-3 font-bold">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="px-[22px] py-3.5 font-bold">{monthName(r.period_start)}</td>
                  <td className="px-[22px] py-3.5 text-right">{r.paid_tickets}</td>
                  <td className="px-[22px] py-3.5 text-right">{qar(Number(r.platform_fees_qar))}</td>
                  <td className="px-[22px] py-3.5 text-right">
                    {qar(Number(r.subscription_qar))}
                    {r.invoice_no && <div className="text-xs text-muted">Invoice {r.invoice_no}</div>}
                  </td>
                  <td className="px-[22px] py-3.5 text-right font-extrabold">{qar(Number(r.total_due_qar))}</td>
                  <td className="px-[22px] py-3.5">
                    {r.status === "paid" ? `Paid ${day(r.paid_at)}` : `Due ${day(r.due_date)}`}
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
