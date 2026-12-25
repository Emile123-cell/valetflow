import { Suspense } from "react";
import { requireVenueStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ui, qar } from "@/components/ui";
import { dayAndTime } from "@/lib/dates";
import { AutoRefresh, PaymentActions, type DeskTicket } from "./forms";

export const metadata = { title: "Payments · ValetFlow" };

type Row = DeskTicket & {
  ticket_code: string;
  plate_number: string;
  car: string | null;
  venue_name: string;
  location_name: string;
  driver_name: string | null;
  checked_in_at: string;
  valet_fee_qar: number;
};

export default function PaymentsPage() {
  return (
    <>
      <h1 className="text-[26px] font-extrabold">Payments</h1>
      <p className="mt-1 text-sm text-muted">
        A car can only be handed over once it is paid or complimentary. The amount includes the late fee when it applies.
      </p>
      <Suspense fallback={<p className="mt-5 text-sm text-muted">Loading cars…</p>}>
        <Desk />
      </Suspense>
    </>
  );
}

async function Desk() {
  const profile = await requireVenueStaff();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cash_desk");
  if (error) return <p role="alert" className={`${ui.error} mt-5`}>Could not load the cars. Reload the page.</p>;

  const rows = (data ?? []) as Row[];
  const ready = rows.filter((r) => r.status === "ready");
  const others = rows.filter((r) => r.status !== "ready");
  const canCharge = profile.role === "venue_manager";

  return (
    <>
      <AutoRefresh />
      {!canCharge && (
        <p className="mt-4 text-sm text-muted">Only the venue manager and the driver can record cash. You can follow it here.</p>
      )}
      <Group title="Ready for handover" empty="No cars waiting for handover." rows={ready} canCharge={canCharge} />
      <Group title="Still in the car park" empty="No other cars." rows={others} canCharge={canCharge} />
    </>
  );
}

function Group({ title, empty, rows, canCharge }: { title: string; empty: string; rows: Row[]; canCharge: boolean }) {
  return (
    <section className="mt-6">
      <h2 className="text-lg font-extrabold">{title}</h2>
      {rows.length === 0 ? (
        <div className={`${ui.card} mt-2 p-6 text-sm text-muted`}>{empty}</div>
      ) : (
        <div className="mt-2 flex flex-col gap-3">
          {rows.map((r) => (
            <article key={r.ticket_id} className={`${ui.card} flex flex-wrap items-center gap-5 px-[22px] py-5`}>
              <div className="min-w-0 flex-[1_1_220px]">
                <div className="text-base font-extrabold">{r.plate_number}</div>
                <div className="mt-0.5 text-[13px] text-muted">
                  {[r.car, r.ticket_code, r.location_name].filter(Boolean).join(" · ")}
                </div>
                <div className="text-[13px] text-muted">
                  Since {dayAndTime(r.checked_in_at)}
                  {r.driver_name ? ` · ${r.driver_name}` : ""}
                </div>
              </div>
              <div className="w-36">
                <div className="text-xs text-muted">{r.paid ? "Paid" : "Amount due"}</div>
                <div className="text-[17px] font-extrabold">{qar(Number(r.amount_due_qar))}</div>
                {Number(r.amount_due_qar) > Number(r.valet_fee_qar) && (
                  <div className="text-xs font-semibold text-warn">
                    includes {qar(Number(r.amount_due_qar) - Number(r.valet_fee_qar))} late fee
                  </div>
                )}
              </div>
              <div className="flex-[2_1_420px]">
                {canCharge ? <PaymentActions ticket={r} /> : (
                  <span className="text-sm text-muted">
                    {r.paid ? "Paid" : r.complimentary_reason ? `Complimentary · ${r.complimentary_reason}` : "Not paid yet"}
                  </span>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
