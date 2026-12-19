import { Suspense } from "react";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ui, qar } from "@/components/ui";
import { PayoutForm } from "./payout-form";

export const metadata = { title: "Payouts · ValetFlow admin" };

type Balance = {
  company_id: string;
  company_name: string;
  status: string;
  owed_qar: number;
  card_share_qar: number;
  cash_commission_qar: number;
  payouts_qar: number;
  last_payout_at: string | null;
};

export default function PayoutsPage() {
  return (
    <>
      <h1 className="text-[26px] font-extrabold">Payouts</h1>
      <p className="mt-1 text-sm text-muted">
        What each company is owed: its share of card payments, minus the commission on cash it collected, minus payouts already made.
        Record a payout after the bank transfer has gone out.
      </p>
      <Suspense fallback={<p className="mt-5 text-sm text-muted">Loading balances…</p>}>
        <Balances />
      </Suspense>
    </>
  );
}

async function Balances() {
  await requireSuperAdmin();
  const supabase = await createClient();
  const { data } = await supabase.rpc("company_balances");
  const rows = (data ?? []) as Balance[];

  if (rows.length === 0) {
    return <div className={`${ui.card} mt-5 p-6 text-sm text-muted`}>No companies yet.</div>;
  }

  return (
    <div className="mt-5 flex flex-col gap-3">
      {rows.map((r) => {
        const owed = Number(r.owed_qar);
        return (
          <article key={r.company_id} className={`${ui.card} flex flex-wrap items-end gap-5 px-[22px] py-5`}>
            <div className="min-w-0 flex-[1_1_200px]">
              <div className="text-base font-extrabold">{r.company_name}</div>
              <div className="mt-0.5 text-[13px] text-muted">
                {r.status === "active" ? "Active" : "Suspended"}
                {r.last_payout_at
                  ? ` · last payout ${new Date(r.last_payout_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Qatar" })}`
                  : " · no payouts yet"}
              </div>
            </div>
            <div className="grid flex-[2_1_360px] grid-cols-4 gap-3">
              <Cell label="Owed now" value={qar(owed)} strong />
              <Cell label="Card share" value={qar(Number(r.card_share_qar))} />
              <Cell label="Cash commission due" value={qar(Number(r.cash_commission_qar))} />
              <Cell label="Paid out" value={qar(Number(r.payouts_qar))} />
            </div>
            <div className="flex-[1_1_360px]">
              {owed > 0 ? (
                <PayoutForm companyId={r.company_id} owed={owed} />
              ) : (
                <p className="text-sm text-muted">
                  {owed < 0 ? `This company owes the platform ${qar(-owed)} in cash commission.` : "Nothing owed right now."}
                </p>
              )}
            </div>
          </article>
        );
      })}
    </div>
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
