import { Suspense } from "react";
import { requireCare } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ui, qar } from "@/components/ui";
import { RefundForm, WaiveForm } from "./forms";

export const metadata = { title: "Trip lookup · ValetFlow care" };

type Trip = {
  ticket_id: string;
  ticket_code: string;
  plate_number: string;
  car: string | null;
  status: string;
  company_name: string;
  venue_name: string;
  customer_email: string | null;
  customer_phone: string | null;
  created_at: string;
  ready_at: string | null;
  completed_at: string | null;
  valet_fee_qar: number;
  late_fee_qar: number;
  late_fee_waived_qar: number | null;
  late_fee_waived_at: string | null;
  payment_id: string | null;
  payment_method: string | null;
  payment_status: string | null;
  amount_paid_qar: number | null;
};

const STATUS: Record<string, string> = {
  parked: "Parked",
  requested: "Requested",
  accepted: "Accepted",
  retrieving: "Being retrieved",
  ready: "Ready",
  completed: "Handed over",
  cancelled: "Cancelled",
};

function when(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Qatar",
  });
}

export default function CarePage({ searchParams }: PageProps<"/care">) {
  return (
    <>
      <h1 className="text-[26px] font-extrabold">Trip lookup</h1>
      <p className="mt-1 text-sm text-muted">
        Search by ticket code, plate, printed card code, or the guest&apos;s email or phone.
      </p>
      <Suspense fallback={<p className="mt-5 text-sm text-muted">Loading…</p>}>
        <Lookup searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Lookup({ searchParams }: { searchParams: PageProps<"/care">["searchParams"] }) {
  await requireCare();
  const params = await searchParams;
  const raw = params.q;
  const q = (Array.isArray(raw) ? raw[0] : raw ?? "").trim();

  let trips: Trip[] = [];
  let problem: string | null = null;
  if (q) {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("care_find_tickets", { p_query: q });
    if (error) {
      problem = error.message.includes("at least 3") ? "Type at least 3 characters." : "Search failed. Try again.";
    } else {
      trips = (data ?? []) as Trip[];
    }
  }

  return (
    <>
      <form method="get" className={`${ui.card} mt-5 flex flex-wrap items-end gap-3 p-4`}>
        <div className="flex-[1_1_280px]">
          <label htmlFor="q" className={ui.label}>Search</label>
          <input id="q" name="q" defaultValue={q} autoFocus className={ui.input} />
        </div>
        <button type="submit" className={ui.dark}>Search</button>
      </form>

      {problem && <p role="alert" className={`${ui.error} mt-3`}>{problem}</p>}
      {q && !problem && trips.length === 0 && (
        <p className={`${ui.card} mt-3 p-6 text-sm text-muted`}>No trips found for “{q}”.</p>
      )}

      <div className="mt-3 flex flex-col gap-3">
        {trips.map((t) => {
          const paid = t.payment_status === "paid";
          const lateFeeCharged =
            paid && t.amount_paid_qar !== null && Number(t.amount_paid_qar) > Number(t.valet_fee_qar);
          const canWaive =
            !t.late_fee_waived_at && t.status !== "cancelled" && (Number(t.late_fee_qar) > 0 || lateFeeCharged);
          return (
            <article key={t.ticket_id} className={`${ui.card} flex flex-wrap gap-5 px-[22px] py-5`}>
              <div className="min-w-0 flex-[1_1_240px]">
                <div className="text-base font-extrabold">
                  {t.plate_number} <span className="font-semibold text-muted">· {t.ticket_code}</span>
                </div>
                <div className="mt-0.5 text-[13px] text-muted">
                  {[t.car, `${t.company_name} · ${t.venue_name}`].filter(Boolean).join(" · ")}
                </div>
                <div className="mt-0.5 text-[13px] text-muted">
                  {[t.customer_email, t.customer_phone].filter(Boolean).join(" · ") || "Guest without the app"}
                </div>
              </div>
              <div className="grid flex-[2_1_360px] grid-cols-3 gap-3 text-sm">
                <div>
                  <div className="text-xs text-muted">Status</div>
                  <div className="font-bold">{STATUS[t.status] ?? t.status}</div>
                  <div className="text-xs text-muted">Parked {when(t.created_at)}</div>
                  {t.completed_at && <div className="text-xs text-muted">Handed over {when(t.completed_at)}</div>}
                </div>
                <div>
                  <div className="text-xs text-muted">Guest paid</div>
                  <div className="font-bold">
                    {t.amount_paid_qar !== null ? qar(Number(t.amount_paid_qar)) : "Not yet"}
                  </div>
                  <div className="text-xs text-muted">
                    {t.payment_method ?? ""}
                    {t.payment_status === "refunded" ? " · refunded" : ""}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted">Late fee</div>
                  <div className="font-bold">
                    {t.late_fee_waived_at
                      ? `Waived (${qar(Number(t.late_fee_waived_qar ?? 0))})`
                      : qar(Number(t.late_fee_qar))}
                  </div>
                  <div className="text-xs text-muted">Valet fee {qar(Number(t.valet_fee_qar))}</div>
                </div>
              </div>
              <div className="flex flex-[1_1_220px] flex-col gap-2">
                {canWaive && <WaiveForm ticketId={t.ticket_id} />}
                {paid && t.payment_id && <RefundForm paymentId={t.payment_id} />}
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
