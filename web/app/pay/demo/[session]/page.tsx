import { Suspense } from "react";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { ui, qar } from "@/components/ui";
import { DemoButtons } from "./demo-buttons";

export const metadata = { title: "DEMO checkout · ValetFlow" };

type Session = {
  id: string;
  amount_qar: number;
  status: string;
  expires_at: string;
  tickets: { ticket_code: string; plate_number: string; venues: { name: string } | null } | null;
};

export default function DemoCheckoutPage({ params }: PageProps<"/pay/demo/[session]">) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-ground px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-[0_8px_24px_rgba(11,30,74,0.08)]">
        <p className="rounded-[10px] bg-warn-bg px-3 py-2 text-center text-sm font-extrabold tracking-wide text-warn">
          DEMO PAYMENT · NO REAL MONEY · NO CARD NEEDED
        </p>
        <div className="mt-5 text-3xl font-extrabold tracking-tight text-navy">
          valet<span className="italic text-blue">flow</span>
        </div>
        <Suspense fallback={<p className="mt-6 text-sm text-muted">Loading…</p>}>
          <Checkout params={params} />
        </Suspense>
      </div>
    </main>
  );
}

async function Checkout({ params }: { params: PageProps<"/pay/demo/[session]">["params"] }) {
  if (process.env.PAYMENT_GATEWAY !== "demo") notFound();
  const { session: sessionId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) notFound();

  const admin = createAdminClient();
  const { data } = await admin
    .from("payment_sessions")
    .select("id, amount_qar, status, expires_at, tickets(ticket_code, plate_number, venues(name))")
    .eq("id", sessionId)
    .maybeSingle();
  if (!data) notFound();
  const s = data as unknown as Session;

  return (
    <>
      <h1 className="mt-6 text-2xl font-extrabold">Pay {qar(Number(s.amount_qar))}</h1>
      <p className="mt-1 text-sm text-muted">
        {s.tickets?.venues?.name ?? ""} · {s.tickets?.plate_number ?? ""} · ticket {s.tickets?.ticket_code ?? ""}
      </p>
      <div className="mt-6">
        {s.status === "open" ? (
          <DemoButtons sessionId={s.id} />
        ) : (
          <p role="status" className={s.status === "paid" ? ui.ok : ui.error}>
            {s.status === "paid"
              ? "Paid (demo). Go back to the ValetFlow app."
              : s.status === "declined"
                ? "Card declined (demo). Go back to the app to try again."
                : "This checkout has expired. Go back to the app to try again."}
          </p>
        )}
      </div>
      <p className="mt-6 text-xs text-muted">
        This page is for testing only. It never asks for card details and no money moves.
      </p>
    </>
  );
}
